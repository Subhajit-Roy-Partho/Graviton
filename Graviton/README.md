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
├── src/                    # Next.js app (App Router)
│   ├── app/                # Pages and API routes
│   ├── components/         # UI components (Navbar, MathToolbar, etc.)
│   ├── hooks/              # Custom hooks (academic integrity, etc.)
│   └── lib/                # DB client, auth, store, services
├── scripts/                # Operational Node.js scripts
│   ├── grade-lab.js                     # Generic LLM grading (any lab)
│   ├── watch-and-grade.js               # Auto-grades new submissions on a timer
│   ├── grade-lab-01-submissions.js      # Legacy lab-01-specific grader
│   ├── post-canvas-grades.js            # Push grades to Canvas
│   ├── import-lab-01-submissions.js     # Import JSON submissions to DB
│   ├── migrate-db.js                    # Run DB migrations against Turso
│   ├── migrate-db-002.js                # Add student_analytics + attendance tables
│   ├── seed-users.js                    # Seed test users
│   ├── seed-labs.js                     # Seed lab records
│   └── python/                          # Python utilities (PDF download, conversion)
├── rubrics -> ../rubrics   # Symlink to shared rubrics repo
├── worksheets/             # Source worksheet PDFs/docs
├── schema.sql              # Database schema
└── package.json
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
node scripts/migrate-db-002.js      # adds student_analytics + attendance tables
node scripts/seed-users.js
node scripts/generate-passwords.js

# Grading — generic (any lab)
npm run grade:lab -- --lab lab-01              # grade oldest ungraded submission
npm run grade:lab -- --lab lab-01 --all        # grade all lab-01 submissions
npm run grade:lab -- --lab lab-02 --dry-run    # preview without writing to DB
npm run grade:watch                            # grade all ungraded right now, exit
npm run grade:watch:live                       # persistent watcher (Ctrl+C to stop)

# Grading — legacy lab-01 shortcut
npm run grade:lab1
npm run grade:lab1:all

# Canvas operations
node scripts/verify-canvas.js
node scripts/sync-canvas-users.js
node scripts/post-grades-to-canvas.js --lab-id lab-01
```

## Grading Operations

### `grade-lab.js` — grade any lab on demand

The generic grading script replaces the older lab-01-specific script and works with any lab that has a rubric YAML.

```bash
# Grade the oldest ungraded submission for a given lab
node scripts/grade-lab.js --lab lab-01

# Grade every submission for a lab
node scripts/grade-lab.js --lab lab-02 --all

# Grade one specific submission by ID
node scripts/grade-lab.js --lab lab-06 --submission-id <submission-id>

# Dry run — calls the LLM but writes nothing to the database
node scripts/grade-lab.js --lab lab-01 --all --dry-run
```

Supported labs and their rubric directories:

| Lab ID | Rubric directory |
| --- | --- |
| `lab-01` | `MeasurementsOfATable` |
| `lab-02` | `LinearMotion` |
| `lab-05` | `ConservationMomentum` |
| `lab-06` | `Pendulum` |
| `lab-07` | `HookesLaw` |
| `lab-08` | `ArchiMedesPrinciple` |
| `lab-09` | `Waves` |
| `lab-10` | `SpeedOfSound` |

To add a new lab: add an entry to the `RUBRIC_DIR_BY_LAB` constant in `scripts/grade-lab.js` and ensure the matching `rubrics/<Dir>/main.yaml` exists.

### `watch-and-grade.js` — auto-grade new submissions

Polls the database for submissions with `status = 'submitted'` and grades them automatically. Designed to run either as a persistent background process or as a cron job.

```bash
# Grade all ungraded submissions right now, then exit (good for cron)
node scripts/watch-and-grade.js --once

# Watch all labs continuously, polling every 30 seconds
node scripts/watch-and-grade.js

# Watch one lab only, poll every 60 seconds
node scripts/watch-and-grade.js --lab lab-01 --interval 60

# Dry run to preview without writing anything
node scripts/watch-and-grade.js --once --dry-run
```

**npm shortcuts:**

```bash
npm run grade:watch         # --once pass across all labs
npm run grade:watch:live    # persistent watcher (default 30s interval)
npm run grade:lab -- --lab lab-01 --all   # grade all lab-01 submissions
```

The watcher groups by lab ID, loads each rubric once per cycle, and processes submissions in order of submission time. Labs with no rubric mapping are skipped with a warning. A graceful `Ctrl+C` / `SIGTERM` shuts down the interval and closes the database connection.

> **Important:** Do not run multiple watcher instances simultaneously against the same database. There is no row-level lock between `status = 'submitted'` query and the final `status = 'graded'` update, so concurrent processes can grade the same submission twice.

### Grading flow (for both scripts)

1. Reads rubric YAML from `rubrics/<Dir>/main.yaml`
2. For each rubric section, sends a structured prompt to the LLM endpoint (`LLM_BASE_URL/chat/completions`)
3. Parses the JSON score+comment response; retries with a repair prompt if the output is malformed
4. Writes section-level scores to `submission_sections` (replacing any previous run)
5. Updates `submissions.total_score`, `submissions.feedback`, `submissions.status = 'graded'`
6. Appends an audit row to `grading_runs`

```bash
# After grading, push scores and comments to Canvas
node scripts/post-grades-to-canvas.js --lab-id lab-01
```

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
- `scripts/grade-lab.js`: generic LLM grading for any supported lab
- `scripts/watch-and-grade.js`: continuous or one-shot auto-grader for new submissions
- `scripts/post-grades-to-canvas.js`: Canvas grade publishing
- `schema.sql`: canonical schema reference

## Documentation

- [INFO.md](./INFO.md) for a maintainer-oriented code map
- [DEPLOYMENT.md](./DEPLOYMENT.md) for deployment notes
- [archive/README.2026-04-13.md](./archive/README.2026-04-13.md) for the previous README snapshot
