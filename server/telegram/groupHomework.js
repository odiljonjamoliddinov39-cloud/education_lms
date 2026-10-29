import { createReadStream, existsSync } from 'node:fs';
import path from 'node:path';
import { groups, homework } from '../entities.js';
import { UPLOAD_DIR } from '../uploads.js';

// A group member writing #homework (or its Uzbek / Russian equivalent) gets
// that group's current homework posted back by the bot — the assignment
// details plus any attached files — in the language of the hashtag they
// used. Needs the bot to receive group messages, i.e. be an admin in the
// group or have privacy mode off (same requirement as auto-registering a
// group from its first message).

// hashtag (lowercased, without '#') -> reply language
const TAGS = {
  homework: 'en', hw: 'en',
  uyvazifa: 'uz', uyvazifasi: 'uz', uy_vazifasi: 'uz', vazifa: 'uz',
  домашка: 'ru', дз: 'ru', домашнее_задание: 'ru', домашнеезадание: 'ru',
};

const TEXT = {
  en: {
    header: (group) => `📚 Homework — ${group}`,
    assigned: 'Assigned', due: 'Due', pastDue: 'deadline passed', link: 'Link',
    files: (n) => `📎 ${n} file${n === 1 ? '' : 's'} below`,
    none: 'No homework has been posted for this group yet.',
    failed: (n) => `⚠️ ${n} file${n === 1 ? '' : 's'} couldn't be sent here — open the app to download.`,
    more: (n) => `…and ${n} more file${n === 1 ? '' : 's'} — open the app.`,
  },
  uz: {
    header: (group) => `📚 Uy vazifasi — ${group}`,
    assigned: 'Berilgan', due: 'Muddat', pastDue: "muddati o'tgan", link: 'Havola',
    files: (n) => `📎 ${n} ta fayl quyida`,
    none: "Bu guruh uchun hali uy vazifasi qo'yilmagan.",
    failed: (n) => `⚠️ ${n} ta faylni bu yerga yuborib bo'lmadi — yuklab olish uchun ilovani oching.`,
    more: (n) => `…yana ${n} ta fayl — ilovani oching.`,
  },
  ru: {
    header: (group) => `📚 Домашнее задание — ${group}`,
    assigned: 'Выдано', due: 'Срок', pastDue: 'срок истёк', link: 'Ссылка',
    files: (n) => `📎 Файлов: ${n} — ниже`,
    none: 'Для этой группы пока нет домашних заданий.',
    failed: (n) => `⚠️ Не удалось отправить файлов: ${n} — откройте приложение, чтобы скачать.`,
    more: (n) => `…и ещё файлов: ${n} — откройте приложение.`,
  },
};

const MAX_ASSIGNMENTS = 3;
const MAX_FILES = 10;
// Telegram's bot upload limit is 50 MB; skip trying anything near it.
const MAX_FILE_BYTES = 49 * 1024 * 1024;
// A burst of "#homework" in one group shouldn't re-post the same files
// over and over (and trip Telegram's per-group message rate limit).
const COOLDOWN_MS = 30 * 1000;
const lastAnswered = new Map();

// First recognised hashtag in the message wins. \b doesn't understand
// Cyrillic, so the boundaries are spelled out with Unicode classes.
function detectLanguage(text) {
  const re = /(?:^|[^\p{L}\p{N}_])#([\p{L}\p{N}_]+)/gu;
  for (const m of text.matchAll(re)) {
    const lang = TAGS[m[1].toLowerCase()];
    if (lang) return lang;
  }
  return null;
}

// The academy runs on Tashkent time; a plain UTC date would call
// something due "today" overdue for the first five hours of the day.
function todayInTashkent() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' });
}

function sortNewestFirst(a, b) {
  return (b.assignedDate || '').localeCompare(a.assignedDate || '')
    || (b.createdAt || '').localeCompare(a.createdAt || '');
}

