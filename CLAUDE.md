# GSTMatch: rules for working in this repo

GST reconciliation for accountants (CA firms): GSTR-2B vs purchase bills → Matched / Mismatch /
Missing in 2B / Only in 2B → report. See `README.md` and `docs/api-plan.md`.

## Layout
- `frontend/`: Next.js 16 App Router + Tailwind 4, on Vercel (root dir `frontend`). Also read `frontend/AGENTS.md`:
  this Next.js version differs from older docs.
- `backend/`: Express 5 + TypeScript + Prisma 7 + PostgreSQL (Supabase), on Render (root dir `backend`).
- The browser only calls `/api` on the Vercel domain. `frontend/next.config.ts` rewrites it to `${BACKEND_URL}`,
  so cookies are first-party and there is no CORS.

## Decisions (don't change without asking)
- Keep the folder names `frontend/` and `backend/`.
- PostgreSQL with Prisma on free Supabase. Background jobs with pg-boss (Module 4).
- Uploaded files are read, then deleted. Only extracted rows are stored.
- AI bill reading = free Gemini, demo data only.
- Free tools only.

## Module plan (use these numbers everywhere)
0 Setup · 1 Auth · 2 Clients · 3 Uploads & parsing · 4 Matching engine (+ Processing / Process failed pages) ·
5 Reports (Report, Reports, /share/[token], Excel export, share link) · 6 AI bill reading + Review · 7 Dashboard.
Each module = backend API + its frontend pages built to match the design + wiring + tests.

## Code style
- Simple, readable mid-level TypeScript, `strict`. No `any` unless a comment explains why.
- Arrow functions assigned to const: `const getUser = () => {}`.
- Short comments that explain why, not what.
- Backend is folder-by-feature: `backend/src/modules/<name>/{routes,controller,service,schema}.ts`.
- Errors: throw `HttpError(status, message)` (`backend/src/lib/httpError.ts`). The API always answers errors as
  `{ "error": "message" }`, which `frontend/src/lib/api.ts` reads.
- Frontend: Tailwind classes directly in JSX; no CSS files except `globals.css`.
- Brand: indigo `#4F46E5`; fonts IBM Plex Sans + IBM Plex Mono.

## Hard rules
- Never run `git commit` or `git push` unless asked.
- Never write secrets, passwords or connection strings in code, docs or commits. Only in `.env` (ignored) and
  `.env.example` (placeholders).
- No `npm audit fix --force`.
- Ask before deleting any file you didn't create.

## Commands
- Backend (`cd backend`): `npm run dev`, `npm test`, `npm run build`, `npm run typecheck`, `npm run db:migrate`.
- Frontend (`cd frontend`): `npm run dev`, `npm run build`, `npm run lint`.
- Use PowerShell-friendly commands (Windows).
