#!/usr/bin/env python3
"""
run_course_pipeline.py

Run the course-based grader pipeline using the canonical entrypoints.

The pipeline is:
1. `setup_course.py`
2. `grade_course.py`
3. `post_course_grades.py` (unless skipped)
"""

from __future__ import annotations

import argparse
import logging
import subprocess
import sys
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent

SCRIPTS = {
    "setup": PROJECT_ROOT / "setup_course.py",
    "grade": PROJECT_ROOT / "grade_course.py",
    "post": PROJECT_ROOT / "post_course_grades.py",
}


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)


def run_script(name: str, args: list[str]) -> None:
    path = SCRIPTS[name]
    cmd = [sys.executable, str(path), *args]
    logging.info("Running %s: %s", name, " ".join(cmd))
    subprocess.run(cmd, check=True, cwd=PROJECT_ROOT)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run setup, grading, and optional Canvas posting for one course.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python run_course_pipeline.py --input "courses/NewtonLaws"
  python run_course_pipeline.py --input "courses/NewtonLaws" --process-submissions --process-lab-manual
  python run_course_pipeline.py --input "courses/NewtonLaws" --sections 347970 347971 --dry-run
""",
    )
    parser.add_argument(
        "--input",
        required=True,
        help="Path to the course folder containing main.yaml",
    )
    parser.add_argument(
        "--sections",
        nargs="+",
        help="Restrict grading/posting to specific section IDs",
    )
    parser.add_argument(
        "--only-labs",
        action="store_true",
        help="Grade only lab submissions and skip the post-lab posting step",
    )
    parser.add_argument(
        "--only-postlabs",
        action="store_true",
        help="Grade only post-lab quiz answers",
    )
    parser.add_argument(
        "--override-scores",
        action="store_true",
        help="Re-grade previously graded rows",
    )
    parser.add_argument(
        "--process-lab-manual",
        action="store_true",
        help="Run OCR for the lab manual before grading",
    )
    parser.add_argument(
        "--process-submissions",
        action="store_true",
        help="Run OCR for submission files before grading",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Pass dry-run mode through to grading/posting where supported",
    )
    parser.add_argument(
        "--skip-post",
        action="store_true",
        help="Skip the Canvas posting step entirely",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    common_args = ["--input", args.input]

    run_script("setup", common_args)

    grade_args = common_args.copy()
    if args.sections:
        grade_args.extend(["--sections", *args.sections])
    if args.only_labs:
        grade_args.append("--only-labs")
    if args.only_postlabs:
        grade_args.append("--only-postlabs")
    if args.override_scores:
        grade_args.append("--override-scores")
    if args.process_lab_manual:
        grade_args.append("--process-lab-manual")
    if args.process_submissions:
        grade_args.append("--process-submissions")
    if args.dry_run:
        grade_args.append("--dry-run")

    run_script("grade", grade_args)

    if args.skip_post or args.only_labs:
        logging.info("Skipping post_course_grades.py.")
        return

    post_args = common_args.copy()
    if args.sections:
        post_args.extend(["--sections", *args.sections])
    if args.dry_run:
        post_args.append("--dry-run")
    run_script("post", post_args)


if __name__ == "__main__":
    main()
