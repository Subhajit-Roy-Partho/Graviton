#!/usr/bin/env python3
"""
import_postlab_csv.py

Parse the PostLab CSV report and populate the SQLite database
(`physics_lab_grading.db`) with:

* students (if they do not already exist)
* postlab_questions (unique per question ID)
* postlab_answers (one row per student‑question‑attempt)

The CSV format (excerpt of the header) is:

    name,id,section,section_id,submitted,attempt,
    27129425: What was the objective of the lab Newton's Laws?,3.0,
    27129426: In Experiment 2: Newton's second Law, why was a 10‑g mass transferred ...?,3.0,
    ...
    n correct,n incorrect,score

Each *question* occupies **two** columns:
1. the answer provided by the student (string, may contain commas)
2. the points awarded for that answer (numeric, ignored for import)

The script is safe to run multiple times – it uses `INSERT OR IGNORE`
for students and questions and checks for existing answer rows before
inserting.

Usage
-----
    python import_postlab_csv.py
"""

import csv
import sqlite3
import sys
from pathlib import Path
from datetime import datetime

# ----------------------------------------------------------------------
# Configuration
# ----------------------------------------------------------------------
PROJECT_ROOT = Path(__file__).resolve().parent
DB_PATH = PROJECT_ROOT / "physics_lab_grading.db"
CSV_PATH = PROJECT_ROOT / "PostLab _Newton's Laws_ Quiz Student Analysis Report.csv"

# ----------------------------------------------------------------------
# Helper functions
# ----------------------------------------------------------------------
def get_or_create_student(conn: sqlite3.Connection, name: str, student_id: int,
                          section: int, section_id: int) -> int:
    """
    Ensure a student row exists and return its primary key.
    The CSV already provides a numeric `id`; we store it as the primary key.
    """
    cur = conn.cursor()
    cur.execute(
        """
        INSERT OR IGNORE INTO students (id, name, section, section_id)
        VALUES (?, ?, ?, ?)
        """,
        (student_id, name, section, section_id),
    )
    conn.commit()
    # Retrieve the row id (should be the same as student_id)
    cur.execute("SELECT id FROM students WHERE id = ?", (student_id,))
    row = cur.fetchone()
    return row[0] if row else None


def get_or_create_question(conn: sqlite3.Connection, qid: int,
                           qtext: str) -> int:
    """
    Insert a question if it does not exist and return its primary key.
    """
    cur = conn.cursor()
    cur.execute(
        """
        INSERT OR IGNORE INTO postlab_questions (id, question_text)
        VALUES (?, ?)
        """,
        (qid, qtext),
    )
    conn.commit()
    cur.execute("SELECT id FROM postlab_questions WHERE id = ?", (qid,))
    row = cur.fetchone()
    return row[0] if row else None


def answer_exists(conn: sqlite3.Connection, student_id: int, question_id: int,
                  attempt: int) -> bool:
    cur = conn.cursor()
    cur.execute(
        """
        SELECT 1 FROM postlab_answers
        WHERE student_id = ? AND question_id = ? AND attempt = ?
        """,
        (student_id, question_id, attempt),
    )
    return cur.fetchone() is not None


def insert_answer(conn: sqlite3.Connection, student_id: int, question_id: int,
                  answer_text: str, attempt: int, submitted_at: str) -> None:
    """
    Insert a single answer row.
    """
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO postlab_answers
        (student_id, question_id, answer_text, attempt, submitted_at)
        VALUES (?, ?, ?, ?, ?)
        """,
        (student_id, question_id, answer_text, attempt, submitted_at),
    )
    conn.commit()


# ----------------------------------------------------------------------
# Main import logic
# ----------------------------------------------------------------------
def main() -> None:
    if not CSV_PATH.is_file():
        print(f"CSV file not found at {CSV_PATH}", file=sys.stderr)
        sys.exit(1)

    conn = sqlite3.connect(DB_PATH)

    with CSV_PATH.open(newline="", encoding="utf-8") as csvfile:
        reader = csv.reader(csvfile)
        header = next(reader)

        # Fixed columns before the first question
        fixed_cols = ["name", "id", "section", "section_id", "submitted", "attempt"]
        fixed_len = len(fixed_cols)

        # Determine question columns: they appear as pairs (answer, points)
        # We'll collect a list of (question_id, question_text, answer_col_index)
        question_infos = []  # (qid, qtext, answer_idx)
        idx = fixed_len
        while idx < len(header):
            q_header = header[idx]
            # The next column is the points column – we skip it
            points_idx = idx + 1
            # Extract question ID and text
            # Expected format: "27129425: What was the objective..."
            if ":" in q_header:
                qid_str, qtext = q_header.split(":", 1)
                try:
                    qid = int(qid_str.strip())
                except ValueError:
                    # If parsing fails, stop processing further columns
                    break
                question_infos.append((qid, qtext.strip(), idx))
            else:
                # No more question columns
                break
            idx += 2  # skip the points column as well

        # Insert all questions up‑front (idempotent)
        for qid, qtext, _ in question_infos:
            get_or_create_question(conn, qid, qtext)

        # Process each student row
        for row in reader:
            if len(row) < fixed_len:
                continue  # malformed line

            name = row[0].strip()
            try:
                student_id = int(row[1])
                section = int(row[2])
                section_id = int(row[3])
            except ValueError:
                continue  # skip rows with invalid numeric fields

            submitted_raw = row[4].strip()
            # Convert to ISO format if possible; otherwise store as‑is
            try:
                submitted_dt = datetime.fromisoformat(
                    submitted_raw.replace(" UTC", "")
                )
                submitted_at = submitted_dt.isoformat(sep=" ")
            except Exception:
                submitted_at = submitted_raw

            try:
                attempt = int(row[5])
            except ValueError:
                attempt = 1

            # Ensure student exists
            db_student_id = get_or_create_student(
                conn, name, student_id, section, section_id
            )

            # Iterate over each question answer
            for qid, _, answer_idx in question_infos:
                if answer_idx >= len(row):
                    continue
                answer_text = row[answer_idx].strip()
                # Skip empty answers
                if answer_text == "":
                    continue

                # Avoid duplicate answer rows for the same attempt
                if answer_exists(conn, db_student_id, qid, attempt):
                    continue

                insert_answer(
                    conn,
                    db_student_id,
                    qid,
                    answer_text,
                    attempt,
                    submitted_at,
                )

    conn.close()
    print("Import completed successfully.")


if __name__ == "__main__":
    main()