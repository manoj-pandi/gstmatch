# GSTMatch API (backend)

Express 5 + TypeScript + Prisma 7 + PostgreSQL (Supabase). Deployed on Render.

## Local setup

Needs Node 24 (see the root `.nvmrc`) and a free Supabase project (steps below).

```powershell
cd backend
npm install                 # also runs `prisma generate`
Copy-Item .env.example .env # then paste your own values into .env
npm run db:deploy           # apply migrations to your database
npm run dev                 # http://localhost:4000/api/health
```

## Environment variables

All of them are checked at startup (`src/config/env.ts`). A missing or wrong one stops the server with a clear message.

| Name | Example | What it's for |
|---|---|---|
| `NODE_ENV` | `development` | `production` hides error details from users |
| `PORT` | `4000` | Render sets this itself |
| `CLIENT_ORIGIN` | `http://localhost:3000` | the website's address, for links in emails and share links |
| `DATABASE_URL` | Supabase transaction pooler, port 6543 | app queries |
| `DIRECT_URL` | Supabase session pooler, port 5432 | migrations and the matching queue (pg-boss) |
| `MATCH_FORCE_FAIL` | optional, `1` | makes every matching run fail, to try the failed screen locally. Ignored in production. |
| `JWT_SECRET` | 48+ random characters | signs the login cookie. Changing it logs everyone out. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | optional | "Continue with Google". Empty means off. |
| `RESEND_API_KEY`, `EMAIL_FROM` | optional | password-reset emails. Empty means the link is printed in the terminal (not in production). |
| `AI_READING_ENABLED` | `false` | `true` turns on AI bill reading (Module 6, demo only). Needs `GEMINI_API_KEY` too. |
| `GEMINI_API_KEY` | optional | a free Gemini API key from https://aistudio.google.com/apikey. Never logged. |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | the Gemini model that reads bills |

## Scripts

| Script | Does |
|---|---|
| `npm run dev` | run with auto-reload, reading `.env` |
| `npm run build` / `npm start` | compile to `dist/` / run it |
| `npm test` | Vitest + Supertest (no database needed) |
| `npm run typecheck` | TypeScript check only |
| `npm run db:generate` | rebuild the Prisma client in `src/generated/prisma` |
| `npm run db:migrate` | create and apply a new migration while developing |
| `npm run db:deploy` | apply committed migrations (what Render runs) |
| `npm run db:status` | show which migrations are applied |
| `npm run sample-check` | run the matching engine on `samples/` and print the case table |
| `npm run bills` | rebuild the 10 fake bills in `samples/bills/` and their `truth.json` |
| `npm run ai-check` | read `samples/bills/` with the real Gemini (needs `GEMINI_API_KEY`) and print field-by-field accuracy |

## Database connection (why two URLs)

- **`DATABASE_URL`**: the **transaction pooler** (port 6543) handles many short queries.
  - Prisma's `pg` adapter doesn't use named prepared statements, so it works with this pooler.
- **`DIRECT_URL`**: migrations need a real session, so they use the **session pooler** (port 5432).
  - pg-boss (Module 4) needs a session too, for advisory locks and LISTEN/NOTIFY.
  - Supabase's "Direct connection" host is IPv6-only, and Render can't reach IPv6. So we use the session pooler, not the direct host.
- **SSL:** Supabase signs its certificates with its own CA.
  - In `node-postgres`, `sslmode=require` means full certificate checking. That check fails with "self-signed certificate in certificate chain".
  - `DATABASE_URL` therefore ends with `?uselibpqcompat=true&sslmode=require`: the connection is encrypted, using the standard Postgres meaning of `require`.
  - `DIRECT_URL` ends with `?uselibpqcompat=true&sslmode=require` too. Prisma's migrate accepts it, and pg-boss (which uses `node-postgres`) needs it. The queue adds it by itself if it's missing, so `?sslmode=require` alone still works.
  - Stricter option for later: download Supabase's CA certificate (Database Settings → SSL Configuration) and verify it with `sslmode=verify-full`.
