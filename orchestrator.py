#!/usr/bin/env python3
"""
orchestrator.py

Main pipeline orchestrator for the physics lab grading system.

Runs the complete workflow in sequence:
1. Database initialization (if needed)
2. OCR processing of student submissions
3. CSV import of post‑lab data
4. Lab manual OCR processing
5. Grading of lab and post‑lab submissions

Provides logging, error handling, and a clean CLI entry point.
"""

import subprocess
import logging
import sys
from pathlib import Path
import sqlite3

# ----------------------------------------------------------------------
# Configuration
# ----------------------------------------------------------------------
PROJECT_ROOT = Path(__file__).resolve().parent
DB_PATH = PROJECT_ROOT / "physics_lab_grading.db"
SCHEMA_PATH = PROJECT_ROOT / "database" / "schema.sql"
INIT_SQL_PATH = PROJECT_ROOT / "database" / "init.sql"
LOG_FILE = PROJECT_ROOT / "pipeline.log"

# Scripts to invoke (relative to PROJECT_ROOT)
SCRIPTS = {
    "ocr_submissions": PROJECT_ROOT / "process_submissions.py",
    "import_postlab": PROJECT_ROOT / "import_postlab_csv.py",
    "ocr_lab_manual": PROJECT_ROOT / "process_lab_manual.py",
    "grade": PROJECT_ROOT / "grade_submissions.py",
}

# ----------------------------------------------------------------------
# Logging setup
# ----------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
    handlers=[
        logging.FileHandler(LOG_FILE, mode="a", encoding="utf-8"),
        logging.StreamHandler(sys.stdout),
    ],
)

def init_database() -> None:
    """
    Initialise the SQLite database if it does not exist.
    Executes the SQL statements from ``database/schema.sql``.
    The ``init.sql`` file simply ``.read schema.sql`` for convenience,
    but we run the schema directly to avoid invoking the sqlite3 CLI.
    """
    if DB_PATH.is_file():
        logging.info("Database already exists at %s", DB_PATH)
        return

    logging.info("Initialising database at %s", DB_PATH)
    try:
        conn = sqlite3.connect(DB_PATH)
        cur = conn.cursor()
        schema_sql = SCHEMA_PATH.read_text(encoding="utf-8")
        cur.executescript(schema_sql)
        conn.commit()
        conn.close()
        logging.info("Database initialisation completed.")
    except Exception as e:
        logging.error("Failed to initialise database: %s", e)
        raise

def run_script(name: str, path: Path) -> None:
    """
    Execute a Python script using ``subprocess.run``.
    ``check=True`` ensures a ``CalledProcessError`` is raised on failure.
    """
    logging.info("Starting step: %s (%s)", name, path.name)
    try:
        subprocess.run([sys.executable, str(path)], check=True, cwd=PROJECT_ROOT)
        logging.info("Completed step: %s", name)
    except subprocess.CalledProcessError as e:
        logging.error("Step '%s' failed with exit code %s", name, e.returncode)
        raise
    except Exception as e:
        logging.error("Unexpected error while running '%s': %s", name, e)
        raise

def main() -> None:
    try:
        # 1. Database initialisation
        init_database()
        logging.info("Database initialized.")

        # 2. OCR processing of student submissions (commented out - run separately)
        # run_script("ocr_submissions", SCRIPTS["ocr_submissions"])

        # 3. Import post‑lab CSV data
        run_script("import_postlab", SCRIPTS["import_postlab"])

        # 4. OCR processing of the lab manual (commented out - run separately)
        # run_script("ocr_lab_manual", SCRIPTS["ocr_lab_manual"])

        # 5. Grading (commented out - run separately)
        # Note: postlab_grades now uses one row per student (with q1_score, q2_score, q3_score)
        # instead of separate rows per question. Use UPSERT for updates.
        # run_script("grade", SCRIPTS["grade"])

        logging.info("Database population completed. Run individual scripts separately:")
        logging.info("  - python3 process_submissions.py          (OCR lab submissions)")
        logging.info("  - python3 process_lab_manual.py           (OCR lab manual)")
        logging.info("  - python3 grade_submissions.py            (Grade submissions)")

    except Exception as exc:
        logging.error("Pipeline failed: %s", exc)
        sys.exit(1)

if __name__ == "__main__":
    main()