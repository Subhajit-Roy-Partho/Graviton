# Graviton — Worksheet Grading Explained

This document describes how the **new worksheet grading pipeline** works end-to-end, from the moment a student clicks **Submit** to when a grade appears on Canvas.

---

## High-Level Flow

```
Student (browser)
    │  fills worksheet fields, clicks Submit
    ▼
POST /api/grade/submission/[labId]/[studentId]          (Next.js API route)
    │  validates auth, enforces attempt limits
    │  saves answers JSON to submissions table
    │  attempts Canvas file upload
    ▼
Turso / libSQL database
    │  submissions.status = 'submitted'
    │  submissions.answers = { field_key: value, … }
    ▼
node scripts/grade-lab-01-submissions.js                               (offline/operator step)
    │  loads rubric from rubrics/<Lab>/main.yaml
    │  for each rubric section → calls LLM
    │  writes per-section scores → submission_sections
    │  updates submissions.total_score, .status = 'graded'
    │  creates grading_runs audit record
    ▼
node scripts/post-canvas-grades.js                    (offline/operator step)
    │  reads graded rows from DB
    │  posts score + formatted feedback to Canvas
    ▼
Canvas LMS (student sees grade + comment)
```

---

## 1. Student Submission (`POST /api/grade/submission/[labId]/[studentId]`)

**File:** `graviton/src/app/api/grade/submission/[labId]/[studentId]/route.ts`

When a student submits a worksheet:

1. The session is validated with `next-auth`.  
2. Students can only write to their own `studentId` (role guard).
3. The attempt count is checked against `MAX_ATTEMPTS_PER_LAB` (env var; `0` = unlimited).
4. The answers JSON blob is upserted into the `submissions` table alongside Canvas file metadata.
5. `recordSubmissionAttempt` in `dataApi.ts` logs the attempt to `student_analytics`.

The `submissions` table key columns are:

| Column | Purpose |
|---|---|
| `answers` | Full JSON of every keyed field in the worksheet |
| `status` | `draft` → `submitted` → `graded` |
| `total_score` | Populated after LLM grading |
| `feedback` | Concatenated comments from all deducted sections |
| `attempt_count` | Incremented each submission |
| `canvas_file_id` | Canvas file reference for the upload |

---

## 2. Rubric Definition (`rubrics/<Lab>/main.yaml`)

Every lab assignment has its grading contract in a YAML file, e.g.:

**File:** `rubrics/MeasurementsOfATable/main.yaml`

```yaml
grading:
  total_points: 24
  rubric:
    theory_concepts:
      title: "Theory and Concepts"
      points: 2
      keys:            # ← matches the exact field names in submissions.answers
        - obj_concepts
      description: |   # ← the natural-language rubric sent to the LLM
        - 1 pt for mentioning the lab goal around measurements/uncertainty…
        - 1 pt for at least one statistical idea (mean, std dev, …)

    wooden_measurements:
      title: "Wooden Stick Measurements"
      points: 3
      keys:
        - data_wooden_0_0
        - data_wooden_1_0
        …
      description: |
        - 1 pt for completion
        - 1 pt for reasonableness
        - 1 pt for units/format consistency
    …
```

Each section has:
- **`keys`** — the exact answer field names extracted from `submissions.answers`
- **`description`** — the grading criteria, written for student-friendly partial credit
- **`points`** — the max score for that section

---

## 3. LLM Grading Script (`grade-lab-01-submissions.js`)

**File:** `graviton/scripts/grade-lab-01-submissions.js`

This Node.js script is run by an operator after submissions close.

### Usage

```bash
# Grade the first ungraded lab-01 submission (useful for testing)
node scripts/grade-lab-01-submissions.js --first

# Grade ALL lab-01 submissions
node scripts/grade-lab-01-submissions.js --all-lab1

# Grade a specific submission by ID
node scripts/grade-lab-01-submissions.js --submission-id <uuid>
```

### What it does, step by step

**Step 1 — Load Rubric**  
Reads `rubrics/MeasurementsOfATable/main.yaml` and builds an array of section objects `{ sectionId, title, points, keys, description }`.

**Step 2 — Fetch Submission(s)**  
Queries `submissions` for `lab_id = 'lab-01'` according to the selected mode.

**Step 3 — Grade each rubric section**  
For every section the script:

1. Pulls the matching answer values from the submission's JSON using the section's `keys`.
2. Builds a prompt like:
   ```
   You are grading student answers for a physics post-lab section.

   Section: Wooden Stick Measurements
   Total Points: 3

   Grading Rubric:
   - 1 pt for completion: most required entries present…
   …

   Student Response (keyed fields):
   - data_wooden_0_0: 72.3
   - data_wooden_1_0: 48.1
   …

   Output Format:
   Return a JSON object: { "score": <0–3>, "comment": "<explanation or ''>" }
   ```
