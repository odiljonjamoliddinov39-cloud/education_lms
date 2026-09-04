import crypto from 'node:crypto';
import { Telegraf, Markup } from 'telegraf';
import { redeemInvite, findStudentByTelegramId, findStudentsByParentTelegramId } from '../invites.js';

export const WEBHOOK_PATH = '/api/telegram/webhook';

let bot = null;

function openAppKeyboard(webAppUrl) {
  if (!webAppUrl) return undefined;
  return Markup.inlineKeyboard([[Markup.button.webApp('Open Toshqondiy Academy', webAppUrl)]]);
}

function isLinked(telegramId) {
  return Boolean(findStudentByTelegramId(telegramId)) || findStudentsByParentTelegramId(telegramId).length > 0;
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
export function startBot(app) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.log('TELEGRAM_BOT_TOKEN not set — Telegram bot disabled (invite codes can still be generated, just not redeemed until the bot is running).');
    return null;
  }

  const webAppUrl = process.env.TELEGRAM_WEBAPP_URL;
  if (!webAppUrl) {
    console.log('TELEGRAM_WEBAPP_URL not set — the bot will run and link accounts, but has no app link to hand out yet. See README for how to set this up.');
  }

  bot = new Telegraf(token);

  bot.start(async (ctx) => {
    const code = ctx.startPayload?.trim();
    const keyboard = openAppKeyboard(webAppUrl);

    if (!code) {
      if (isLinked(ctx.from.id)) {
        return ctx.reply('Welcome back! Open the app below to see lessons, homework, and more.', keyboard);
      }
      return ctx.reply(
        "Welcome! To link your account, ask your academy administrator for an invite code, then open this chat and send:\n/start YOUR-CODE",
      );
    }

    const result = redeemInvite(code, ctx.from.id);
    if (!result.ok) {
      return ctx.reply(`That code didn't work: ${result.error}`);
    }

    const roleLabel = result.role === 'parent' ? 'parent' : 'student';
    await ctx.reply(
      `You're linked as a ${roleLabel} for ${result.studentName}. Open the app below to see lessons, homework, and more.`,
      keyboard,
    );
  });

  bot.command('app', (ctx) => {
    const keyboard = openAppKeyboard(webAppUrl);
    if (!keyboard) {
      return ctx.reply("The app isn't set up yet — ask your academy to finish setting up the Mini App link.");
    }
    if (!isLinked(ctx.from.id)) {
      return ctx.reply(
        "Your account isn't linked yet. Ask your academy administrator for an invite code, then send:\n/start YOUR-CODE",
      );
    }
    return ctx.reply('Here you go:', keyboard);
  });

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
    bot.telegram.setWebhook(webhookUrl, { secret_token: secret, drop_pending_updates: true })
      .then(() => {
        console.log(`Telegram bot is running via webhook at ${webhookUrl}`);
        return setMenuButton(bot, webAppUrl);
      })
      .catch((err) => {
        console.error('Could not set the Telegram webhook:', err.message);
      });
  } else {
    bot.launch()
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
