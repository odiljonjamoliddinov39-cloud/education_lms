import { Telegraf } from 'telegraf';
import { redeemInvite } from '../invites.js';

let bot = null;

export function startBot() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.log('TELEGRAM_BOT_TOKEN not set — Telegram bot disabled (invite codes can still be generated, just not redeemed until the bot is running).');
    return null;
  }

  bot = new Telegraf(token);

  bot.start(async (ctx) => {
    const code = ctx.startPayload?.trim();
    if (!code) {
      return ctx.reply(
        "Welcome! To link your account, ask your academy administrator for an invite code, then open this chat and send:\n/start YOUR-CODE"
      );
    }

    const result = redeemInvite(code, ctx.from.id);
    if (!result.ok) {
      return ctx.reply(`That code didn't work: ${result.error}`);
    }

    const roleLabel = result.role === 'parent' ? 'parent' : 'student';
    await ctx.reply(
      `You're linked as a ${roleLabel} for ${result.studentName}. Open the app below to see lessons, homework, and more.`
    );
  });

  bot.catch((err) => {
    console.error('Telegram bot error:', err);
  });

  bot.launch().then(() => {
    console.log('Telegram bot is running (long polling).');
  }).catch((err) => {
    console.error('Telegram bot failed to start:', err.message);
  });

  process.once('SIGINT', () => bot?.stop('SIGINT'));
  process.once('SIGTERM', () => bot?.stop('SIGTERM'));

  return bot;
}
