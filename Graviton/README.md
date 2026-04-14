<div align="center">
  <h1>Graviton</h1>
  <p><strong>AI-assisted physics lab workflows for digital worksheets, rubric grading, and Canvas-connected course operations.</strong></p>
  <p>
    <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white" />
    <img alt="React 19" src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white" />
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" />
    <img alt="Turso or libSQL" src="https://img.shields.io/badge/Turso-libSQL-2F6FEB" />
    <img alt="Canvas integration" src="https://img.shields.io/badge/Canvas-Integrated-C2410C" />
    <img alt="LLM grading" src="https://img.shields.io/badge/LLM-Rubric%20Grading-0F766E" />
  </p>
  <p>
    <a href="./archive/README.2026-04-13.md">Archived README</a>
    |
    <a href="./DEPLOYMENT.md">Deployment Notes</a>
    |
    <a href="./INFO.md">Developer Map</a>
  </p>
</div>

## Overview

Graviton is a Next.js application for physics lab courses. Students complete structured digital worksheets, enter measurements and calculations, submit rich responses that can include tables and whiteboard diagrams, and receive rubric-based feedback. TAs and professors review submissions, track attempts and analytics, and manage grading operations that connect back to Canvas.

The system is more than an AI grader. It combines a student-facing lab interface, role-based review workflows, local-first draft protection, database-backed submission tracking, Canvas file archival, and LLM-assisted scoring scripts for rubric-driven grading.

## What It Solves

| Need | How Graviton addresses it |
| --- | --- |
| Physics labs are hard to grade consistently | Stores submissions in a structured format and grades sections against explicit rubric criteria |
| Students need more than plain text boxes | Supports text, numeric inputs, tables, content blocks, and whiteboard-style diagrams with explanations |
| Lab work gets lost or resubmitted inconsistently | Saves locally first, persists to the backend, tracks attempts, and keeps status visible in the dashboard |
| Instructors already live in Canvas | Uploads submission artifacts to Canvas files and can post final grades and comments back to Canvas |
| Teaching teams need auditability | Records submissions, section-level scoring, grading runs, attendance, and student analytics |

## Core Capabilities

| Area | Current behavior |
| --- | --- |
| Student worksheets | Section-based digital labs with math-friendly input, tables, and drawing surfaces |
| Submission flow | Local backup first, then server sync to the submission API and optional Canvas upload |
| Grading | Section-by-section rubric grading with LLM output normalized into scores and comments |
| Review workflows | Separate student, TA, professor, and manual grading routes with role-based middleware |
| LMS integration | Canvas file storage, enrollment sync scripts, and grade posting scripts |
| Analytics | Attempt counts, time spent, attendance, best score, class statistics, and leaderboard support |
| Export and portability | JSON and PDF export for submissions, with embedded Graviton data in generated PDFs |

## End-to-End Workflow

```mermaid
flowchart LR
  A[Student completes lab] --> B[Local draft backup]
  B --> C[Submission API]
  C --> D[(Turso or libSQL)]
  C --> E[Canvas file archive]
  D --> F[LLM grading script]
  G[Rubric YAML in ../rubrics] --> F
  F --> D
  D --> H[Canvas grade posting script]
  H --> I[Canvas gradebook]
  D --> J[TA and professor review views]
```

## Product Surface

| Audience | What they get |
| --- | --- |
| Students | Dashboard with lab status, scores, feedback, attempt usage, and resume-last-attempt behavior |
| TAs | Section-scoped grading and review workflows |
| Professors | Full-course visibility across labs, students, and grading outcomes |
| Operators | Scripts for database setup, Canvas verification, enrollment sync, grading, import, and grade posting |

## Current Project Notes

- Active authentication is NextAuth credentials-based username/password auth, with a guest path. The current runtime is not Canvas OAuth SSO.
- `rubrics/` is a symlink to `../rubrics`, so grading depends on a sibling rubric repository or equivalent path.
- Automated LLM grading is currently implemented through `scripts/grade-lab1.js`, which targets `lab-01`.
- The repo still contains some older Oracle-era utilities, but the active web app path is Next.js plus Turso or libSQL.

## Tech Stack

- Frontend: Next.js 16 App Router, React 19, TypeScript
- Auth: NextAuth credentials provider
- Data: `@libsql/client` with Turso or local libSQL file URLs
- LMS: Canvas REST API for file and grade operations
- Grading utilities: Node.js scripts, YAML rubric parsing, LLM chat-completions compatible endpoint
- Lab UX: Excalidraw whiteboards, jsPDF export, Mermaid diagrams

## Repository Layout

```text
.
|-- src/
|   |-- app/              # Pages and API routes
|   |-- components/       # Navbar, math toolbar, whiteboard UI, theme toggle
|   |-- hooks/            # Academic integrity behavior
|   `-- lib/              # Auth, DB, store, Canvas, PDF, analytics services
|-- scripts/              # DB, Canvas, grading, import, and maintenance scripts
|-- rubrics -> ../rubrics # External rubric source used by grading scripts
|-- worksheets/           # Source worksheet documents
|-- schema.sql            # Canonical schema reference
|-- INFO.md               # Codebase map for maintainers
`-- DEPLOYMENT.md         # Deployment notes
```

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Create your environment file

There is no committed `.env.example` in this repo. Create `.env.local` manually.

