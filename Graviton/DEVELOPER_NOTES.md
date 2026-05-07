# Graviton Developer Info

This document is a developer-oriented map of the project: what each code area does, which files own what behavior, and how to safely modify the system.

## 1) What this project is

Graviton is a Next.js app for physics lab submissions.

Primary flows:
- Student signs in (currently `next-auth` credentials provider)
- Student completes lab forms (dynamic fields from local mock/store data)
- Submission is saved locally first, then posted to backend
- Backend stores submission in DB and attempts Canvas file upload
- TA/Professor can review/grade (currently local-store based grade UI + DB-backed submission APIs)

Tech stack:
- Frontend/Backend: Next.js App Router + React + TypeScript (`graviton/`)
- Auth: `next-auth` Credentials provider
- DB client in app code: `@libsql/client` (Turso/libSQL)
- Local/mock fallback: browser `localStorage` (`Store` class)
- Utility/ops scripts: Node and Python in `graviton/scripts/` and `graviton/scripts/python/`

---

## 2) Repository layout

- `README.md`: Main setup and feature overview
- `DEPLOYMENT.md`: Vercel + Turso deployment notes
- `rubrics/`: Assignment config/rubric YAML consumed by grading scripts
- `graviton/scripts/python/`: Python utilities (Canvas download, PDF->JSON extraction)
- `graviton/worksheets/`: Source worksheet files/assets
- `graviton/`: Actual Next.js application and operational scripts

---

## 3) Core application code (`graviton/src`)

### 3.1 App shell and route protection

- `graviton/src/app/layout.tsx`
  - Global app wrapper: `StoreInitializer`, `AuthProvider`, `ThemeProvider`, `Navbar`, `AuthSyncObserver`.
  - Modify here for global providers, site-level layout, nav placement.

- `graviton/src/middleware.ts`
  - Route guarding by role (`student`, `ta`, `professor`) and protected API paths.
  - Modify here if role access rules or protected route list changes.

- `graviton/src/app/globals.css`
  - Global CSS variables/base styles.
  - Modify for app-wide theme tokens and resets.

### 3.2 Authentication

- `graviton/src/lib/authOptions.ts`
  - `next-auth` Credentials provider config.
  - Handles guest login (`guest`/`guest`) and password hash verification (`bcryptjs`) against `users.password_hash`.
  - JWT/session callbacks attach `id`, `role`, `section`, `username` to token/session.
  - Modify here to change login method, session shape, token fields, or provider behavior.

- `graviton/src/app/api/auth/[...nextauth]/route.ts`
  - NextAuth route handler exporting `GET` and `POST`.

- `graviton/src/lib/AuthContext.tsx`
  - App auth abstraction for UI.
  - Supports mock mode (`NEXT_PUBLIC_USE_MOCK_AUTH=true`) and production credentials mode.
  - Modify here if login UX or auth-mode switching changes.

- `graviton/src/components/AuthSyncObserver.tsx`
  - Sets cookie flag after auth; currently does not call backend sync itself.

### 3.3 Database and typed models

- `graviton/src/lib/db.ts`
  - Shared libSQL client creation from `TURSO_DATABASE_URL`/`TURSO_AUTH_TOKEN`.
  - Exports `generateUUID()` helper.

- `graviton/src/lib/types.ts`
  - Shared domain types (`User`, `Lab`, `Submission`, etc.).
  - Modify first when changing shape of user/lab/submission data.

### 3.4 Local mock store and lab definitions

- `graviton/src/lib/store.ts`
  - Browser localStorage-backed data layer used by major UI paths.
  - Contains mock users and full lab definitions (`lab-01`, `lab-02`) used for rendering student forms.
  - APIs: get labs/users/submissions, save submission, shared group data helpers.
  - Modify here to add/edit lab structure in current frontend rendering path.

- `graviton/src/lib/store.ts.bak`
  - Backup/legacy copy; not used by runtime imports.
  - Avoid editing unless intentionally restoring from it.

### 3.5 Submission, Canvas, analytics services

- `graviton/src/lib/submissionService.ts`
  - Save flow: local backup first (`Store.saveSubmission`) then POST to `/api/grade/submission/[labId]/[studentId]`.
  - Handles offline/failed sync fallback.

