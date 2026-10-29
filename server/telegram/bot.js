import crypto from 'node:crypto';
import { Telegraf, Markup } from 'telegraf';

export const WEBHOOK_PATH = '/api/telegram/webhook';

// Telegram only delivers update types it's been told about via
// allowed_updates — chat_join_request and my_chat_member aren't part of
// the default set for every bot, so every place that starts receiving
// updates (webhook or polling) must ask for them explicitly or join
// requests / the bot's own membership changes silently never arrive.
const ALLOWED_UPDATES = ['message', 'callback_query', 'chat_join_request', 'my_chat_member'];

let bot = null;
let cachedWebAppUrl = null;

function openAppKeyboard(webAppUrl) {
  if (!webAppUrl) return undefined;
  return Markup.inlineKeyboard([[Markup.button.webApp('Open Toshqondiy Academy', webAppUrl)]]);
}

async function setMenuButton(bot, webAppUrl) {
  if (!webAppUrl) return;
  try {
    await bot.telegram.setChatMenuButton({
      menuButton: { type: 'web_app', text: 'Open App', web_app: { url: webAppUrl } },
    });
  } catch (err) {
    console.error('Could not set the Telegram menu button:', err.message);
  }
}

// Registers the Telegram routes onto the Express app (needed for webhook
// mode, harmless to call even if the bot ends up running in polling mode
// instead) and starts the bot. Must be called before app.listen so the
// webhook route exists before Telegram can hit it.
//
// onChatJoinRequest and onMyChatMember, when given, are wired up before
// the bot ever starts receiving updates (webhook set or polling launched)
// — registering them any later risks missing the very first one if it
// arrives while this function is still running.
export function startBot(app, { onChatJoinRequest, onMyChatMember, onAddGroupCommand, onGroupMessage, onHomeworkMessage } = {}) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.log('TELEGRAM_BOT_TOKEN not set — Telegram bot disabled.');
    return null;
  }

  const webAppUrl = process.env.TELEGRAM_WEBAPP_URL;
  if (!webAppUrl) {
    console.log('TELEGRAM_WEBAPP_URL not set — the bot will run, but has no app link to hand out yet. See README for how to set this up.');
  }
  cachedWebAppUrl = webAppUrl || null;

  bot = new Telegraf(token);

  // Students now sign in with an email/password the academy hands out
  // directly, rather than linking their Telegram identity — the bot's
  // only job is to hand them the app link.
  bot.start((ctx) => {
    const keyboard = openAppKeyboard(webAppUrl);
    if (!keyboard) {
      return ctx.reply("Welcome! The app isn't set up yet — ask your academy to finish setting up the Mini App link.");
    }
    return ctx.reply('Welcome! Open the app below and sign in with the email and password your academy gave you.', keyboard);
  });

  bot.command('app', (ctx) => {
    const keyboard = openAppKeyboard(webAppUrl);
    if (!keyboard) {
      return ctx.reply("The app isn't set up yet — ask your academy to finish setting up the Mini App link.");
    }
    return ctx.reply('Here you go:', keyboard);
  });

  if (onChatJoinRequest) bot.on('chat_join_request', onChatJoinRequest);
  if (onMyChatMember) bot.on('my_chat_member', onMyChatMember);
  if (onAddGroupCommand) bot.command('addgroup', onAddGroupCommand);
  // Registered after the commands above so they keep priority; the handler
  // always passes control on rather than swallowing the message.
  if (onGroupMessage) bot.on('message', onGroupMessage);
  // After the registration handler, so a brand-new group already exists by
  // the time its first #homework message is looked up.
  if (onHomeworkMessage) bot.on('message', onHomeworkMessage);

  bot.catch((err) => {
    console.error('Telegram bot error:', err);
  });

  // Long-polling holds a connection open indefinitely, which fights with
  // hosts that restart/redeploy the process (Telegram rejects a second
  // poller with a 409, which crashes an unhandled connection). Webhooks
  // avoid that entirely — Telegram just POSTs to us — so production uses
  // webhook mode whenever a public URL is known; local dev (no public URL)
  // keeps using polling since that needs no tunnel to test with.
  const publicUrl = process.env.TELEGRAM_WEBHOOK_URL || process.env.RENDER_EXTERNAL_URL;

  if (publicUrl) {
    const secret = crypto.randomBytes(24).toString('hex');
    app.use(bot.webhookCallback(WEBHOOK_PATH, { secretToken: secret }));

    const webhookUrl = `${publicUrl.replace(/\/$/, '')}${WEBHOOK_PATH}`;
    bot.telegram.setWebhook(webhookUrl, { secret_token: secret, drop_pending_updates: true, allowed_updates: ALLOWED_UPDATES })
      .then(() => {
        console.log(`Telegram bot is running via webhook at ${webhookUrl}`);
        return setMenuButton(bot, webAppUrl);
      })
      .catch((err) => {
        console.error('Could not set the Telegram webhook:', err.message);
      });
  } else {
    bot.launch({ allowedUpdates: ALLOWED_UPDATES })
      .then(() => {
        console.log('Telegram bot is running (long polling — set TELEGRAM_WEBHOOK_URL in production).');
        return setMenuButton(bot, webAppUrl);
      })
      .catch((err) => {
        console.error('Telegram bot failed to start:', err.message);
      });
  }

  process.once('SIGINT', () => bot?.stop('SIGINT'));
  process.once('SIGTERM', () => bot?.stop('SIGTERM'));

  return bot;
}