```bash
cat > .env.local <<'EOF'
TURSO_DATABASE_URL=file:local-dev.db
TURSO_AUTH_TOKEN=

NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=replace-with-a-long-random-secret

MAX_ATTEMPTS_PER_LAB=0
NEXT_PUBLIC_COPY_PASTE_ENABLED=true

CANVAS_BASE_URL=
CANVAS_API_TOKEN=
CANVAS_COURSE_ID=
CANVAS_SUBMISSION_FOLDER=Graviton_Submissions

LLM_BASE_URL=http://localhost:4141/v1
LLM_API_KEY=
LLM_MODEL=gpt-5-mini
LLM_TIMEOUT_MS=45000
LLM_TEMPERATURE=0

RUBRICS_PATH=../rubrics
EOF
```

### 3. Initialize the database

Recommended current path:

```bash
node scripts/deploy-db.js
node scripts/migrate-db.js
node scripts/seed-users.js
node scripts/generate-passwords.js
```

Notes:

- `deploy-db.js` works with Turso and `file:` libSQL URLs.
- `migrate-db.js` adds the `password_hash` column used by credentials auth.
- `generate-passwords.js` writes `scripts/passwords.csv` with plaintext passwords. Treat it as sensitive.
- `seed-labs.js` only inserts minimal rows for `lab-01` and `lab-02`. The richer lab definitions used by the UI live in `src/lib/store.ts`.

### 4. Start the app

```bash
npm run dev
```

Open `http://localhost:3000`.

## Day-to-Day Commands

```bash
# App
npm run dev
npm run build
npm run start
npm run lint
npm run typecheck

# Database and users
node scripts/deploy-db.js
node scripts/migrate-db.js
node scripts/seed-users.js
node scripts/generate-passwords.js

# Canvas operations
node scripts/verify-canvas.js
node scripts/sync-canvas-users.js
node scripts/post-grades-to-canvas.js --lab-id lab-01

# Grading and import
node scripts/grade-lab1.js --all-lab1
node scripts/import-submissions.js
```

## Grading Operations

The current automated grading flow is centered on `lab-01`.

```bash
# Grade every lab-01 submission against the rubric
node scripts/grade-lab1.js --all-lab1

# Grade a single submission
node scripts/grade-lab1.js --submission-id <submission-id>

# Push graded scores and comments to Canvas
node scripts/post-grades-to-canvas.js --lab-id lab-01
```

The grading script reads rubric metadata from `../rubrics/MeasurementOfTable/main.yaml`, writes section-level scores into `submission_sections`, updates `submissions`, and logs execution metadata in `grading_runs`.

<details>
<summary>Environment reference</summary>

### App and Auth

| Variable | Purpose |
| --- | --- |
| `TURSO_DATABASE_URL` | Turso or libSQL connection URL, including `file:` URLs for local development |
| `TURSO_AUTH_TOKEN` | Auth token for remote Turso databases |
| `NEXTAUTH_URL` | Public base URL for NextAuth session handling |
| `NEXTAUTH_SECRET` | Secret for JWT/session encryption |
| `MAX_ATTEMPTS_PER_LAB` | Submission limit per lab; `0` means unlimited |
| `NEXT_PUBLIC_COPY_PASTE_ENABLED` | Enables or blocks clipboard behavior on lab pages |
| `NEXT_PUBLIC_USE_MOCK_AUTH` | Optional mock auth toggle for local-only scenarios |
| `DATABASE_PATH` | Only used by `scripts/init-db.js` |

### Canvas

| Variable | Purpose |
| --- | --- |
| `CANVAS_BASE_URL` | Base Canvas instance URL |
| `CANVAS_API_TOKEN` | Canvas API token |
| `CANVAS_COURSE_ID` | Target Canvas course |
| `CANVAS_SUBMISSION_FOLDER` | Root Canvas folder for archived submissions |
| `CANVAS_ASSIGNMENT_MAP` | JSON map from lab ID to Canvas assignment ID |
| `CANVAS_LAB_MAX_SCORE_MAP` | JSON map from lab ID to Canvas max score |
| `CANVAS_ASSIGNMENT_ID_LAB_01` | Single-assignment override for lab 01 |

### Grading

| Variable | Purpose |
| --- | --- |
| `LLM_BASE_URL` | OpenAI-compatible chat-completions base URL |
| `LLM_API_KEY` | API key for the grading model |
| `LLM_MODEL` | Model name used by grading scripts |
| `LLM_TIMEOUT_MS` | Request timeout for grading calls |
| `LLM_TEMPERATURE` | Temperature for grading calls |
| `RUBRICS_PATH` | Path to the shared rubric repository |

</details>

## Key Files

- `src/app/student/lab/[id]/page.tsx`: main student worksheet experience
- `src/app/api/grade/submission/[labId]/[studentId]/route.ts`: submission persistence and attempt handling
- `src/lib/canvasApi.ts`: Canvas folder and file operations
- `src/lib/dataApi.ts`: analytics, leaderboard, and attendance helpers
- `src/lib/store.ts`: local-first lab definitions and browser store
- `scripts/grade-lab1.js`: automated rubric grading for `lab-01`
- `scripts/post-grades-to-canvas.js`: Canvas grade publishing
- `schema.sql`: canonical schema reference

## Documentation

- [INFO.md](./INFO.md) for a maintainer-oriented code map
- [DEPLOYMENT.md](./DEPLOYMENT.md) for deployment notes
- [archive/README.2026-04-13.md](./archive/README.2026-04-13.md) for the previous README snapshot