- `graviton/src/lib/canvasApi.ts`
  - Canvas REST integration (folder creation, file upload/download/listing, enrollments).
  - Uses envs: `CANVAS_BASE_URL`, `CANVAS_API_TOKEN`, `CANVAS_COURSE_ID`, optional folder base.

- `graviton/src/lib/dataApi.ts`
  - DB-level analytics and attendance helpers used by API routes.
  - Includes attempt recording, lab stats, leaderboard, attendance CRUD.

- `graviton/src/lib/pdfService.ts`
  - Client-side PDF export/import helper for submissions.
  - Embeds data markers (`GRAVITON_DATA_START/END`) into generated PDF.

### 3.6 Theme and UI helpers

- `graviton/src/lib/ThemeContext.tsx`
  - Light/dark theme state + localStorage persistence.

- `graviton/src/components/ThemeToggle.tsx`
  - Theme toggle button.

- `graviton/src/components/MathToolbar.tsx`
  - Math symbol insertion toolbar for form fields.

- `graviton/src/hooks/useAcademicIntegrity.ts`
  - Browser restrictions (disable context menu, paste/copy/cut, dev-tools shortcuts).

- `graviton/src/components/Navbar.tsx`
  - Top navigation and logout controls.

- `graviton/src/components/Footer.tsx`
  - Footer + contact/about link.

- `graviton/src/components/StoreInitializer.tsx`
  - Calls `Store.init()` on client load.

### 3.7 Page routes

- `graviton/src/app/page.tsx`
  - Home/login page with credential and guest login.

- `graviton/src/app/student/page.tsx`
  - Student dashboard: lab cards, status, attempts from backend API.

- `graviton/src/app/student/lab/[id]/page.tsx`
  - Main lab form UI (dynamic rendering from lab schema), autosave, math expansions, submit/resubmit logic, JSON/PDF export.
  - This is the biggest behavior file in the app.

- `graviton/src/app/ta/page.tsx`
  - TA dashboard (currently driven from local `Store` submissions).

- `graviton/src/app/professor/page.tsx`
  - Professor dashboard (currently from local `Store` submissions).

- `graviton/src/app/grade/[labId]/[studentId]/page.tsx`
  - Manual grade/review page (reads/writes local `Store`).

- `graviton/src/app/how-it-works/page.tsx`
  - Marketing/architecture explainer page with Mermaid diagrams.

- `graviton/src/app/info/page.tsx`
  - About page.

- `graviton/src/app/debug/user-sync/page.tsx`
  - UI for testing user DB sync endpoint.

### 3.8 API routes

- `graviton/src/app/api/grade/submission/[labId]/[studentId]/route.ts`
  - `GET`: returns submission status + attempt limits.
  - `POST`: validates auth, checks attempts, uploads to Canvas, stores submission, records analytics.

- `graviton/src/app/api/data/analytics/route.ts`
  - Returns per-student analytics, lab stats, leaderboard (role-gated).

- `graviton/src/app/api/data/attendance/route.ts`
  - Attendance record/get endpoints.

- `graviton/src/app/api/user/sync/route.ts`
  - Session user sync diagnostics/manual sync.
  - Note: current auth session may not include `canvasUserId` for credentials mode.

### 3.9 Styling files

CSS Modules styling route/component-specific UI:
- `graviton/src/app/home.module.css`
- `graviton/src/app/page.module.css`
- `graviton/src/app/dashboard.module.css`
- `graviton/src/app/ta/ta.module.css`
- `graviton/src/app/student/lab/lab.module.css`
- `graviton/src/app/how-it-works/page.module.css`
- `graviton/src/app/debug/user-sync/debug.module.css`
- `graviton/src/components/Navbar.module.css`
- `graviton/src/components/MathToolbar.module.css`

Modify these when changing visual design for their matching components/pages.

---

## 4) Database schema and migrations

- `graviton/schema.sql`
  - Canonical schema + sample seed inserts for users/labs.
  - Includes: `users`, `labs`, `submissions`, `submission_sections`, `grading_runs`, `student_analytics`, `attendance`.

- `graviton/migrations/001_add_password_hash.sql`
  - Migration adding `users.password_hash` for credentials auth.

