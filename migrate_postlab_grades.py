#!/usr/bin/env python3
"""
migrate_postlab_grades.py

Migrates the postlab_grades table to add detailed scoring columns for Q1, Q2, Q3.
Run this script to update an existing database to the new schema.
"""

import sqlite3
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent
DB_PATH = PROJECT_ROOT / "physics_lab_grading.db"


def migrate_database():
    """Add new columns to postlab_grades table for detailed grading."""
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    # Check if columns already exist
    cur.execute("PRAGMA table_info(postlab_grades)")
    columns = [row[1] for row in cur.fetchall()]

    migrations = []

    if 'q1_score' not in columns:
        migrations.append("ALTER TABLE postlab_grades ADD COLUMN q1_score REAL CHECK (q1_score BETWEEN 0 AND 3)")

    if 'q1_comment' not in columns:
        migrations.append("ALTER TABLE postlab_grades ADD COLUMN q1_comment TEXT")

    if 'q2_score' not in columns:
        migrations.append("ALTER TABLE postlab_grades ADD COLUMN q2_score REAL CHECK (q2_score BETWEEN 0 AND 3)")

    if 'q2_comment' not in columns:
        migrations.append("ALTER TABLE postlab_grades ADD COLUMN q2_comment TEXT")

    if 'q3_score' not in columns:
        migrations.append("ALTER TABLE postlab_grades ADD COLUMN q3_score REAL CHECK (q3_score BETWEEN 0 AND 4)")

    if 'q3_comment' not in columns:
        migrations.append("ALTER TABLE postlab_grades ADD COLUMN q3_comment TEXT")

    if migrations:
        print(f"Applying {len(migrations)} migrations...")
        for migration in migrations:
            print(f"  - {migration}")
            cur.execute(migration)
        conn.commit()
        print("Migration completed successfully!")
    else:
        print("Database is already up to date. No migrations needed.")

    conn.close()


if __name__ == "__main__":
    if not DB_PATH.exists():
        print(f"Database not found at {DB_PATH}")
        print("No migration needed. New database will use updated schema.")
    else:
        migrate_database()
