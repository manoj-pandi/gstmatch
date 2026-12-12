# GSTMatch

Every purchase bill, matched to GSTR-2B.

GSTMatch reads purchase bills with AI, matches them against GSTR-2B, and explains every mismatch in plain words, so accountants and small businesses know which tax credit is safe to claim and which supplier to call.

> Work in progress: a personal project.

## Tech stack

- **Frontend:** Next.js, TypeScript, Tailwind CSS
- **Backend:** Express 5, TypeScript, Prisma, PostgreSQL (Neon)
- **AI:** Google Gemini Flash
- **Jobs:** pg-boss

## Project structure

- `frontend/`: Next.js app
- `backend/`: Express API and background worker

## Run locally

```bash
cd backend && npm install && npm run dev    # http://localhost:4000/api/health
cd frontend && npm install && npm run dev   # http://localhost:3000
```