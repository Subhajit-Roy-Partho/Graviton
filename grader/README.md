# Physics Grader (Python CLI)

Automated grading pipeline for physics lab submissions and post-lab quizzes, using LLMs for rubric-based evaluation and the Canvas API for grade posting.

## What's in here

| File              | Purpose                                                      |
| ----------------- | ------------------------------------------------------------ |
| `setup_course.py`       | Initialize SQLite DB, import student data + post-lab CSV     |
| `grade_course.py`       | Grade lab submissions (OCR) and post-lab quizzes (LLM)       |
| `post_course_grades.py`        | Post scores + feedback to Canvas                             |
| `run_course_pipeline.py` | Run the full pipeline end-to-end                             |
| `courses/`         | Per-lab config YAMLs and rubric prompts                      |
| `Course2/`        | Advanced PDF-based lab report grading (section segmentation) |
| `database/`       | SQLite schema (`schema.sql`, `init.sql`)                     |
| `original/`       | Legacy scripts (kept for reference)                          |

## Quick Start

```bash
# Install dependencies
pip install -r requirements.txt

# 1. Setup — create DB + import CSV
python setup_course.py --input "courses/NewtonLaws"

# 2. Grade — run LLM grading
python grade_course.py --input "courses/NewtonLaws"

# 3. Post — push grades to Canvas
python post_course_grades.py --input "courses/NewtonLaws"
```

## Configuration

Copy `.env.example` to `.env` and fill in:

```ini
CANVAS_API_TOKEN=...
CANVAS_BASE_URL=https://your-institution.instructure.com
GRADER_ENDPOINT=https://api.openai.com/v1
GRADER_API_KEY=...
GRADER_MODEL=gpt-4o
```

## Course Structure

Each lab lives in a subdirectory under `courses/`:

```
courses/
  NewtonLaws/
    main.yaml              # Lab config (assignment ID, question mapping, etc.)
    rubric-q1-*.txt        # Per-question rubrics
    generic-grading-prompt.txt  # Common grading prompt
```

See `courses/` subdirectories for examples.