// Still-open assignments (newest first, capped); if everything is past
// due, just the most recent one, flagged so the reply says so.
function pickAssignments(groupId) {
  const all = homework.list().filter((h) => h.groupId === groupId).sort(sortNewestFirst);
  if (all.length === 0) return { items: [], pastDue: false };
  const today = todayInTashkent();
  const open = all.filter((h) => !h.dueDate || h.dueDate >= today);
  if (open.length > 0) return { items: open.slice(0, MAX_ASSIGNMENTS), pastDue: false };
  return { items: [all[0]], pastDue: true };
}

function describeAssignment(h, t, pastDue) {
  const lines = [`📝 ${h.title}`];
  const dates = [];
  if (h.assignedDate) dates.push(`${t.assigned}: ${h.assignedDate}`);
  if (h.dueDate) dates.push(`${t.due}: ${h.dueDate}${pastDue ? ` (${t.pastDue})` : ''}`);
  if (dates.length) lines.push(`📅 ${dates.join(' · ')}`);
  for (const a of h.attachments || []) {
    if (a.type === 'link' && a.url) lines.push(`🔗 ${t.link}: ${a.label ? `${a.label} — ` : ''}${a.url}`);
  }
  const fileCount = (h.attachments || []).filter((a) => a.type === 'file').length;
  if (fileCount) lines.push(t.files(fileCount));
  return lines.join('\n');
}

// Telegram answers a burst with 429 + retry_after — wait that long once.
async function withRetry(fn) {
  try {
    return await fn();
  } catch (err) {
    const wait = err?.parameters?.retry_after;
    if (!wait) throw err;
    await new Promise((resolve) => setTimeout(resolve, (wait + 1) * 1000));
    return fn();
  }
}

export async function handleHomeworkMessage(ctx, next) {
  try {
    await answerHomeworkRequest(ctx);
  } catch (err) {
    console.error('Could not answer a #homework request:', err.message);
  }
  return next();
}

async function answerHomeworkRequest(ctx) {
  const msg = ctx.message;
  const chat = ctx.chat;
  if (!msg || !chat || (chat.type !== 'group' && chat.type !== 'supergroup')) return;
  if (ctx.from?.is_bot) return;

  const lang = detectLanguage(msg.text || msg.caption || '');
  if (!lang) return;

  const group = groups.list().find((g) => String(g.tgChatId) === String(chat.id));
  if (!group) return; // Not a group this system manages.

  const now = Date.now();
  if (now - (lastAnswered.get(chat.id) || 0) < COOLDOWN_MS) return;
  lastAnswered.set(chat.id, now);

  const t = TEXT[lang];
  const replyTo = { reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true } };
  const { items, pastDue } = pickAssignments(group.id);

  if (items.length === 0) {
    await withRetry(() => ctx.reply(t.none, replyTo));
    return;
  }

  const body = items.map((h) => describeAssignment(h, t, pastDue)).join('\n\n');
  await withRetry(() => ctx.reply(`${t.header(group.name)}\n\n${body}`, replyTo));

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const h of items) {
    for (const a of h.attachments || []) {
      if (a.type !== 'file' || !a.storedName) continue;
      if (sent + failed >= MAX_FILES) { skipped += 1; continue; }
      const filePath = path.join(UPLOAD_DIR, path.basename(a.storedName));
      if (!existsSync(filePath) || (a.size || 0) > MAX_FILE_BYTES) { failed += 1; continue; }
      try {
        await withRetry(() => ctx.replyWithDocument(
          { source: createReadStream(filePath), filename: a.originalName || a.storedName },
          { caption: h.title.slice(0, 200), ...replyTo },
        ));
        sent += 1;
      } catch (err) {
        console.error(`Could not send homework file ${a.id} to chat ${chat.id}:`, err.message);
        failed += 1;
      }
    }
  }
  if (failed) await withRetry(() => ctx.reply(t.failed(failed), replyTo)).catch(() => {});
  if (skipped) await withRetry(() => ctx.reply(t.more(skipped), replyTo)).catch(() => {});
}

export const _internal = { detectLanguage, pickAssignments, lastAnswered, todayInTashkent };
