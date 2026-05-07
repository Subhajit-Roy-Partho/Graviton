# Physics Lab Grading System — Full Documentation

## Table of Contents

1. [High-Level Overview](#1-high-level-overview)
2. [System Architecture](#2-system-architecture)
3. [Service 1: `grader/` — Python CLI Grading Pipeline](#3-service-1-grader--python-cli-grading-pipeline)
4. [Service 2: `graviton/` — Next.js Worksheet Web App](#4-service-2-graviton--nextjs-worksheet-web-app)
5. [Service 3: `rubrics/` — Shared YAML Rubric Definitions](#5-service-3-rubrics--shared-yaml-rubric-definitions)
6. [Setup Guide](#6-setup-guide)

---

## 1. High-Level Overview

This system automates the grading of physics lab assignments for introductory physics courses. It has **three independent services** that work together:

| Service         | Language          | What it does                                                                                                                            | Inputs                                                                            | Outputs                                                             |
| --------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| **`grader/`**   | Python            | Grades post-lab quizzes (imported from CSV) and lab submissions (OCR'd PDFs) using LLM APIs, then posts scores to Canvas                | Post-lab CSV export, lab submission PDFs, rubric `.txt` files, `main.yaml` config | SQLite database with scores + comments, Canvas grade entries        |
| **`graviton/`** | Next.js + Node.js | Web app where students fill out interactive lab worksheets in the browser; server-side LLM grading via Node scripts; Canvas integration | Student form submissions (JSON), rubric YAMLs                                     | Turso/libSQL database with per-section scores, Canvas grade entries |
| **`rubrics/`**  | YAML              | Shared grading contracts defining sections, point values, answer field mappings, and LLM evaluation criteria                            | _(authored by instructors)_                                                       | Consumed by both `grader/` and `graviton/`                          |

### When to use which service

- **`grader/`** — Use when students take a **Canvas post-lab quiz** (answers exported as CSV) or submit **handwritten/PDF lab reports** that need OCR.
- **`graviton/`** — Use when students complete **interactive digital worksheets** directly in the browser (the newer workflow).
- Both services can post grades to the same Canvas course.

---

## 2. System Architecture

```
┌─────────────────────────────────┐
│         rubrics/                │  Shared YAML definitions
│  MeasurementsOfATable/main.yaml  │  (points, keys, LLM criteria)
│  NewtonLaws/main.yaml          │
│  ...                           │
└──────────┬──────────┬──────────┘
           │          │
     consumed by      consumed by
           │          │
           ▼          ▼
┌─────────────────┐  ┌──────────────────────────────┐
│    grader/      │  │         graviton/             │
│  (Python CLI)   │  │  (Next.js + Node.js scripts) │
│                 │  │                                │
│  CSV → SQLite   │  │  Browser form → Turso DB      │
│  PDF → OCR →    │  │  Node LLM grader →            │
│   LLM grading   │  │   per-section scores          │
│  → Canvas POST  │  │  → Canvas POST                │
└────────┬────────┘  └───────────────┬───────────────┘
         │                           │
         ▼                           ▼
   ┌───────────────────────────────────┐
   │           Canvas LMS              │
   │  (students see grades + feedback) │
   └───────────────────────────────────┘
```

---

## 3. Service 1: `grader/` — Python CLI Grading Pipeline

### 3.1 Purpose

A **three-step command-line pipeline** that:

1. **Sets up** a local SQLite database and imports student data / post-lab answers from a Canvas CSV export
2. **Grades** each answer by sending it (with a rubric prompt) to an LLM API, stores scores + comments
3. **Posts** the final scores and formatted feedback to Canvas

### 3.2 Directory Structure

```
grader/
├── setup_course.py                  # Step 1: DB init + CSV import
├── grade_course.py                  # Step 2: LLM grading engine
├── post_course_grades.py                   # Step 3: Post grades to Canvas
├── run_course_pipeline.py            # Runs all 3 steps end-to-end
├── main.yaml                  # Root-level example config
├── requirements.txt           # Python dependencies
├── database/
│   ├── schema.sql             # Base SQLite schema
│   └── init.sql               # Additional init SQL
├── grading-system-prompt.txt  # Generic LLM grading prompt
├── ocr-system-prompt.txt      # OCR extraction prompt
├── courses/                    # Per-lab configurations
│   ├── NewtonLaws/
│   │   ├── main.yaml
│   │   └── rubric-q*.txt
│   ├── Projectile/
│   ├── Pendulum/
│   └── ...
├── Course2/                   # Advanced PDF report grading
├── original/                  # Legacy scripts (reference only)
└── docs/                      # Documentation
```

### 3.3 Inputs and Outputs

|                   | Details                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------- |
| **Primary input** | A _course folder_ (e.g., `courses/NewtonLaws/`) containing a `main.yaml` config file               |
| **Data inputs**   | Post-lab CSV (Canvas quiz export), lab submission PDFs/images                                     |
| **Config inputs** | `main.yaml` (course metadata, question mapping, rubric file paths, Canvas IDs), `.env` (API keys) |
| **Outputs**       | SQLite database (`grades.db`) with per-student scores and LLM comments, Canvas entries via API    |

### 3.4 The `main.yaml` Configuration File

Every course folder must have a `main.yaml`. Here's the full annotated structure:

```yaml
# ── Course metadata ──
  course:
    name: "Physics 101 - Newton's Laws"
    lab_name: "Newton's Laws"
  term: "Fall 2024"

# ── Input file paths (relative to this folder) ──
inputs:
  lab_manual: "PHY 113_Lab_Newtons Laws.pdf"
  postlab_csv: "PostLab _Newton's Laws_ Quiz Student Analysis Report.csv"
  submissions_folder: "submissions"

# ── Output file paths (relative to this folder) ──
outputs:
  database: "physics_lab_grading.db"
  log_file: "pipeline.log"
  lab_manual_html: "lab_manual.html"

# ── Database schema location (relative to grader/ root) ──
database:
  schema: "database/schema.sql"

# ── Grading configuration ──
grading:
  # Per-question rubric files (relative to this folder)
  rubrics:
    q1: "rubric-q1-objective.txt"
    q2: "rubric-q2-mass-transfer.txt"
    q3: "rubric-q3-prediction.txt"

  # Maps CSV question IDs → question number
  question_mapping:
    100001: 1 # Q1: Lab objective
    100002: 2 # Q2: Mass transfer reasoning
    100003: 3 # Q3: Predicted acceleration

  # Max points per question
  max_points:
    q1: 3
    q2: 3
    q3: 4

  # Fallback prompt if no rubric file matches
  generic_prompt: "grading-system-prompt.txt"

# ── Canvas LMS settings ──
canvas:
  course_id: YOUR_COURSE_ID
  assignment_id: YOUR_ASSIGNMENT_ID
  base_url: "https://your-institution.instructure.com"
  # api_token: set in .env for security

# ── Service endpoints (overridable by .env) ──
environment:
  ocr:
    endpoint: "http://localhost:1212/v1"
    model: "qwen-vl-2b"
  grader:
    endpoint: "https://api.openai.com/v1"
    model: "gpt-4o"
    max_tokens: 128000
  parallel:
    enabled: false
    workers: 4
```

### 3.5 Step-by-Step Pipeline

#### Step 1: `setup_course.py` — Database Init + CSV Import

```bash
python setup_course.py --input "courses/NewtonLaws"
```

**What it does:**

1. **Reads `main.yaml`** from the course folder.
2. **Creates SQLite database** using `database/schema.sql` as a base. Dynamically generates the `postlab_grades` table schema based on how many questions and max points are defined in `main.yaml`:
   ```sql
   CREATE TABLE IF NOT EXISTS postlab_grades (
       student_id INTEGER NOT NULL UNIQUE,
       q1_score REAL CHECK (q1_score BETWEEN 0 AND 3),
       q1_comment TEXT,
       q2_score REAL CHECK (q2_score BETWEEN 0 AND 3),
       q2_comment TEXT,
       q3_score REAL CHECK (q3_score BETWEEN 0 AND 4),
       q3_comment TEXT,
       total_score REAL CHECK (total_score BETWEEN 0 AND 10),
       ...
   );
   ```
3. **Parses the CSV** header to discover question columns (format: `"100001: What was the objective..."`).
4. **Imports students** (`id`, `name`, `section`, `section_id`) into the `students` table.
5. **Imports answers** for each question into `postlab_answers`, linking them via the `question_mapping`.

**Database tables created:**

| Table               | Contents                                                 |
| ------------------- | -------------------------------------------------------- |
| `students`          | Student ID, name, section, section_id                    |
| `postlab_questions` | Question ID, text, question number                       |
| `postlab_answers`   | Student ID, question ID, answer text, attempt number     |
| `submissions`       | (For lab PDFs) student ID, file path, OCR'd HTML content |
| `lab_grades`        | Lab report grades                                        |
| `postlab_grades`    | Per-question scores + comments (dynamically generated)   |

#### Step 2: `grade_course.py` — LLM Grading Engine

```bash
python grade_course.py --input "courses/NewtonLaws"

# Options:
#   --sections 12345 67890    Grade specific sections only
#   --only-postlabs           Skip lab PDF grading
#   --only-labs               Skip post-lab quiz grading
#   --override-scores         Re-grade already graded answers
#   --dry-run                 Don't write to DB
```

**What it does for post-lab quiz grading:**

1. Loads rubric `.txt` files from the paths in `main.yaml`.
2. Fetches ungraded answers from `postlab_answers`.
3. For each answer, sends an LLM request:
   ```
   System: <rubric text from rubric-q1-objective.txt>
   User: Question: <question text>
         Answer: <student's answer>
   ```
4. Parses the LLM response to extract a `score` (float) and `comment` (string).
5. Writes the result into `postlab_grades` table:
   ```sql
   UPDATE postlab_grades SET q1_score = 2.5, q1_comment = 'Good but missing...' WHERE student_id = 42;
   ```

**What it does for lab PDF grading (optional):**

1. Converts each PDF submission to images using `pdf2image`.
2. Sends each image to the OCR endpoint (Vision LLM) to extract text as HTML.
3. Sends the OCR'd HTML + lab manual question reference to the grader LLM.
4. Stores scores in the `lab_grades` table.

**Parallel processing:**

When `parallel.enabled: true` in `main.yaml`, the grading uses a `ThreadPoolExecutor` with the configured number of workers to grade multiple answers concurrently.

#### Step 3: `post_course_grades.py` — Post Grades to Canvas

```bash
python post_course_grades.py --input "courses/NewtonLaws"

# Options:
#   --sections 12345 67890    Post only specific sections
#   --student-id 42           Post a single student
#   --overwrite               Overwrite existing Canvas grades
#   --dry-run                 Preview without posting
```

**What it does:**

1. Reads Canvas config from `main.yaml` (course_id, assignment_id) and `.env` (API token).
2. Queries `postlab_grades` join `students` to get all graded students.
3. For each student, builds a feedback comment:

   ```
   Post-Lab Quiz Grading Feedback
   Total Score: 8/10 points

   Q2: Mass transfer reasoning:
     Score: 2/3 points (-1 point)
     Feedback: Did not explain why 10g increments were used...
   ```

4. Calls the Canvas REST API:
   ```
   PUT /api/v1/courses/{course_id}/assignments/{assignment_id}/submissions/{student_id}
   Body: submission[posted_grade]=8 & comment[text_comment]=<feedback>
   ```
5. Before posting, checks if the student already has a grade on Canvas (skips unless `--overwrite` is used).

---

## 4. Service 2: `graviton/` — Next.js Worksheet Web App

### 4.1 Purpose

A **full-stack web application** where students:

- Sign in (Canvas OAuth or credentials)
- Complete interactive lab worksheets (tables, text areas, number inputs, math expressions)
- Submit their work (saved to database + uploaded to Canvas as PDF)
- View their grades and per-section feedback on a dashboard

TAs and professors can review submissions and re-grade. Automated LLM grading is triggered via Node.js scripts after the submission deadline.

### 4.2 Directory Structure

```
graviton/
├── src/
│   ├── app/                       # Next.js App Router
│   │   ├── page.tsx               # Login page
│   │   ├── layout.tsx             # Global layout (auth, theme, navbar)
│   │   ├── student/
│   │   │   ├── page.tsx           # Student dashboard (lab cards, status)
│   │   │   └── lab/[id]/page.tsx  # Interactive worksheet form
│   │   ├── ta/page.tsx            # TA dashboard
│   │   ├── professor/page.tsx     # Professor dashboard
│   │   ├── grade/[labId]/[studentId]/page.tsx  # Manual grade/review
│   │   └── api/
│   │       ├── auth/[...nextauth]/route.ts     # NextAuth handler
│   │       ├── grade/submission/[labId]/[studentId]/route.ts  # Submit & fetch
│   │       └── data/
│   │           ├── analytics/route.ts           # Analytics API
│   │           └── attendance/route.ts          # Attendance API
│   ├── lib/
│   │   ├── authOptions.ts         # next-auth Credentials provider config
│   │   ├── AuthContext.tsx         # Client-side auth context
│   │   ├── db.ts                  # Turso/libSQL client
│   │   ├── types.ts               # TypeScript domain types
│   │   ├── store.ts               # localStorage mock data layer + lab definitions
│   │   ├── submissionService.ts   # Submit flow (local backup → POST to API)
│   │   ├── canvasApi.ts           # Canvas REST integration
│   │   ├── dataApi.ts             # DB analytics helpers
│   │   └── pdfService.ts          # Client-side PDF export/import
│   ├── components/
│   │   ├── Navbar.tsx             # Top navigation
│   │   ├── MathToolbar.tsx        # Math symbol insertion
│   │   └── ...
│   └── hooks/
│       └── useAcademicIntegrity.ts  # Disable paste, devtools, right-click
├── scripts/
│   ├── grade-lab-01-submissions.js              # LLM grading pipeline
│   ├── post-canvas-grades.js   # Push grades to Canvas
│   ├── import-lab-01-submissions.js      # Import JSON submissions
│   ├── seed-users.js              # Seed test users
│   ├── seed-labs.js               # Seed lab records
│   ├── sync-canvas-users.js       # Pull Canvas enrollments into DB
│   ├── init-db.js                 # Local SQLite init
│   ├── deploy-db.js               # Turso deployment bootstrap
│   └── python/                    # PDF download + conversion utilities
│       ├── download_canvas_submissions.py
│       └── extract_submission_json_batch.py
├── rubrics -> ../rubrics          # Symlink to shared rubrics
├── worksheets/                    # Source worksheet PDFs/docs
├── schema.sql                     # Database schema
├── package.json
└── .env.example
```

### 4.3 Inputs and Outputs

|                              | Details                                                                                   |
| ---------------------------- | ----------------------------------------------------------------------------------------- |
| **Primary input (students)** | Browser form submissions — JSON blob of keyed answer fields                               |
| **Primary input (grading)**  | YAML rubric from `rubrics/` directory, submission JSON from database                      |
| **Configuration**            | `.env.local` (DB URL, LLM keys, Canvas creds), `rubrics/<Lab>/main.yaml`                  |
| **Outputs**                  | Turso database (submissions, per-section scores, grading audit log), Canvas grade entries |

### 4.4 Database Schema (`schema.sql`)

| Table                 | Purpose                                    | Key Columns                                                                                                             |
| --------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `users`               | All users (students, TAs, professors)      | `id`, `username`, `role`, `section`, `canvas_user_id`, `password_hash`                                                  |
| `labs`                | Lab definitions (structure stored as JSON) | `id`, `title`, `structure` (JSON with sections → fields)                                                                |
| `submissions`         | Student submissions                        | `student_id`, `lab_id`, `answers` (JSON), `status` (draft/submitted/graded), `total_score`, `feedback`, `attempt_count` |
| `submission_sections` | Per-rubric-section grading results         | `submission_id`, `section_id`, `score`, `total_score`, `comment_text`                                                   |
| `grading_runs`        | Audit log for automated grading            | `submission_id`, `llm_model`, `status` (success/partial/failed), `total_score`, `max_score`, `error_text`               |
| `student_analytics`   | Attempt tracking, time spent               | `student_id`, `lab_id`, `attempts`, `time_spent`                                                                        |
| `attendance`          | Attendance records                         | `student_id`, `date`, `present`                                                                                         |

### 4.5 Student Submission Flow

1. **Student navigates to** `/student/lab/lab-01` in the browser.
2. **Worksheet renders** dynamically from the lab definition in `store.ts` / `labs` table — sections contain typed fields (text, number, table, textarea).
3. **Academic integrity hook** activates: paste is blocked, right-click disabled, devtools shortcuts intercepted (`useAcademicIntegrity.ts`).
4. **Autosave** persists answers to `localStorage` as the student types.
5. **On Submit**, the frontend calls `submissionService.ts`:
   - First saves a local backup (`Store.saveSubmission`)
   - Then POSTs to `/api/grade/submission/[labId]/[studentId]`
6. **The API route** (`route.ts`):
   - Validates the session with `next-auth`
   - Enforces role guard (students can only write their own)
   - Checks `attempt_count` against `MAX_ATTEMPTS_PER_LAB`
   - Upserts into `submissions` table (status = `submitted`)
   - Calls `uploadSubmissionFile()` to send a PDF to Canvas
   - Records the attempt in `student_analytics`

### 4.6 LLM Grading (`scripts/grade-lab-01-submissions.js`)

Run by an operator after the submission deadline.

```bash
# Grade one submission (for testing)
node scripts/grade-lab-01-submissions.js --first

# Grade ALL lab-01 submissions
node scripts/grade-lab-01-submissions.js --all-lab1

# Grade a specific submission
node scripts/grade-lab-01-submissions.js --submission-id <uuid>
```

**How it works, step by step:**

1. **Load rubric** — Reads `rubrics/MeasurementsOfATable/main.yaml` (via `RUBRICS_PATH` env var or default `./rubrics`). Parses each section into `{ sectionId, title, points, keys[], description }`.

2. **Fetch submissions** — Queries the `submissions` table for `lab_id = 'lab-01'` rows.

3. **For each submission, for each rubric section:**
   - Extracts the student's answer values for the section's `keys` from `submissions.answers` (JSON).
   - Builds a prompt:

     ```
     You are grading student answers for a physics post-lab section.

     Section: Wooden Stick Measurements
     Total Points: 3

     Grading Rubric:
     - 1 pt for completion
     - 1 pt for reasonableness
     - 1 pt for units/format consistency

     Student Response (keyed fields):
     - data_wooden_0_0: 72.5
     - data_wooden_1_0: 48.2
     ...

     Output Format:
     Return a JSON object: { "score": <0-3>, "comment": "<explanation or ''>" }
     ```

   - Sends to the LLM endpoint (`LLM_BASE_URL` / `LLM_MODEL`).
   - Parses the JSON response. If parsing fails, sends a **repair prompt** asking the LLM to fix its output.
   - Clamps the score to `[0, section.points]`. Clears the comment if full marks.

4. **Write results to database:**
   - Deletes any prior `submission_sections` rows for this submission (idempotent).
   - Inserts one `submission_sections` row per rubric section.
   - Updates `submissions.total_score`, `.feedback` (concatenated deduction comments), `.status = 'graded'`.
   - Inserts an audit row into `grading_runs`.

### 4.7 Canvas Grade Posting (`scripts/post-canvas-grades.js`)

```bash
# Post all graded submissions
node scripts/post-canvas-grades.js

# Post a specific lab
node scripts/post-canvas-grades.js --lab-id lab-01

# Curve all scores so highest = max
node scripts/post-canvas-grades.js --curve-to-max

# Preview without posting
node scripts/post-canvas-grades.js --dry-run
```

**How it works:**

1. **Resolves the Canvas assignment ID** from one of (in priority order):
   - `CANVAS_ASSIGNMENT_MAP` env var (JSON: `{ "lab-01": YOUR_ASSIGNMENT_ID }`)
   - `CANVAS_ASSIGNMENT_ID_LAB_01` env var
   - `rubrics/MeasurementsOfATable/main.yaml → assignment_id` field

2. **Queries eligible submissions**: `status = 'graded'` and `total_score > 0`.

3. **For each submission:**
   - Looks up `users.canvas_user_id` (joined from `submissions.student_id`).
   - Fetches per-section results from `submission_sections` → builds a formatted comment.
   - PUTs to Canvas API:
     ```
     PUT /api/v1/courses/{courseId}/assignments/{assignmentId}/submissions/{canvasUserId}
     submission[posted_grade] = 22
     comment[text_comment] = "Theory and Concepts: ... \n Error Propagation: minor rounding..."
     ```

4. **Curving** (optional): `--curve-to-max` computes `diff = max_possible - highest_actual_score` and adds `diff` to every student's score uniformly.

### 4.8 Role-Based Access

| Role          | Dashboard    | Can grade           | Can resubmit             | Scope                  |
| ------------- | ------------ | ------------------- | ------------------------ | ---------------------- |
| **Student**   | `/student`   | No                  | Yes (up to max attempts) | Own submissions only   |
| **TA**        | `/ta`        | Yes (manual)        | N/A                      | Assigned students      |
| **Professor** | `/professor` | Yes (manual + auto) | N/A                      | All students, all labs |

Route protection is enforced in `middleware.ts`. Session roles are injected via `next-auth` JWT callbacks in `authOptions.ts`.

---

## 5. Service 3: `rubrics/` — Shared YAML Rubric Definitions

### 5.1 Purpose

A directory of YAML files that define the **grading contract** for each lab. These are the single source of truth for what gets graded, how many points each section is worth, and what criteria the LLM uses.

### 5.2 Structure

```
rubrics/
├── README.md
├── MeasurementsOfATable/
│   └── main.yaml
├── NewtonLaws/
│   └── main.yaml
├── ConservationMomentum/
│   └── main.yaml
├── Pendulum/
│   └── main.yaml
├── Projectile/
│   └── main.yaml
├── Sound/
│   └── main.yaml
├── Spring/
│   └── main.yaml
├── Waves/
│   └── main.yaml
└── ArchimedesPrinciple/
    └── main.yaml
```

### 5.3 YAML Schema

```yaml
course: "Measurement Of Table" # Human-readable name
course_id: YOUR_COURSE_ID # Canvas course ID
assignment_id: YOUR_ASSIGNMENT_ID # Canvas assignment ID

grading:
  total_points: 24 # Maximum score
  rubric:
    <section_id>: # Unique section key (e.g., "theory_concepts")
      title: "Theory and Concepts" # Display name
      points: 2 # Max points for this section
      keys: # Answer field names from submissions.answers
        - obj_concepts
      description: | # LLM grading criteria (becomes the prompt)
        - 1 pt for mentioning the lab goal
        - 1 pt for mentioning a statistical idea
        - Give partial credit when conceptually correct
```

### 5.4 Key Design Decisions

- **`keys`** directly map to the form field IDs in the Graviton worksheet. When `grade-lab-01-submissions.js` grades a section, it pulls exactly these fields from the student's JSON answers.
- **`description`** is written in natural language and is sent verbatim to the LLM as the rubric criteria. Write it as if you're instructing a human grader.
- **`points`** establishes the clamping range — the LLM's returned score is forced to `[0, points]`.
- **`assignment_id`** is used by `post-canvas-grades.js` as a fallback for routing grades to the correct Canvas assignment.

---

## 6. Setup Guide

### 6.1 `grader/` Setup (Python Pipeline)

#### Prerequisites

- Python 3.9+
- Poppler utils (for PDF → image conversion)

  ```bash
  # macOS
  brew install poppler

  # Ubuntu/Debian
  sudo apt-get install poppler-utils
  ```

#### Installation

```bash
cd grader/
pip install -r requirements.txt
```

**Dependencies installed:** `requests`, `Pillow`, `pdf2image`, `python-dotenv`, `PyYAML`

#### Environment Configuration

Create `grader/.env`:

```ini
# LLM Grading Service
GRADER_ENDPOINT=https://api.openai.com/v1
GRADER_API_KEY=sk-...
GRADER_MODEL=gpt-4o

# OCR Service (for lab PDF submissions)
OCR_ENDPOINT=http://localhost:1212/v1
OCR_API_KEY=
OCR_MODEL=qwen-vl-2b

# Canvas LMS
CANVAS_API_TOKEN=your_canvas_token
CANVAS_BASE_URL=https://your-institution.instructure.com
```

These can also be set in `main.yaml` under the `environment:` section or in a per-course `.env` file.

#### Running

```bash
# Step 1: Initialize database + import CSV
python setup_course.py --input "courses/NewtonLaws"

# Step 2: Grade answers
python grade_course.py --input "courses/NewtonLaws"

# Step 3: Post to Canvas
python post_course_grades.py --input "courses/NewtonLaws"

# Or run everything:
python run_course_pipeline.py --input "courses/NewtonLaws"
```

#### Setting Up a New Lab

1. Create a folder: `mkdir -p courses/MyNewLab`
2. Copy the CSV export from Canvas into it.
3. Write rubric `.txt` files (one per question).
4. Create `main.yaml` following the annotated template in section 3.4 above.
5. Run `setup_course.py`, `grade_course.py`, `post_course_grades.py`.

---

### 6.2 `graviton/` Setup (Web Application)

#### Prerequisites

- Node.js 20+
- npm
- A Turso account (or local SQLite for development)
- Canvas LMS account with Developer Key (for OAuth) and API token

#### Installation

```bash
cd graviton/
npm install
```

#### Environment Configuration

Create `graviton/.env.local`:

```ini
# ── Database ──
TURSO_DATABASE_URL=libsql://your-db.turso.io
TURSO_AUTH_TOKEN=your_turso_token

# ── Authentication ──
NEXTAUTH_SECRET=<openssl rand -base64 32>
NEXTAUTH_URL=http://localhost:3000

# ── Canvas LMS ──
CANVAS_BASE_URL=https://your-institution.instructure.com
CANVAS_API_TOKEN=your_canvas_token
CANVAS_COURSE_ID=YOUR_COURSE_ID
CANVAS_OAUTH_CLIENT_ID=your_client_id
CANVAS_OAUTH_CLIENT_SECRET=your_client_secret

# ── LLM Grading ──
LLM_BASE_URL=https://api.openai.com/v1
LLM_API_KEY=sk-...
LLM_MODEL=gpt-4o
LLM_TEMPERATURE=0

# ── Canvas Assignment Mapping (for grade posting) ──
CANVAS_ASSIGNMENT_MAP={"lab-01": YOUR_ASSIGNMENT_ID}
CANVAS_LAB_MAX_SCORE_MAP={"lab-01": 24}

# ── Optional ──
RUBRICS_PATH=./rubrics
MAX_ATTEMPTS_PER_LAB=3
```

#### Database Initialization

**For local development (SQLite):**

```bash
node scripts/init-db.js
```

**For Turso (production):**

```bash
node scripts/deploy-db.js
```

**Seed test users and lab definitions:**

```bash
node scripts/seed-users.js
node scripts/seed-labs.js
```

**Sync real users from Canvas:**

```bash
node scripts/sync-canvas-users.js
```

**Generate user passwords:**

```bash
node scripts/generate-passwords.js
# Outputs passwords.csv with username, password pairs
```

#### Running

```bash
# Development server
npm run dev
# → http://localhost:3000

# Production build
npm run build && npm start
```

#### Grading Workflow (post-submission-deadline)

```bash
# Grade all lab-01 worksheets
npm run grade:lab1:all
# or: node scripts/grade-lab-01-submissions.js --all-lab1

# Post grades to Canvas
npm run canvas:post-grades
# or: node scripts/post-canvas-grades.js --lab-id lab-01

# Preview without posting
node scripts/post-canvas-grades.js --dry-run
```

#### Setting Up a New Lab Worksheet

1. Define the lab in `src/lib/store.ts` (or insert into the `labs` table directly):
   ```typescript
   {
     id: 'lab-02',
     title: 'Linear Motion',
     structure: JSON.stringify({
       sections: [
         {
           id: 'sec-exp1',
           title: 'Experiment 1',
           fields: [
             { id: 'exp1_velocity', label: 'Mean velocity (m/s)', type: 'number' },
             { id: 'exp1_table', label: 'Data Table', type: 'table', tableConfig: { ... } },
           ]
         }
       ]
     })
   }
   ```
2. Create a rubric YAML in `rubrics/LinearMotion/main.yaml` (field `keys` must match the `id` values from the lab definition).
3. Seed the lab: `node scripts/seed-labs.js`
4. After submissions close: `node scripts/grade-lab-01-submissions.js --all-lab1`

---

### 6.3 `rubrics/` Setup

No installation needed — this is just a directory of YAML files.

To make it available to `graviton/`:

- The symlink `graviton/rubrics → ../rubrics` is already set up
- Alternatively, set `RUBRICS_PATH=/absolute/path/to/rubrics` in `.env.local`

To make it available to `grader/`:

- The Python grader uses its own rubric `.txt` files specified in `main.yaml` (not the same YAML format), so no linkage is needed

---

### 6.4 Splitting Into Separate Git Repos

Each service is self-contained. To split:

```bash
# 1. Python grader
cp -r grader/ ~/repos/physics-grader/
cd ~/repos/physics-grader && git init

# 2. Graviton web app
cp -r graviton/ ~/repos/graviton/
cd ~/repos/graviton && git init
# Replace symlink with submodule:
rm rubrics
git submodule add https://github.com/you/physics-rubrics.git rubrics

# 3. Shared rubrics
cp -r rubrics/ ~/repos/physics-rubrics/
cd ~/repos/physics-rubrics && git init
```

The only thing that changes is the rubric path — set `RUBRICS_PATH` in the `.env` file if it's not at `./rubrics`.