- **Prisma 7 notes:**
  - The migration URL lives in `prisma.config.ts`, not in `schema.prisma`.
  - The app connects through `@prisma/adapter-pg` (`src/db.ts`).
  - Prisma no longer loads `.env` by itself; `prisma.config.ts` loads it when it exists.
- **Free-plan pausing:** Supabase pauses a free project after 7 days without activity. Restore it from the dashboard. While it's paused, `/api/health` reports `"db": "down"`.

## Auth (Module 1)

- Login state is a signed JWT in an httpOnly, `SameSite=Lax` cookie named `session` (7 days).
  - The browser reaches the API through the Vercel rewrite, so the cookie is first-party.
- Passwords are hashed with bcrypt (12 rounds).
  - A wrong email and a wrong password get the same message, and take about the same time.
- Rate limits:
  - 20 auth requests per 15 minutes per IP;
  - 5 wrong passwords per 15 minutes per email.
- **Logging out everywhere:** each cookie carries the user's `sessionVersion`. A password reset bumps it, so old cookies stop working.
- **Reset links:**
  - single-use, valid for 60 minutes;
  - only a SHA-256 hash is stored;
  - asking for a new link cancels the old one.
- **Google login:** OAuth code flow with PKCE and `state`.
  - Accounts are linked by verified email.
  - If the existing account's email was never verified, its password is removed on linking. This stops someone who signed up with another person's address from keeping access.

### Set up Google login

1. https://console.cloud.google.com → create a project.
2. **Google Auth Platform → Branding:** app name GSTMatch and your support email.
   - Audience: External. Add yourself as a test user while the app is in "Testing".
3. **Clients → Create client → Web application.** Fill in:
   - **Authorized JavaScript origins:** `http://localhost:3000` and your Vercel URL.
   - **Authorized redirect URIs:** `http://localhost:3000/api/auth/google/callback` and `https://<your-site>.vercel.app/api/auth/google/callback`.
4. Copy the client ID and secret into `backend/.env` (and into Render).
   - The redirect URI must match `CLIENT_ORIGIN` + `/api/auth/google/callback` exactly.

### Reset emails (optional)

Render's free plan blocks SMTP, so emails go through Resend's HTTP API (free tier).
- Create an API key at resend.com.
- `EMAIL_FROM` must use a domain you've verified there.
- Without a domain, `onboarding@resend.dev` can only send to your own Resend account email.

## AI bill reading (Module 6, demo only)

Gemini's free tier may use what you send to improve Google's products, so AI reading is for **sample bills only**:
it is off unless `AI_READING_ENABLED=true` and `GEMINI_API_KEY` are set, and each user confirms once before the first AI upload.

- Bill files are kept only until you review them, and deleted within 24 hours (an hourly job removes expired ones). Their contents are never logged.
- The bill is data, never instructions: the prompt says so, the model must answer JSON in a fixed schema, and every answer is checked with zod.
- Try it: set the two variables in `.env`, restart, and upload the fake bills from `samples/bills/`. `npm run ai-check` prints how many fields Gemini read right on those bills.

## Deploy on Render

`render.yaml` (repo root) describes the service:
- free plan, Singapore region, root dir `backend`;
- Node 24;
- migrations run on start;
- health check `/api/health`.

1. Push the repo to GitHub.
2. Render → **New → Blueprint** → choose the repo. Render reads `render.yaml`.
3. When asked, paste `DATABASE_URL`, `DIRECT_URL` and `CLIENT_ORIGIN` (your Vercel URL, like `https://gstmatch.vercel.app`).
   - `JWT_SECRET` is generated by Render.
   - The Google and Resend values are optional.
4. Deploy. Open `https://<your-service>.onrender.com/api/health` and check for `{"ok":true,"db":"up",...}`.

The free plan sleeps after 15 minutes without traffic. The first request after that takes about a minute.
