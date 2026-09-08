# Toshqondiy Academy — production notes

This app is **live for a real client** — real students, parents, and staff
accounts, not a sandbox. Treat `main` accordingly.

## What's live

- **Backend (API + Telegram bot)**: a Vultr droplet, running as the
  `education-lms-api` systemd service, behind nginx with a real
  Let's Encrypt certificate (`https://96.30.207.101.sslip.io`).
- **Dashboard + Telegram Mini App**: two separate Vercel projects, both
  auto-deploying from this repo already.
- **Auto-deploy to the Vultr backend**: any push to `main` that touches
  `server/`, `package.json`, or `package-lock.json` triggers
  `.github/workflows/deploy-backend.yml`, which SSHs in, pulls, reinstalls
  dependencies, restarts the service — and now health-checks the result
  and **automatically rolls back** to the previous commit if the restart
  doesn't come back healthy. See that workflow file for exactly how.

## Data safety — already structurally guaranteed, keep it that way

Student/lesson/homework data and uploaded files live in
`/root/education_lms_data` on the droplet — **outside** the git-tracked
`/root/education_lms` checkout (`DATA_DIR` in `.env`). A `git pull` can
never touch it. Don't ever change `DATA_DIR` to point inside the repo
directory, and don't add any deploy step that deletes or overwrites that
directory.

Vultr's automatic backups are also enabled on the droplet as a second
layer against catastrophic loss (disk failure, accidental deletion) —
not a substitute for the above, just extra insurance.

## Before pushing a change that touches `server/`

A push to `main` deploys to production within seconds. Before pushing:

1. Run it locally first (`rm -rf server/data && node server/index.js`,
   confirm it starts and `/api/health` responds).
2. For anything touching auth, permissions, scoping, or money (payment
   status, ratings, roles), write a quick throwaway test script hitting
   the live local backend and confirm the specific behavior — this
   project's whole history is built on doing that before every commit,
   keep doing it.
3. `npx vite build` (or `./node_modules/.bin/vite build` — **not**
   `npx vite` alone, which can resolve a different globally-cached Vite
   version than this project's) to confirm the frontend still builds.

If a deploy does fail its health check and auto-rolls-back, the GitHub
Actions run will be visibly red — treat that as needing a real fix on the
next push, not a reason to force it through.
