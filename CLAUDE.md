# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository Structure

This is a monorepo with three independent projects:

- **`Graviton/`** — Next.js web app for student lab worksheets, grading UI, and admin
- **`grader/`** — Python CLI pipeline for batch OCR + LLM-based grading
- **`rubrics/`** — Shared YAML rubric definitions consumed by both systems

## Graviton (Next.js App)

### Commands

All commands run from the `Graviton/` directory:

```bash
npm run dev          # Start dev server on :3000
npm run build        # Production build
npm run lint         # Run ESLint
npm run typecheck    # TypeScript check (tsc --noEmit)

# Database
node scripts/init-db.js        # Initialize DB schema
node scripts/deploy-db.js      # Deploy schema to Turso

# Grading operations
npm run grade:lab1             # Grade first submission for lab 1
npm run grade:lab1:all         # Grade all lab 1 submissions
npm run canvas:post-grades     # Post grades to Canvas LMS
```

### Architecture

**App Router** (`src/app/`):
- `/student/[labId]` — Student worksheet (submit answers, draw diagrams)
- `/ta/dashboard` — TA review and submission tracking
- `/professor/analytics` — Class stats and attendance
- `/admin/[labId]` — Lab authoring (YAML import/export, versioning)
- `/grade/[labId]` — Manual grading interface

**API Routes** (`src/app/api/`):
- `auth/[...nextauth]` — NextAuth credentials login
- `labs/` — Lab listing and detail
- `grade/submission/[labId]/[studentId]` — Fetch/save submissions
- `admin/labs/[labId]/` — Publish, import-yaml, export-yaml, history, rollback
- `data/` — Analytics and attendance

**Core Library** (`src/lib/`):
- `db.ts` — Turso/libSQL client (direct SQL, no ORM; `crypto.randomUUID()` for PKs)
- `authOptions.ts` + `middleware.ts` — NextAuth config and role-based route protection
- `submissionService.ts` — Save and sync submissions to DB and Canvas
- `canvasApi.ts` — Canvas REST API integration (file upload, grade posting)
- `store.ts` — Mock/localStorage data layer for development
- `pdfService.ts` — PDF export via jspdf
- `types.ts` — TypeScript domain models

**Key Components** (`src/components/`):
- `WhiteboardField.tsx` — Excalidraw canvas for free-hand diagrams
- `MathToolbar.tsx` — Equation input helper

### Database

Uses Turso (managed libSQL) in production, local SQLite in dev. Schema in `schema.sql`. No ORM — raw SQL via `db.execute()` with named parameters.

Core tables: `users`, `labs`, `submissions`, `submission_sections` (per-section scores), `grading_runs` (audit trail).

### Authentication

NextAuth.js Credentials Provider. Roles: `student`, `ta`, `professor`. Route protection enforced in `middleware.ts`. Session JWT includes `id`, `role`, `section`, `username`.

### Environment Variables

Copy `.env.example` to `Graviton/.env.local`:

```
TURSO_DATABASE_URL=file:local-dev.db   # or turso://... in prod
TURSO_AUTH_TOKEN=
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=
LLM_BASE_URL=                          # LLM grading endpoint
LLM_API_KEY=
LLM_MODEL=
CANVAS_BASE_URL=https://your-institution.instructure.com
CANVAS_API_TOKEN=
CANVAS_COURSE_ID=
MAX_ATTEMPTS_PER_LAB=0                 # 0 = unlimited
```

## Grader (Python CLI)

Run from `grader/`:

```bash
python setup_course.py --input "courses/NewtonLaws"     # Init DB + import CSV
python grade_course.py --input "courses/NewtonLaws"     # OCR + LLM grading
python post_course_grades.py --input "courses/NewtonLaws" # Post to Canvas
python run_course_pipeline.py --input "courses/NewtonLaws" # Full pipeline
```

Requires Python dependencies from `grader/requirements.txt`. LLM endpoint configured via `grader/.env` (`GRADER_ENDPOINT`, `GRADER_API_KEY`, `GRADER_MODEL`).

## Rubrics

YAML files in `rubrics/<LabName>/main.yaml` define:
- Course/assignment IDs for Canvas
- Lab sections with point values and grading criteria
- Used by both Graviton (via `admin` import) and `grader/` scripts

The YAML format is documented in `rubrics/README.md`.

## Data Flow

Student submits worksheet → saved to Turso DB → optionally synced to Canvas as a file → LLM grading script reads submission → scores written back to `submission_sections` + `grading_runs` → grades posted to Canvas via API.
