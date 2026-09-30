# education_LMS

Toshqondiy Academy's LMS: an Express API backend (`server/`), a React staff
dashboard (`src/`), and a React Telegram Mini App (`telegram-app/`) for
students/parents.

## Setup

```
npm install
cp .env.example .env   # then fill in JWT_SECRET at minimum
npm run dev             # dashboard + API together
npm run dev:all         # dashboard + API + telegram-app, all together
```

See `.env.example` for every environment variable, what it defaults to,
and when it's safe to leave unset for local dev.

## Telegram bot setup

The bot (`server/telegram/bot.js`) covers two things: handing students the
Mini App link (`/start`, `/app`), and — when a group's `tgChatId` is set —
Telegram Group Access Control (below).

1. Create a bot with [@BotFather](https://t.me/BotFather), set
   `TELEGRAM_BOT_TOKEN`.
2. Set `TELEGRAM_WEBAPP_URL` to wherever `telegram-app` is publicly
   reachable (HTTPS required — an ngrok/cloudflared tunnel in dev).
3. Leave `TELEGRAM_WEBHOOK_URL` unset for local dev (falls back to
   long-polling); set it to this backend's public HTTPS URL in production
   (Render fills it in automatically from `RENDER_EXTERNAL_URL`).

Both webhook and polling start-up register `allowed_updates` explicitly
(`message`, `callback_query`, `chat_join_request`) — `chat_join_request`
is not part of Telegram's default update set for a bot, so a bot started
without this would never see join requests, silently.

### Telegram Group Access Control

Per-group, join-request-gated access tied to payment status: a student
who links their Telegram account and is enrolled + paid can join their
group's chat; the daily sweep warns and then removes students who fall
too far behind on payment; paying again re-sends them the join link.

**Bot permissions required** — in each group's Telegram admin settings,
the bot needs:
- **Ban users** (used to remove a student: ban then immediately unban,
  i.e. a kick, not a permanent block)
- **Invite users via link** (used to create the group's join-request
  invite link)

Without these, group-access API calls fail with a "not enough rights"
error, which raises an in-app admin notification rather than failing
silently.

**Turning it on** — from *Team & Roles → Telegram Group Access* in the
dashboard. This is **off by default** even once `TELEGRAM_BOT_TOKEN` is
set, so a fresh deploy never starts kicking real group members before
onboarding is done. Per group, from *Groups & Timetables*:
1. Set the group's Telegram chat id.
2. Generate its join-request invite link and share it with new students.
3. For a group with pre-existing members, post (and pin) the
   registration-deadline reminder before turning the sweep on, so members
   without a linked Telegram account know to register in the Mini App by
   a given date.

Only then turn the toggle on — the daily sweep (09:00 Asia/Tashkent,
`node-cron`) checks the toggle live on every run, so flipping it takes
effect on the very next 09:00 without a restart.

**`TELEGRAM_GRACE_DAYS`** (default `3`) — how many days after a
student's payment due date they keep group access, with one warning
message, before the daily sweep removes them.

### Testing limitations

This sandbox has no outbound access to `api.telegram.org`, so the
Telegram Group Access Control logic (`server/telegram/accessControl.js`)
was verified with a deterministic, network-free test instead of a live
end-to-end run: every Telegram API call in that path throws a real,
predictable "Telegram bot is not running" error when the bot was never
started, which exercises the same catch/retry/notify branches a genuine
API failure would hit — join-request approval/decline, the daily sweep's
warn → revoke transitions and same-day idempotency, and the payment
reactivation flow all pass under this test. What it does **not** cover:
actual Telegram API responses (rate limits, `migrate_to_chat_id` on a
real supergroup conversion, webhook delivery), which need a real bot
token and a live group to confirm.