3. Sends the prompt to the configured LLM endpoint (`LLM_BASE_URL`, `LLM_MODEL`).
4. Parses the JSON response.  If parsing fails, retries with a repair prompt.
5. Clamps the score to `[0, points]` and clears the comment when full marks are earned.

**Step 4 — Write results to DB**  
After all sections are graded:

- Deletes any prior `submission_sections` rows for this submission (idempotent re-grade).
- Inserts one row per section into `submission_sections`.
- Updates `submissions.total_score`, `submissions.feedback` (deduction comments only), and `submissions.status = 'graded'`.
- Inserts an audit row into `grading_runs`.

### Database tables written

#### `submission_sections`

| Column | What it holds |
|---|---|
| `submission_id` | FK to `submissions` |
| `section_id` | Rubric key, e.g. `wooden_measurements` |
| `score` | Points earned for this section |
| `total_score` | Max points for this section |
| `comment_text` | LLM feedback (empty string if full marks) |

#### `grading_runs` (audit log)

| Column | What it holds |
|---|---|
| `status` | `success` / `partial` / `failed` |
| `total_score` | Total across all sections |
| `max_score` | Rubric maximum |
| `llm_model` | Model name used |
| `rubric_version` | Relative path to the YAML used |
| `error_text` | Per-section error messages if any |

---

## 4. Posting Grades to Canvas (`post-canvas-grades.js`)

**File:** `graviton/scripts/post-canvas-grades.js`

Reads all `status='graded'` rows where `total_score > 0`, then for each student:

1. Resolves the Canvas **assignment ID** from:
   - `CANVAS_ASSIGNMENT_MAP` env JSON `{ "lab-01": YOUR_ASSIGNMENT_ID }`, or
   - `rubrics/MeasurementsOfATable/main.yaml → assignment_id`
2. Looks up the student's `canvas_user_id` (joined from `users`).
3. Builds a formatted feedback comment aggregating all section comments.
4. PUTs to Canvas:
   ```
   PUT /api/v1/courses/:courseId/assignments/:assignmentId/submissions/:canvasUserId
   { submission[posted_grade]: 22, comment[text_comment]: "…" }
   ```

### Score curving options

```bash
# Scale all scores so the highest submitted score becomes full marks
node scripts/post-canvas-grades.js --curve-to-max

# Shift every score up by a fixed amount
node scripts/post-canvas-grades.js --curve-add 2

# Preview without writing to Canvas
node scripts/post-canvas-grades.js --dry-run
```

---

## 5. Academic Integrity

The worksheet frontend (`graviton/src/hooks/useAcademicIntegrity.ts`) enforces:
- **Paste disabled** — `paste` events are blocked on all answer fields.
- **Context menu disabled** — right-click is suppressed.
- **DevTools shortcuts blocked** — common keyboard shortcuts for the inspector are intercepted.

---

## 6. Environment Variables Summary

| Variable | Used by | Purpose |
|---|---|---|
| `TURSO_DATABASE_URL` | grader, poster, API | Turso/libSQL connection string |
| `TURSO_AUTH_TOKEN` | grader, poster, API | DB auth token |
| `LLM_BASE_URL` | `grade-lab-01-submissions.js` | OpenAI-compatible LLM endpoint |
| `LLM_API_KEY` | `grade-lab-01-submissions.js` | LLM API key |
| `LLM_MODEL` | `grade-lab-01-submissions.js` | Model name (e.g. `gpt-4o`) |
| `LLM_TEMPERATURE` | `grade-lab-01-submissions.js` | Temperature (default `0` for determinism) |
| `CANVAS_BASE_URL` | poster, API | Canvas instance URL |
| `CANVAS_API_TOKEN` | poster, API | Canvas API token |
| `CANVAS_COURSE_ID` | poster, API | Target course |
| `CANVAS_ASSIGNMENT_MAP` | poster | JSON map of lab ID → Canvas assignment ID |
| `MAX_ATTEMPTS_PER_LAB` | submission API | Max re-submissions allowed (`0` = unlimited) |

---

## 7. Key File Locations

| What | Where |
|---|---|
| Rubric YAML (Measurement of Table) | `rubrics/MeasurementsOfATable/main.yaml` |
| All rubric assignments | `rubrics/<LabName>/main.yaml` |
| LLM grading script | `graviton/scripts/grade-lab-01-submissions.js` |
| Canvas grade-posting script | `graviton/scripts/post-canvas-grades.js` |
| Submission API route | `graviton/src/app/api/grade/submission/[labId]/[studentId]/route.ts` |
| Database schema | `graviton/schema.sql` |
| Academic integrity hook | `graviton/src/hooks/useAcademicIntegrity.ts` |
| Developer reference | `graviton/DEVELOPER_NOTES.md` |
