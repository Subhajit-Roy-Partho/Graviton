# Physics Grader (Python CLI)

Automated grading pipeline for physics lab submissions and post-lab quizzes, using LLMs for rubric-based evaluation and the Canvas API for grade posting.

## What's in here

| File              | Purpose                                                      |
| ----------------- | ------------------------------------------------------------ |
| `setup1.py`       | Initialize SQLite DB, import student data + post-lab CSV     |
| `grade2.py`       | Grade lab submissions (OCR) and post-lab quizzes (LLM)       |
| `post3.py`        | Post scores + feedback to Canvas                             |
| `orchestrator.py` | Run the full pipeline end-to-end                             |
| `Course/`         | Per-lab config YAMLs and rubric prompts                      |
| `Course2/`        | Advanced PDF-based lab report grading (section segmentation) |
| `database/`       | SQLite schema (`schema.sql`, `init.sql`)                     |
| `original/`       | Legacy scripts (kept for reference)                          |

## Quick Start

```bash
# Install dependencies
pip install -r requirements.txt

# 1. Setup — create DB + import CSV
python setup1.py --input "Course/NewtonLaws"

# 2. Grade — run LLM grading
python grade2.py --input "Course/NewtonLaws"

# 3. Post — push grades to Canvas
python post3.py --input "Course/NewtonLaws"
```

## Configuration

Copy `.env.example` to `.env` and fill in:

```ini
CANVAS_API_TOKEN=...
CANVAS_BASE_URL=https://canvas.asu.edu
GRADER_ENDPOINT=https://api.openai.com/v1
GRADER_API_KEY=...
GRADER_MODEL=gpt-4o
```

## Course Structure

Each lab lives in a subdirectory under `Course/`:

```
Course/
  NewtonLaws/
    main.yaml              # Lab config (assignment ID, question mapping, etc.)
    rubric-q1-*.txt        # Per-question rubrics
    generic-grading-prompt.txt  # Common grading prompt
```

See `Course/` subdirectories for examples.
