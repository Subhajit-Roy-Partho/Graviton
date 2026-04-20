# Experimental Report Grader

This directory contains a separate, experimental grading workflow for structured PDF lab reports. It is intentionally separate from the main `grader/` course pipeline.

## Canonical Entrypoints

- `setup_assignment.py`: initialize the assignment database, load rubric items, and prepare extracted submission sections/images
- `grade_assignment.py`: run LLM grading for extracted report sections
- `post_assignment_grades.py`: post assignment scores and comments to Canvas
- `generate_assignment_report.py`: render a grading summary report from the assignment database

## Layout

```text
experimental_report_grader/
  setup_assignment.py
  grade_assignment.py
  post_assignment_grades.py
  generate_assignment_report.py
  assignments/
    assignment1/
      main.yaml
      rubric.pdf
      ...
```

## Usage

```bash
python grader/experimental_report_grader/setup_assignment.py --input "grader/experimental_report_grader/assignments/assignment1"
python grader/experimental_report_grader/grade_assignment.py --input "grader/experimental_report_grader/assignments/assignment1"
python grader/experimental_report_grader/post_assignment_grades.py --input "grader/experimental_report_grader/assignments/assignment1" --dry-run
python grader/experimental_report_grader/generate_assignment_report.py --input "grader/experimental_report_grader/assignments/assignment1"
```

## Notes

- This workflow is experimental and not part of the main `setup_course.py` / `grade_course.py` / `post_course_grades.py` path.
- It expects assignment-specific assets under `assignments/<assignment_name>/`.
