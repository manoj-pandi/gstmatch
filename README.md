# GSTMatch

Every purchase bill, matched to GSTR-2B.

GSTMatch helps an accountant reconcile GST for many client businesses. Each month, for each client:
1. Upload GSTR-2B and the purchase bills.
2. Review the values the AI isn't sure about.
3. Every bill gets sorted as **Matched**, **Mismatch**, **Missing in 2B** or **Only in 2B**.
4. Get a report with supplier messages, an Excel/PDF download and a 30-day view-only share link.

> Work in progress: a personal project.

## Tech stack

- **Frontend:** Next.js 16 (App Router), TypeScript, Tailwind CSS 4, deployed on Vercel
- **Backend:** Express 5, TypeScript, Prisma 7, deployed on Render
- **Database:** PostgreSQL on Supabase (free tier)
- **Jobs:** pg-boss (Module 4)
- **AI:** Google Gemini, free tier, demo data only (Module 6). Off unless `AI_READING_ENABLED=true` and a `GEMINI_API_KEY` are set.

## Project structure

- `frontend/`: Next.js app. The browser calls `/api/...` and Next.js forwards it to the backend.
- `backend/`: Express API. See [backend/README.md](backend/README.md).
- `docs/api-plan.md`: endpoints, tables and pages for every module.
- `render.yaml`: Render deploy config for the backend.

## Run locally (Node 24)

```powershell
# terminal 1
cd backend; npm install; Copy-Item .env.example .env   # then fill in .env
npm run dev                                            # http://localhost:4000/api/health

# terminal 2
cd frontend; npm install; npm run dev                  # http://localhost:3000
```

## Build plan

0. Setup ✅
1. Auth ✅ (email + password, Google, forgot/reset password)
2. Clients ✅
3. Uploads & parsing ✅ (GSTR-2B JSON/Excel, purchase register Excel/CSV; sample files in `samples/`)
   GSTR-2B Excel import is based on the portal's known layout; JSON is the recommended format.
4. Matching engine ✅ (background matching with pg-boss, Processing and Process failed pages)
5. Reports ✅ (report with filters, supplier messages, Excel, PDF via print, 30-day share link, reports list with carry-forward)
6. AI bill reading + Review ✅ (demo only: Gemini free tier reads sample PDF and photo bills; a Review page for the values it isn't sure about; fake bills in `samples/bills/`)
   Bill files are kept only until you review them, and deleted within 24 hours.
7. Dashboard
