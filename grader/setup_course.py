#!/usr/bin/env python3
"""
setup_course.py

Course-agnostic setup script for the physics lab grading system.

This script:
1. Reads configuration from main.yaml in the specified course folder
2. Initializes the SQLite database
3. Imports post-lab CSV data

Usage:
    python setup_course.py --input "Courses/Newton's Laws"
"""

import argparse
import logging
import sys
import sqlite3
import csv
from pathlib import Path
from datetime import datetime
from typing import Optional

try:
    import yaml
except ImportError:
    print("ERROR: PyYAML is required. Install with: pip install pyyaml")
    sys.exit(1)


def load_config(course_folder: Path) -> dict:
    """Load and validate the main.yaml configuration file."""
    config_path = course_folder / "main.yaml"

    if not config_path.exists():
        raise FileNotFoundError(f"Configuration file not found: {config_path}")

    with open(config_path, 'r', encoding='utf-8') as f:
        config = yaml.safe_load(f)

    return config


def setup_logging(log_path: Path) -> None:
    """Configure logging to both file and console."""
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        handlers=[
            logging.FileHandler(log_path, mode="a", encoding="utf-8"),
            logging.StreamHandler(sys.stdout),
        ],
    )


def generate_postlab_grades_schema(config: dict) -> str:
    """
    Dynamically generate the CREATE TABLE statement for postlab_grades
    based on the questions defined in the configuration.
    """
    max_points = config['grading']['max_points']
    
    # Start building the CREATE TABLE statement
    schema_parts = [
        "CREATE TABLE IF NOT EXISTS postlab_grades (",
        "    id INTEGER PRIMARY KEY AUTOINCREMENT,",
        "    student_id INTEGER NOT NULL UNIQUE,  -- One row per student"
    ]
    
    total_max_score = 0
    
    # Add columns for each question
    for q_id, points in max_points.items():
        # Sanitize question ID (ensure it's safe for SQL column name)
        # Assuming q_id is like 'q1', 'q2', etc.
        q_col = q_id.lower()
        
        schema_parts.append(f"    -- Detailed grading for {q_id.upper()} ({points} points total)")
        schema_parts.append(f"    {q_col}_score REAL CHECK ({q_col}_score BETWEEN 0 AND {points}),")
        schema_parts.append(f"    {q_col}_comment TEXT,")
        
        total_max_score += points
    
    # Add total score column
    schema_parts.append(f"    -- Total score (sum of individual scores, out of {total_max_score} points)")
    schema_parts.append(f"    total_score REAL CHECK (total_score BETWEEN 0 AND {total_max_score}),")
    
    # Add timestamps and foreign key
    schema_parts.extend([
        "    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,",
        "    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,",
        "    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE",
        ");",
        "",
        "CREATE INDEX IF NOT EXISTS idx_postlab_grades_student_id ON postlab_grades(student_id);"
    ])
    
    return "\n".join(schema_parts)


