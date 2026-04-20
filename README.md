# PHY 113 — Physics Lab Grading System

Automated grading system for ASU PHY 113 physics labs. Uses LLMs for rubric-based evaluation and integrates with Canvas LMS.

## Repository Structure

This workspace contains **3 independent projects** (each can be its own repo):

```
├── grader/       ← Python CLI grading pipeline
├── graviton/     ← Next.js student worksheet web app
├── rubrics/      ← Shared YAML rubric definitions
└── legacy code removed from the working tree; git history is the archive
```

### [`grader/`](grader/)

**Python CLI** — Setup databases, grade lab submissions via OCR + LLM, post scores to Canvas.

```bash
cd grader
python setup_course.py --input "courses/NewtonLaws"
python grade_course.py --input "courses/NewtonLaws"
python post_course_grades.py  --input "courses/NewtonLaws"
```

### [`graviton/`](graviton/)

**Next.js web app** — Students complete interactive lab worksheets in the browser. Server-side LLM grading via Node.js scripts. Canvas integration for auth + grade posting.

```bash
cd graviton
npm install && npm run dev
```

### [`rubrics/`](rubrics/)

**Shared YAML configs** — Lab rubrics defining grading criteria, point values, and answer field mappings. Consumed by both `grader/` and `graviton/`.

Each lab has a `main.yaml` with sections like:

```yaml
grading:
  rubric:
    theory_concepts:
      title: "Theory and Concepts"
      points: 2
      keys: [obj_concepts]
      description: "1 pt for lab goal, 1 pt for statistical idea"
```

## Splitting Into Separate Repos

Each top-level directory is self-contained. To split:

1. Copy `grader/`, `graviton/`, or `rubrics/` to a new repo
2. In `graviton/`, either:
   - Set `RUBRICS_PATH=/path/to/rubrics` env var, or
   - Add `rubrics/` as a git submodule
3. Done — no other cross-references exist
