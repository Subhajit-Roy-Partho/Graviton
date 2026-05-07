# Physics Lab Rubrics

Shared grading rubric YAML files used by both the [Python grader](../grader/) and the [Graviton web app](../graviton/).

## Structure

Each lab has its own directory containing a `main.yaml`:

```
rubrics/
  MeasurementsOfATable/
    main.yaml
  NewtonLaws/
    main.yaml
  ConservationMomentum/
    main.yaml
  Pendulum/
    main.yaml
  Projectile/
    main.yaml
  Sound/
    main.yaml
  Spring/
    main.yaml
  Waves/
    main.yaml
  ArchimedesPrinciple/
    main.yaml
```

## YAML Format

Each `main.yaml` defines the course metadata and a section-by-section rubric:

```yaml
course: "Measurement Of Table"
course_id: YOUR_COURSE_ID
assignment_id: YOUR_ASSIGNMENT_ID

grading:
  total_points: 24
  rubric:
    theory_concepts:
      title: "Theory and Concepts"
      points: 2
      keys:                    # field names from the student worksheet
        - obj_concepts
      description: |           # grading criteria sent to the LLM
        - 1 pt for mentioning the lab goal…
        - 1 pt for a statistical idea…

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
        - 1 pt for units/format
```

### Key fields

| Field                                  | Purpose                                                    |
| -------------------------------------- | ---------------------------------------------------------- |
| `course`                               | Human-readable lab name                                    |
| `course_id`                            | Canvas course ID                                           |
| `assignment_id`                        | Canvas assignment ID (used by grade-posting scripts)       |
| `grading.total_points`                 | Maximum score for the entire lab                           |
| `grading.rubric.<section>.keys`        | Maps to answer field names in `submissions.answers` JSON   |
| `grading.rubric.<section>.description` | Natural-language grading criteria — becomes the LLM prompt |
| `grading.rubric.<section>.points`      | Max points for this section                                |

## Usage

**From Graviton (Node.js):**

```bash
# Scripts look for rubrics at RUBRICS_PATH or ./rubrics by default
RUBRICS_PATH=/path/to/rubrics node scripts/grade-lab-01-submissions.js --all-lab1
```

**From Python grader:**
Rubrics under `courses/` are referenced via the `--input` flag in `grade_course.py`.