def init_database(db_path: Path, schema_path: Path, config: dict) -> None:
    """Initialize the SQLite database if it doesn't exist."""
    if db_path.exists():
        logging.info(f"Database already exists at {db_path}")
        return

    logging.info(f"Initializing database at {db_path}")

    if not schema_path.exists():
        raise FileNotFoundError(f"Schema file not found: {schema_path}")

    try:
        conn = sqlite3.connect(db_path)
        cur = conn.cursor()
        
        # Read the base schema
        schema_sql = schema_path.read_text(encoding="utf-8")
        
        # Remove the static postlab_grades table definition if it exists in the file
        # This is a simple string replacement to remove the block
        # We assume the block starts with CREATE TABLE IF NOT EXISTS postlab_grades
        # and ends with the closing parenthesis and semicolon.
        # However, regex might be safer or just appending the new table if we remove it from schema.sql
        # But the requirement is to "read the default database/schema.sql file and... modify below section"
        # So we will strip out the static definition and append the dynamic one.
        
        # A robust way to do this without complex regex is to rely on the fact that we are replacing
        # the specific table definition.
        # Let's try to find the start and end of the postlab_grades table definition.
        
        import re
        # Regex to match the CREATE TABLE statement for postlab_grades
        # Matches: CREATE TABLE IF NOT EXISTS postlab_grades ... );
        # Flags: DOTALL to match across lines, IGNORECASE
        pattern = re.compile(r"CREATE TABLE IF NOT EXISTS postlab_grades\s*\(.*?\);\s*", re.DOTALL | re.IGNORECASE)
        
        # Remove the static definition
        schema_sql = pattern.sub("", schema_sql)
        
        # Also remove the index if it exists in the static file to avoid duplicates/errors if we re-add it
        index_pattern = re.compile(r"CREATE INDEX IF NOT EXISTS idx_postlab_grades_student_id.*?;", re.DOTALL | re.IGNORECASE)
        schema_sql = index_pattern.sub("", schema_sql)
        
        # Generate the dynamic schema
        dynamic_schema = generate_postlab_grades_schema(config)
        
        # Append dynamic schema
        full_schema = schema_sql + "\n\n" + dynamic_schema
        
        cur.executescript(full_schema)
        conn.commit()
        conn.close()
        logging.info("Database initialization completed.")
    except Exception as e:
        logging.error(f"Failed to initialize database: {e}")
        raise


def import_postlab_csv(csv_path: Path, db_path: Path, question_mapping: dict) -> None:
    """Import post-lab quiz data from CSV into the database."""
    if not csv_path.exists():
        logging.warning(f"PostLab CSV not found at {csv_path}. Skipping CSV import.")
        return

    logging.info(f"Importing PostLab CSV from {csv_path}")

    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    try:
        with open(csv_path, 'r', encoding='utf-8') as f:
            reader = csv.DictReader(f)

            # Parse header to find question columns
            fieldnames = reader.fieldnames
            if not fieldnames:
                raise ValueError("CSV file is empty or has no headers")

            question_cols = []
            for field in fieldnames:
                if ':' in field:
                    # Format: "27129425: What was the objective..."
                    question_id_str = field.split(':')[0].strip()
                    try:
                        question_id = int(question_id_str)
                        question_text = ':'.join(field.split(':')[1:]).strip()
                        question_cols.append((question_id, question_text, field))
                    except ValueError:
                        continue

            if not question_cols:
                raise ValueError("No question columns found in CSV (expected format: '27129425: Question text')")

            logging.info(f"Found {len(question_cols)} questions in CSV")

            # Auto-generate mapping if not provided
            if not question_mapping:
                logging.info("No question_mapping provided in config. Auto-generating from CSV order.")
                question_mapping = {}
                # Sort by question ID to ensure consistent ordering, or use CSV order
                # Using CSV order is usually safer if IDs are not sequential/ordered logic
                for idx, (qid, _, _) in enumerate(question_cols, 1):
                    question_mapping[qid] = idx
                    logging.info(f"  Mapped Question ID {qid} -> Q{idx}")

            # Insert questions into database
            for question_id, question_text, _ in question_cols:
                # Get question number from mapping
                q_num = question_mapping.get(question_id)
                
                if q_num is None:
                     logging.warning(f"Question ID {question_id} not found in mapping. Skipping question number assignment.")

                cur.execute(
                    """
                    INSERT OR REPLACE INTO postlab_questions (id, question_text, question_number)
                    VALUES (?, ?, ?)
                    """,
                    (question_id, question_text, q_num)
                )

            # Process each student row
            student_count = 0
            answer_count = 0

            for row in reader:
                # Extract student info
                name = row.get('name', '').strip()
                student_id = row.get('id', '').strip()
                section = row.get('section', '').strip()
                section_id_str = row.get('section id', '').strip() or row.get('section_id', '').strip()

                if not name or not student_id:
                    continue

                # Parse section_id
                try:
                    section_id = int(section_id_str) if section_id_str else None
                except ValueError:
                    section_id = None

                # Insert student (idempotent)
                cur.execute(
                    """
                    INSERT OR IGNORE INTO students (id, name, section, section_id)
                    VALUES (?, ?, ?, ?)
                    """,
                    (int(student_id), name, section, section_id)
                )
                student_count += 1

                # Extract submission metadata
                submitted = row.get('submitted', '').strip()
                attempt_str = row.get('attempt', '').strip()

                try:
                    attempt = int(attempt_str) if attempt_str else 1
                except ValueError:
                    attempt = 1

                # Parse submitted timestamp
                submitted_at = None
                if submitted:
                    try:
                        # Try common date formats
                        for fmt in ["%Y-%m-%d %H:%M:%S", "%m/%d/%Y %H:%M", "%Y-%m-%dT%H:%M:%S"]:
                            try:
                                submitted_at = datetime.strptime(submitted, fmt).isoformat()
                                break
                            except ValueError:
                                continue
                    except Exception:
                        pass

                # Process each question's answer
                for question_id, question_text, col_name in question_cols:
                    answer_text = row.get(col_name, '').strip()

                    if not answer_text:
                        continue  # Skip empty answers

                    cur.execute(
                        """
                        INSERT OR REPLACE INTO postlab_answers
                        (student_id, question_id, answer_text, attempt, submitted_at)
                        VALUES (?, ?, ?, ?, ?)
                        """,
                        (int(student_id), question_id, answer_text, attempt, submitted_at)
                    )
                    answer_count += 1

            conn.commit()
            logging.info(f"Imported {student_count} students and {answer_count} answers")

    except Exception as e:
        logging.error(f"Failed to import PostLab CSV: {e}")
        raise
    finally:
        conn.close()


