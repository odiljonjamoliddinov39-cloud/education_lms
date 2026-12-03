# Deployment

Three services, three providers. Deploy in this order — steps 2 and 3 need
the backend's URL, and step 1 needs to be updated once you know steps 2 and
3's URLs.

1. **Backend (API + Telegram bot)** → Render
2. **Admin dashboard** → Vercel (its own project)
3. **Telegram Mini App** → Vercel (a second, separate project)
4. Back to Render to fill in the two frontend URLs

## 1. Backend — Render

This app stores everything as JSON files on disk (no database). Running on
the **free plan** (no persistent disk):

> ⚠️ **Data does not survive.** Every redeploy, and every spin-down after 15
> minutes of inactivity (free services sleep, then restart on the next
> request), wipes student/lesson/homework data and uploaded files. Fine for
> testing the flow end to end; don't put real records in it. See "Making
> data durable" below when you're ready to fix this for real.

The bot runs on **webhooks, not long-polling**, specifically because
long-polling doesn't survive a host that restarts or redeploys the process —
Telegram rejects a second poller with a 409, which crashes an unhandled
connection. That's the actual cause behind "the bot crashes on Render" —
webhooks sidestep it entirely since there's no persistent connection to
collide over. Render auto-provides `RENDER_EXTERNAL_URL`, which the bot
picks up automatically, so no extra config is needed for this on Render
specifically (see `TELEGRAM_WEBHOOK_URL` in `.env.example` for other hosts).
One side effect of free-tier sleep: the first webhook delivery after an idle
period can be slow (cold start), but Telegram retries, so it recovers on its
own — no action needed.

Fastest path: **New → Blueprint**, point it at this repo. It reads
`render.yaml` at the repo root and fills in the build/start commands and
health check automatically (free plan, no disk). Otherwise, configure
manually:

- New → Web Service, connect this repo, root directory = repo root
- Instance Type: **Free**
- Build: `npm install` · Start: `npm run server`
- Health check path: `/api/health`
- Environment variables:
  - `JWT_SECRET=` — generate a long random string
  - `TELEGRAM_BOT_TOKEN=` — from @BotFather
  - `TELEGRAM_WEBAPP_URL=` — leave blank, fill in after step 3
  - `CORS_ORIGINS=` — leave blank, fill in after steps 2–3
  - Do **not** set `DATA_DIR` — leave it unset so it falls back to local storage inside the app folder (there's no disk to point it at)

Deploy, then copy the resulting URL (e.g. `https://education-lms-api.onrender.com`).

### Making data durable (later, when you're ready)

Upgrade the instance type to Starter ($7/mo — required, free plan can't
attach a disk), add a **Disk** (Settings → Disks, mount path `/var/data`,
1GB), and set `DATA_DIR=/var/data`. `render.yaml` has this setup commented
in its history if you want to restore it wholesale. Nothing else about the
deploy changes.

## 2. Dashboard — Vercel

- New Project → import this repo
- Root directory: repo root (leave as-is — the dashboard's `package.json` lives there)
- Framework preset: Vite (auto-detected, default build/output settings are fine)
- Environment variable: `VITE_API_URL=<the Render URL from step 1>` (no trailing slash)

Deploy, then copy the resulting URL (e.g. `https://education-lms.vercel.app`).

## 3. Mini App — Vercel (second project)

Same repo, a second Vercel project, pointed at the `telegram-app` subfolder
instead of the repo root:

- New Project → import the same repo again
- **Root Directory: `telegram-app`** — this is the important part; Vercel's
  import screen has an "Edit" link next to Root Directory, set it there
- Framework preset: Vite (auto-detected once it sees the subfolder)
- Environment variable: `VITE_API_URL=<the same Render URL from step 1>`
- Environment variable: `BACKEND_URL=<the same backend URL, no trailing slash>` — used by
  `telegram-app/api/[...path].js`, a fallback for students whose network can open the Mini App
  but cannot reach the backend's address directly (some countries/ISPs). The app tries the
  backend directly first and only switches to this same-origin forwarder when that fails.

Deploy, then copy that URL too (e.g. `https://education-lms-tg.vercel.app`)
— this is what Telegram will actually load.

(`telegram-app/railway.json` and its `serve` start script are left in the
repo in case you ever want to deploy it to Railway instead — Vercel doesn't
use them, so they're harmless either way.)

## 4. Back to Render — wire up the frontend URLs

Update the backend's env vars:
- `CORS_ORIGINS=<dashboard-vercel-url>,<miniapp-vercel-url>` (comma-separated, no spaces)
- `TELEGRAM_WEBAPP_URL=<miniapp-vercel-url>`

Render redeploys automatically on env var changes. Check the logs for
`Telegram bot is running via webhook at ...` to confirm it's live.

## 5. Test it for real

1. Open the dashboard's Vercel URL. On first boot the backend seeds one
   `admin@launchdeck.local` account with a randomly generated password,
   printed once to the backend's server logs — check there (`journalctl`
   / your host's log viewer) for a line like `No accounts found — seeded
   a default administrator:`. Sign in with that, then immediately go to
   **Team & Roles** and change the password (or create your real admin
   account and remove the default one).
2. Go to **Parents**, open a student's login panel, and create a parent
   and/or student login — note the generated password (shown once).
3. On your phone, open your bot in Telegram, send `/start`.
4. The bot replies with an **Open Toshqondiy Academy** button — tap it,
   sign in with the email/password from step 2, and confirm the Mini App
   loads real data from the deployed backend.

## Notes

- **Redeploys on free tier wipe backend data** (see the warning above) —
  pushing to the dashboard or Mini App doesn't touch it, but redeploying the
  backend itself, or it spinning down from inactivity, resets everything
  including the admin account back to the seeded default.
- **Rotating `JWT_SECRET`** invalidates every existing login session —
  only do this deliberately.
- **Local dev is unaffected** by any of this: `npm run dev:all` still works
  exactly as before, since every new env var (`DATA_DIR`, `CORS_ORIGINS`,
  `VITE_API_URL`, `TELEGRAM_WEBHOOK_URL`) falls back to the original
  local-dev behavior when unset — the bot falls back to long-polling locally,
  which is fine since nothing is redeploying out from under it.

## Online lessons (self-hosted Jitsi)

Online lessons need a Jitsi Meet server of their own (not this repo, and not the droplet that serves the API: video load should
not compete with the live app). Install Jitsi with its Docker setup or Debian packages on a small server with a domain and
Let's Encrypt HTTPS. Open TCP 80/443 and **UDP 10000**. Turn on JWT token authentication and turn off guests, with the same
`app id` and `secret` you put in this backend's environment:

    JITSI_DOMAIN=meet.example.com      # host only
    JITSI_APP_ID=...                   # = JWT_APP_ID on the Jitsi side
    JITSI_APP_SECRET=...               # = JWT_APP_SECRET on the Jitsi side; keep it out of git

Without these three the online-lesson buttons stay hidden and the endpoints answer 503. The token is HS256 with `aud: "jitsi"`,
`iss` = app id, `sub` = domain, `room`, and a short `exp` (the lesson's end plus 15 minutes, at least an hour after the start).
The teacher and the assistant get `context.user.moderator = true` and `affiliation: "owner"`; how a moderator is spelled depends on
the Jitsi version, so check its docs. Start with 2 vCPU / 4 GB RAM and test with about 16 real devices before the first paid lesson.
