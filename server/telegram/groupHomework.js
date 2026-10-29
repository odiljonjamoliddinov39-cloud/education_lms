import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { groups, students } from '../entities.js';
import { findById } from '../store.js';
import { findOrCreateConversation, addMessage } from '../conversations.js';
import { createNotification } from '../notifications.js';
import { UPLOAD_DIR, buildFileMeta, isAllowedMimeType } from '../uploads.js';

// A student posting homework in their group's Telegram chat with a homework
// hashtag (#homework / #uyvazifa / #домашка …) has that post — the text and
// any files — copied into their conversation on the Messages page, where
// the teachers assigned to that group (and administrators) can read it,
// and a short confirmation goes back to the group in the hashtag's
// language. Needs the bot to receive group messages, i.e. be an admin in
// the group or have privacy mode off.

// hashtag (lowercased, without '#') -> confirmation language
const TAGS = {
  homework: 'en', hw: 'en',
  uyvazifa: 'uz', uyvazifasi: 'uz', uy_vazifasi: 'uz', vazifa: 'uz',
  домашка: 'ru', дз: 'ru', домашнее_задание: 'ru', домашнеезадание: 'ru',
};

const TEXT = {
  en: {
    toTeacher: '✅ Homework received — sent to your teacher.',
    toAcademy: '✅ Homework received — sent to the academy.',
    notLinked: "⚠️ Couldn't match your account, so this wasn't sent. Register in the app first.",
    staffOnly: "ℹ️ Only a registered student's #homework post is forwarded to the teacher chat — this one wasn't.",
    failed: (n) => `⚠️ ${n} file${n === 1 ? '' : 's'} couldn't be delivered (too large or not an accepted type) — send ${n === 1 ? 'it' : 'them'} in the app.`,
  },
  uz: {
    toTeacher: "✅ Uy vazifasi qabul qilindi — o'qituvchingizga yuborildi.",
    toAcademy: '✅ Uy vazifasi qabul qilindi — akademiyaga yuborildi.',
    notLinked: "⚠️ Hisobingiz topilmadi, shuning uchun yuborilmadi. Avval ilovada ro'yxatdan o'ting.",
    staffOnly: "ℹ️ O'qituvchi chatiga faqat ro'yxatdan o'tgan o'quvchining #homework xabari yuboriladi — bu yuborilmadi.",
    failed: (n) => `⚠️ ${n} ta faylni yetkazib bo'lmadi (hajmi katta yoki tur qabul qilinmaydi) — ilova orqali yuboring.`,
  },
  ru: {
    toTeacher: '✅ Домашнее задание получено — отправлено вашему преподавателю.',
    toAcademy: '✅ Домашнее задание получено — отправлено в академию.',
    notLinked: '⚠️ Не удалось найти ваш аккаунт, поэтому сообщение не отправлено. Сначала зарегистрируйтесь в приложении.',
    staffOnly: 'ℹ️ В чат преподавателя пересылаются только сообщения #homework зарегистрированных студентов — это не отправлено.',
    failed: (n) => `⚠️ Не удалось доставить файлов: ${n} (слишком большие или недопустимый тип) — отправьте через приложение.`,
  },
};

// The Bot API only lets a bot download files up to 20 MB.
const MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024;
// Telegram sends an album as separate messages sharing a media_group_id,
// with the caption (and so the hashtag) on just one of them — remember
// the ones that carried it so the rest of the album is picked up too.
const ALBUM_TTL_MS = 2 * 60 * 1000;
const albums = new Map();
// Don't repeat the "can't match you" notice for the same person.
const NOTICE_COOLDOWN_MS = 60 * 1000;
const lastNotice = new Map();

const EXT_MIME = {
  pdf: 'application/pdf', doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain', csv: 'text/csv', zip: 'application/zip',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  mp4: 'video/mp4', mov: 'video/quicktime', mp3: 'audio/mpeg', m4a: 'audio/x-m4a', ogg: 'audio/ogg', wav: 'audio/wav',
};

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

// The one file a Telegram message carries, if any, in a common shape.
function mediaOf(msg) {
  const id = msg.message_id;
  if (msg.document) {
    const d = msg.document;
    return { fileId: d.file_id, name: d.file_name || `file-${id}`, mime: d.mime_type, size: d.file_size };
  }
  if (msg.photo?.length) {
    const p = msg.photo[msg.photo.length - 1]; // largest rendition
    return { fileId: p.file_id, name: `photo-${id}.jpg`, mime: 'image/jpeg', size: p.file_size };
  }
  if (msg.video) {
    const v = msg.video;
    return { fileId: v.file_id, name: v.file_name || `video-${id}.mp4`, mime: v.mime_type || 'video/mp4', size: v.file_size };
  }
  if (msg.voice) {
    const v = msg.voice;
    return { fileId: v.file_id, name: `voice-${id}.ogg`, mime: v.mime_type || 'audio/ogg', size: v.file_size };
  }
  if (msg.audio) {
    const a = msg.audio;
    return { fileId: a.file_id, name: a.file_name || `audio-${id}.mp3`, mime: a.mime_type || 'audio/mpeg', size: a.file_size };
  }
  if (msg.video_note) {
    const v = msg.video_note;
    return { fileId: v.file_id, name: `video-note-${id}.mp4`, mime: 'video/mp4', size: v.file_size };
  }
  return null;
}