- `graviton/scripts/init-db.js`
  - Local SQLite initialization script (`better-sqlite3`), creates schema and sample lab.

- `graviton/scripts/deploy-db.js`
  - Turso/libSQL deployment bootstrap using `CREATE TABLE IF NOT EXISTS` statements.

- `graviton/scripts/migrate-db.js`
  - Runtime migration helper for `password_hash`.

---

## 5) Operational scripts (`graviton/scripts`)

### Active Turso/libSQL-oriented scripts

- `graviton/scripts/seed-users.js`: Seed test users
- `graviton/scripts/seed-labs.js`: Seed minimal lab records
- `graviton/scripts/generate-passwords.js`: Generate/hash user passwords and emit `passwords.csv`
- `graviton/scripts/sync-canvas-users.js`: Pull Canvas enrollments into DB
- `graviton/scripts/import-lab-01-submissions.js`: Import submission JSON files into DB
- `graviton/scripts/grade-lab-01-submissions.js`: LLM rubric grading pipeline for lab-01 submissions
- `graviton/scripts/post-canvas-grades.js`: Posts graded DB scores/comments back to Canvas submissions
- `graviton/scripts/redact-db.js`: Anonymize user PII
- `graviton/scripts/reset-users.js`: Remove non-whitelisted users
- `graviton/scripts/verify-canvas.js`: Verify Canvas API access
- `graviton/scripts/extract-pdf-submission-json.js`: Extract embedded Graviton JSON from one PDF

#### `graviton/scripts/post-canvas-grades.js` properties

- Purpose:
  - Push `submissions.total_score` + feedback to Canvas assignment grades/comments.
  - Only posts eligible rows: `status='graded'` and `total_score > 0`.

- Canvas target resolution:
  - Student target user comes from `users.canvas_user_id` (joined by `submissions.student_id`).
  - Assignment target comes from:
    - `CANVAS_ASSIGNMENT_MAP` (JSON map by lab id), or
    - `CANVAS_ASSIGNMENT_ID_LAB_01`, or
    - fallback for `lab-01`: `rubrics/MeasurementsOfATable/main.yaml -> assignment_id`.

- Score curving options:
  - `--curve-to-max`:
    - Computes highest score in current selection and applies uniform shift to all selected students:
      - `diff = target_max - highest_selected_score`
      - `posted_score = min(target_max, original_score + diff)`
  - `--curve-max-score <number>`:
    - Explicit `target_max`.
  - If `--curve-max-score` is not supplied, target max resolves from:
    - `CANVAS_LAB_MAX_SCORE_MAP` (JSON map by lab id), or
    - fallback for `lab-01`: `rubrics/MeasurementsOfATable/main.yaml -> grading.total_points`.

- CLI arguments:
  - `--dry-run`: Print intended Canvas payloads without posting.
  - `--lab-id <labId>`: Restrict posting set to one lab.
  - `--submission-id <id>`: Restrict to one submission.
  - `--limit <n>`: Limit number of eligible rows processed.
  - `--curve-to-max`: Enable curve.
  - `--curve-max-score <n>`: Override target max for curve.

- NPM command:
  - `npm run canvas:post-grades -- [flags]`

Legacy Oracle-era and one-off debug scripts were removed from the working tree during repo cleanup. Git history is the recovery path if any of them need to be inspected again.

---

## 6) Root-level Python utilities (`graviton/scripts/python/`)

- `graviton/scripts/python/download_canvas_submissions.py`
  - Reads assignment metadata from `rubrics/<name>/main.yaml` and downloads Canvas assignment attachments into `downloads/<student_id>/`.

- `graviton/scripts/python/extract_submission_json_batch.py`
  - Batch process downloaded PDFs to extract embedded Graviton JSON markers or parse text-based PDFs.
  - Writes outputs under `rubrics/<name>/json_output/`.

- `graviton/scripts/python/requirements.txt`
  - Dependencies for Python scripts.

- `rubrics/MeasurementsOfATable/main.yaml`
  - Assignment IDs + grading rubric used by scripts (especially `grade-lab-01-submissions.js`).

---

## 7) How to modify common features

### A) Add or edit a lab form