export function getWebAppUrl() {
  return cachedWebAppUrl;
}

// Best-effort push notification to a linked chat — swallows errors (bot
// blocked by the user, chat id stale, bot not running) since a failed
// notification should never break the upload/comment/etc. it's attached to.
export async function sendMessage(chatId, text) {
  if (!bot || !chatId) return false;
  try {
    await bot.telegram.sendMessage(chatId, text);
    return true;
  } catch (err) {
    console.error(`Could not send Telegram message to ${chatId}:`, err.message);
    return false;
  }
}

async function sendWithKeyboard(chatId, text, keyboard) {
  if (!bot || !chatId) return false;
  try {
    await bot.telegram.sendMessage(chatId, text, keyboard);
    return true;
  } catch (err) {
    console.error(`Could not send Telegram message to ${chatId}:`, err.message);
    return false;
  }
}

// Opens the Mini App itself (registration, payment) — same button style
// as /start and /app.
export async function sendMessageWithAppButton(chatId, text, buttonText) {
  const keyboard = cachedWebAppUrl ? Markup.inlineKeyboard([[Markup.button.webApp(buttonText, cachedWebAppUrl)]]) : undefined;
  return sendWithKeyboard(chatId, text, keyboard);
}

// Opens a plain URL — used for a group's join-request invite link, which
// is a t.me link Telegram won't let a bot open as a web_app button.
export async function sendMessageWithUrlButton(chatId, text, buttonText, url) {
  return sendWithKeyboard(chatId, text, Markup.inlineKeyboard([[Markup.button.url(buttonText, url)]]));
}

// Onboarding's "register by this date" notice — posted and pinned so it
// stays visible above the group's regular chat traffic. Pinning failing
// (the bot needs the separate "Pin messages" right, which the spec
// doesn't require granting) doesn't undo the post — the message is still
// useful unpinned.
export async function sendAndPinAppButtonMessage(chatId, text, buttonText) {
  if (!bot || !chatId) return false;
  const keyboard = cachedWebAppUrl ? Markup.inlineKeyboard([[Markup.button.webApp(buttonText, cachedWebAppUrl)]]) : undefined;
  let sent;
  try {
    sent = await bot.telegram.sendMessage(chatId, text, keyboard);
  } catch (err) {
    console.error(`Could not send Telegram message to ${chatId}:`, err.message);
    return false;
  }
  try {
    await bot.telegram.pinChatMessage(chatId, sent.message_id);
  } catch (err) {
    console.error(`Could not pin the message in ${chatId} (sent anyway):`, err.message);
  }
  return true;
}

// Every outgoing call below can hit Telegram's rate limiter (429 with a
// retry_after) under normal use (a burst of join requests right after
// class starts, the daily sweep messaging many students back to back) —
// retried once after the exact wait Telegram asks for rather than treated
// as a hard failure.
async function withRetry(fn) {
  try {
    return await fn();
  } catch (err) {
    const retryAfter = err?.parameters?.retry_after;
    if (retryAfter) {
      await new Promise((resolve) => setTimeout(resolve, (retryAfter + 1) * 1000));
      return fn();
    }
    throw err;
  }
}

function requireBot() {
  if (!bot) throw new Error('Telegram bot is not running (TELEGRAM_BOT_TOKEN not set)');
  return bot;
}

// One reusable join-request invite link per group — approving/declining
// each request individually (rather than trusting the link itself) is
// what makes a forwarded copy of it useless.
export function createInviteLink(chatId, name) {
  return withRetry(() => requireBot().telegram.createChatInviteLink(chatId, { name, creates_join_request: true }));
}

// A direct one-time-use invite link (no join-request step) — used by the
// Mini App's self-registration flow, where joining an online group is
// immediate rather than gated by this app's payment status. member_limit
// and creates_join_request are mutually exclusive on Telegram's side, so
// this is a genuinely different link type from createInviteLink above.
export function createOneTimeInviteLink(chatId, name) {
  return withRetry(() => requireBot().telegram.createChatInviteLink(chatId, { name, member_limit: 1 }));
}

// Looks up a chat the bot is already a member of — the manual fallback
// for linking a group the automatic my_chat_member listener missed (e.g.
// the bot was added before this install had that listener at all; there
// is no Bot API call that lists every chat a bot is in, so staff
// supplying the chat id directly is the only way to recover those).
export function getChat(chatId) {
  return withRetry(() => requireBot().telegram.getChat(chatId));
}

export function approveJoin(chatId, userId) {
  return withRetry(() => requireBot().telegram.approveChatJoinRequest(chatId, userId));
}

export function declineJoin(chatId, userId) {
  return withRetry(() => requireBot().telegram.declineChatJoinRequest(chatId, userId));
}

// Ban then immediately unban (only_if_banned) = a kick: the user is
// removed right now but isn't blocked from requesting to join again once
// they've paid.
export async function kickMember(chatId, userId) {
  await withRetry(() => requireBot().telegram.banChatMember(chatId, userId));
  await withRetry(() => requireBot().telegram.unbanChatMember(chatId, userId, { only_if_banned: true }));
}

// A basic group auto-converts to a supergroup (new chat_id, starting with
// -100) when it's made public or certain admin settings change — Telegram
// signals this via a migrate_to_chat_id on the very API call that fails
// because of it. Any group-scoped call above can throw this; the caller
// updates its stored chat id and retries once with the new id.
export function migratedChatId(err) {
  return err?.parameters?.migrate_to_chat_id ?? null;
}