function resolveMime(media) {
  if (media.mime && media.mime !== 'application/octet-stream') return media.mime;
  const ext = path.extname(media.name).slice(1).toLowerCase();
  return EXT_MIME[ext] || media.mime || 'application/octet-stream';
}

// Pulls the file from Telegram into the uploads folder under a random
// name, same as an HTTP upload, and returns its stored metadata — or
// null when it can't be delivered (too big, unaccepted type, download
// error), which the caller reports instead of failing the whole post.
async function importFile(ctx, media) {
  const mime = resolveMime(media);
  if (!isAllowedMimeType(mime)) return null;
  if ((media.size || 0) > MAX_DOWNLOAD_BYTES) return null;
  try {
    const url = await ctx.telegram.getFileLink(media.fileId);
    const res = await fetch(url);
    if (!res.ok) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });
    const ext = path.extname(media.name).replace(/[^.\w]/g, '').slice(0, 10);
    const filename = `${randomUUID()}${ext}`;
    writeFileSync(path.join(UPLOAD_DIR, filename), bytes);
    return buildFileMeta({ originalname: media.name, filename, mimetype: mime, size: bytes.length });
  } catch (err) {
    console.error('Could not import a Telegram file:', err.message);
    return null;
  }
}

async function isChatAdmin(ctx) {
  try {
    const member = await ctx.getChatMember(ctx.from.id);
    return ['administrator', 'creator'].includes(member.status);
  } catch {
    return false;
  }
}

function findSenderStudent(telegramUserId, groupId) {
  return students.list().find((s) => String(s.telegramChatId) === String(telegramUserId) && s.groupId === groupId) || null;
}

function pruneAlbums(now) {
  for (const [key, entry] of albums) if (entry.expires < now) albums.delete(key);
}

export async function handleHomeworkMessage(ctx, next) {
  try {
    await forwardHomework(ctx);
  } catch (err) {
    console.error('Could not forward a #homework post:', err.message);
  }
  return next();
}

async function forwardHomework(ctx) {
  const msg = ctx.message;
  const chat = ctx.chat;
  if (!msg || !chat || (chat.type !== 'group' && chat.type !== 'supergroup')) return;
  if (ctx.from?.is_bot) return;

  const now = Date.now();
  pruneAlbums(now);
  const text = msg.text || msg.caption || '';
  const lang = detectLanguage(text);
  const albumKey = msg.media_group_id ? `${chat.id}:${ctx.from?.id}:${msg.media_group_id}` : null;
  const albumLang = albumKey ? albums.get(albumKey)?.lang : null;
  if (!lang && !albumLang) return;
  const replyLang = lang || albumLang;
  const t = TEXT[replyLang];
  const replyTo = { reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true } };

  const group = groups.list().find((g) => String(g.tgChatId) === String(chat.id));
  if (!group) return; // Not a group this system manages.

  const student = findSenderStudent(ctx.from.id, group.id);
  if (!student) {
    // Say why nothing was forwarded rather than ignoring it silently —
    // otherwise a post that quietly goes nowhere looks like a broken bot.
    // Staff (who have no student record) get a different explanation
    // than a student whose account couldn't be matched.
    const key = `${chat.id}:${ctx.from.id}`;
    if (lang && now - (lastNotice.get(key) || 0) > NOTICE_COOLDOWN_MS) {
      lastNotice.set(key, now);
      const staff = await isChatAdmin(ctx);
      await ctx.reply(staff ? t.staffOnly : t.notLinked, replyTo).catch(() => {});
    }
    return;
  }

  // Claimed before the first await so album parts arriving while this
  // one is still downloading are recognised.
  if (albumKey && lang) albums.set(albumKey, { lang, expires: now + ALBUM_TTL_MS });

  const conversation = findOrCreateConversation('student', student.id);
  const post = (kind, body, file) => addMessage(conversation.id, {
    senderType: 'party', senderId: student.id, senderName: student.name, kind, text: body, file,
  });

  const cleaned = text.trim();
  if (lang) post('text', `📚 #homework — ${group.name}${cleaned ? `\n${cleaned}` : ''}`);
  else if (cleaned) post('text', cleaned);

  let failed = 0;
  const media = mediaOf(msg);
  if (media) {
    const file = await importFile(ctx, media);
    if (file) {
      post(file.kind === 'audio' ? 'voice' : 'file', null, file);
    } else {
      failed += 1;
      post('text', `⚠️ A file ("${media.name}") couldn't be imported from Telegram (too large, or not an accepted type) — ask ${student.name} to send it in the app.`);
    }
  }

  if (lang) {
    // One bell item for the teachers assigned to this group; the
    // admin-side "message" notifications come from addMessage itself.
    const teacherIds = (group.teacherIds || []).filter((id) => findById(id)?.active !== false);
    if (teacherIds.length) {
      createNotification({
        type: 'message',
        audience: 'users',
        userIds: teacherIds,
        meta: { conversationId: conversation.id, partyName: student.name, preview: `#homework — ${group.name}` },
      });
    }
    await ctx.reply((group.teacherIds || []).length ? t.toTeacher : t.toAcademy, replyTo).catch(() => {});
  }
  if (failed) await ctx.reply(t.failed(failed), replyTo).catch(() => {});
}

export const _internal = { detectLanguage, mediaOf, resolveMime, albums, lastNotice };