def main():
    parser = argparse.ArgumentParser(
        description="Setup script for physics lab grading system.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Example:
  python setup_course.py --input "Courses/Newton's Laws"

This will:
  1. Read main.yaml from the specified folder
  2. Initialize the database
  3. Import post-lab CSV data
        """
    )
    parser.add_argument(
        "--input",
        required=True,
        type=str,
        help="Path to the course folder containing main.yaml"
    )

    args = parser.parse_args()

    # Resolve course folder path
    course_folder = Path(args.input).resolve()

    if not course_folder.exists():
        print(f"ERROR: Course folder not found: {course_folder}")
        sys.exit(1)

    if not course_folder.is_dir():
        print(f"ERROR: Not a directory: {course_folder}")
        sys.exit(1)

    try:
        # Load configuration
        config = load_config(course_folder)
        logging.info(f"Loaded configuration for: {config['course']['name']}")

        # Setup paths (all relative to course folder)
        log_path = course_folder / config['outputs']['log_file']
        db_path = course_folder / config['outputs']['database']

        # Get schema path (relative to project root)
        # Default to database/schema.sql if not specified in config (though we are removing it from config)
        project_root = Path(__file__).resolve().parent
        
        # Check if schema is in config (backward compatibility) or use default
        schema_rel_path = config.get('database', {}).get('schema', 'database/schema.sql')
        schema_path = project_root / schema_rel_path

        # Setup logging
        setup_logging(log_path)

        logging.info("="*60)
        logging.info(f"Starting setup for: {config['course']['name']}")
        logging.info(f"Course folder: {course_folder}")
        logging.info("="*60)

        # Step 1: Initialize database
        logging.info("Step 1: Initializing database")
        init_database(db_path, schema_path, config)

        # Step 2: Import PostLab CSV
        logging.info("Step 2: Importing PostLab CSV data")
        csv_path = course_folder / config['inputs']['postlab_csv']
        question_mapping = config['grading'].get('question_mapping')
        import_postlab_csv(csv_path, db_path, question_mapping)

        logging.info("="*60)
        logging.info("Setup completed successfully!")
        logging.info("="*60)
        logging.info("")
        logging.info("Next steps:")
        logging.info(f"  1. Process lab submissions: python process_submissions.py")
        logging.info(f"  2. Process lab manual: python process_lab_manual.py")
        logging.info(f"  3. Grade submissions: python grade_course.py --input \"{args.input}\"")

    except Exception as e:
        logging.error(f"Setup failed: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()