1. Edit lab schema in `graviton/src/lib/store.ts` (`MEASUREMENT_LAB` or `LINEAR_MOTION_LAB`).
2. Keep field IDs stable if existing submissions already use them.
3. If adding computed fields/logic, extend `graviton/src/app/student/lab/[id]/page.tsx`.
4. If the backend must know the new fields (grading/analytics), update script/API code accordingly.

### B) Change auth behavior

1. Update provider/callback logic in `graviton/src/lib/authOptions.ts`.
2. If session fields change, update `graviton/src/lib/AuthContext.tsx` and middleware role checks in `graviton/src/middleware.ts`.
3. If DB schema needed (new user columns), add migration SQL and script updates.

### C) Change submission rules (attempt limits, status, storage)

1. Update `graviton/src/app/api/grade/submission/[labId]/[studentId]/route.ts`.
2. Keep frontend status handling in sync in:
   - `graviton/src/app/student/page.tsx`
   - `graviton/src/app/student/lab/[id]/page.tsx`
   - `graviton/src/lib/submissionService.ts`
3. If schema changes required, update `graviton/schema.sql` + migration scripts.

### D) Change Canvas integration

1. Update API calls in `graviton/src/lib/canvasApi.ts`.
2. Verify required envs and token scopes.
3. Validate with `graviton/scripts/verify-canvas.js` and optional sync script.

### E) Change grading automation

1. Rubric: `rubrics/MeasurementsOfATable/main.yaml`.
2. LLM grading pipeline: `graviton/scripts/grade-lab-01-submissions.js`.
3. DB result storage tables: `submission_sections`, `grading_runs`, `submissions.feedback/total_score`.

### F) Move from mock/local-store grading dashboards to DB-backed grading

Current TA/professor dashboards and grade page largely use `Store` (browser localStorage), while submission APIs are DB-backed.

To unify behavior:
1. Add DB-backed list/grade APIs.
2. Update:
   - `graviton/src/app/ta/page.tsx`
   - `graviton/src/app/professor/page.tsx`
   - `graviton/src/app/grade/[labId]/[studentId]/page.tsx`
3. Keep `Store` only as offline/student backup if desired.

---

## 8) Environment variables (most important)

- App/auth:
  - `NEXTAUTH_SECRET`
  - `NEXTAUTH_URL`

- Database:
  - `TURSO_DATABASE_URL`
  - `TURSO_AUTH_TOKEN`
  - optional `DATABASE_PATH` for local sqlite scripts

- Canvas:
  - `CANVAS_BASE_URL`
  - `CANVAS_API_TOKEN`
  - `CANVAS_COURSE_ID`
  - optional `CANVAS_SUBMISSION_FOLDER`

- Submission policy:
  - `MAX_ATTEMPTS_PER_LAB` (`0` = unlimited in current API logic)

- LLM grading script:
  - `LLM_BASE_URL`
  - `LLM_API_KEY`
  - `LLM_MODEL`
  - `LLM_TIMEOUT_MS`
  - `LLM_TEMPERATURE`

- Canvas grade-posting script:
  - `CANVAS_ASSIGNMENT_ID_LAB_01` (optional single-lab shortcut)
  - `CANVAS_ASSIGNMENT_MAP` (optional JSON: `{"lab-01":YOUR_ASSIGNMENT_ID}`)
  - `CANVAS_LAB_MAX_SCORE_MAP` (optional JSON for curve target max: `{"lab-01":24}`)

---

## 9) Known architectural notes for future maintainers

- The codebase currently mixes two data paths:
  - Local `Store` (client localStorage) for many UI reads/writes
  - Turso DB + API routes for submission/analytics
- Some documentation and pages reference Canvas OAuth, but runtime auth is currently credentials-based.
- The active operational path is Turso/libSQL plus the scripts currently present under `graviton/scripts/` and `graviton/scripts/python/`.

---

## 10) Recommended safe change workflow

1. Change types first (`graviton/src/lib/types.ts`) when data contracts change.
2. Update API route and DB schema/migration together.
3. Update frontend pages consuming those contracts.
4. Run lint/build and at least one end-to-end submission test.
5. If changing grading/rubric, run `grade-lab-01-submissions.js` in a controlled test set before production use.
