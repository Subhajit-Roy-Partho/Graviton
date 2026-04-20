# Graviton — Physics Lab Worksheet Platform

A Next.js web application where students complete interactive physics lab worksheets, submit answers, and view grades. Integrates with Canvas LMS for authentication, file storage, and grade posting. LLM-powered grading runs server-side.

## What's in here

```
├── src/                    # Next.js app (App Router)
│   ├── app/                # Pages and API routes
│   ├── components/         # UI components (Navbar, MathToolbar, etc.)
│   ├── hooks/              # Custom hooks (academic integrity, etc.)
│   └── lib/                # DB client, auth, store, services
├── scripts/                # Operational Node.js scripts
│   ├── grade-lab-01-submissions.js       # LLM grading pipeline
│   ├── post-canvas-grades.js  # Push grades to Canvas
│   ├── import-lab-01-submissions.js     # Import JSON submissions to DB
│   ├── seed-users.js       # Seed test users
│   ├── seed-labs.js        # Seed lab records
│   └── python/             # Python utilities (PDF download, conversion)
├── rubrics -> ../rubrics   # Symlink to shared rubrics repo
├── worksheets/             # Source worksheet PDFs/docs
├── schema.sql              # Database schema
├── database/               # Oracle-era security scripts
└── package.json
```

## Quick Start

```bash
# Install dependencies
npm install

# Copy env config
cp .env.example .env.local
# Edit .env.local with your credentials

# Initialize database
node scripts/init-db.js

# Start dev server
npm run dev
```

## Grading Workflow

```bash
# 1. Grade submissions using LLM
node scripts/grade-lab-01-submissions.js --all-lab1

# 2. Post grades to Canvas
node scripts/post-canvas-grades.js --lab-id lab-01
```

## Configuration

### Environment Variables

| Variable               | Purpose                                          |
| ---------------------- | ------------------------------------------------ |
| `TURSO_DATABASE_URL`   | Turso/libSQL connection string                   |
| `TURSO_AUTH_TOKEN`     | DB auth token                                    |
| `LLM_BASE_URL`         | OpenAI-compatible LLM endpoint                   |
| `LLM_API_KEY`          | LLM API key                                      |
| `LLM_MODEL`            | Model name (e.g. `gpt-4o`)                       |
| `CANVAS_BASE_URL`      | Canvas instance URL                              |
| `CANVAS_API_TOKEN`     | Canvas API token                                 |
| `CANVAS_COURSE_ID`     | Target Canvas course                             |
| `RUBRICS_PATH`         | Path to rubrics directory (default: `./rubrics`) |
| `MAX_ATTEMPTS_PER_LAB` | Max resubmissions (`0` = unlimited)              |
| `NEXT_PUBLIC_COPY_PASTE_ENABLED` | Enables clipboard actions on lab pages (`true` by default; set `false` to block) |

## Roles

| Role          | Access                                              |
| ------------- | --------------------------------------------------- |
| **Student**   | Own section only — complete worksheets, view scores |
| **TA**        | Assigned students — review, re-grade                |
| **Professor** | Full control — all students, all labs               |
