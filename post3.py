#!/usr/bin/env python3
"""
post3.py

Post grading results to Canvas LMS via API (adapted for main.yaml setup).

This script:
1. Reads Canvas configuration from main.yaml (course_id, assignment_id, API token)
2. Reads question mapping and max points from main.yaml
3. Fetches student grades from the database
4. Posts total scores to Canvas
5. Adds comments for questions where points were deducted

Usage:
    python post3.py --input "Course/NewtonLaws"
    python post3.py --input "Course/NewtonLaws" --sections 347970 347971
    python post3.py --input "Course/NewtonLaws" --student-id 42
    python post3.py --input "Course/NewtonLaws" --dry-run
"""

import argparse
import sqlite3
import sys
import os
from pathlib import Path
from typing import Optional, List, Dict, Any
import requests

try:
    import yaml
except ImportError:
    print("ERROR: PyYAML is required. Install with: pip install pyyaml")
    sys.exit(1)

try:
    from dotenv import load_dotenv
    DOTENV_AVAILABLE = True
except ImportError:
    DOTENV_AVAILABLE = False


# ----------------------------------------------------------------------
# Configuration Loading
# ----------------------------------------------------------------------

def load_config(course_folder: Path) -> dict:
    """Load and validate the main.yaml configuration file."""
    config_path = course_folder / "main.yaml"

    if not config_path.exists():
        raise FileNotFoundError(f"Configuration file not found: {config_path}")

    with open(config_path, 'r', encoding='utf-8') as f:
        config = yaml.safe_load(f)

    return config


def setup_environment(course_folder: Path, config: dict, dry_run: bool = False) -> dict:
    """Setup environment variables and return Canvas configuration."""
    # Load .env if available
    if DOTENV_AVAILABLE:
        # 1. Load from project root (current directory)
        root_env = Path.cwd() / ".env"
        if root_env.exists():
            load_dotenv(dotenv_path=root_env, override=True)

        # 2. Load from course folder (overrides root)
        course_env = course_folder / ".env"
        if course_env.exists() and course_env != root_env:
            load_dotenv(dotenv_path=course_env, override=True)

    # Get Canvas configuration
    canvas_config = config.get('canvas', {})

    # Build Canvas config with environment variable overrides
    env_config = {
        'course_id': os.getenv('CANVAS_COURSE_ID', canvas_config.get('course_id')),
        'assignment_id': os.getenv('CANVAS_ASSIGNMENT_ID', canvas_config.get('assignment_id')),
        'api_token': os.getenv('CANVAS_API_TOKEN', canvas_config.get('api_token')),
        'base_url': os.getenv('CANVAS_BASE_URL', canvas_config.get('base_url', 'https://canvas.asu.edu')),
    }

    # Validate required fields (skip API token validation in dry-run mode)
    if not env_config['course_id']:
        raise ValueError("Canvas course_id not found in config or environment")
    if not env_config['assignment_id']:
        raise ValueError("Canvas assignment_id not found in config or environment")
    if not env_config['api_token'] and not dry_run:
        raise ValueError("Canvas API token not found in config or environment")

    # Use placeholder token for dry runs
    if not env_config['api_token'] and dry_run:
        env_config['api_token'] = "DRY_RUN_PLACEHOLDER_TOKEN"

    return env_config


def get_question_mapping_from_db(conn: sqlite3.Connection) -> dict:
    """
    Fetch question mapping from the database.
    Returns a dict mapping question_id (int) to question_number (int).
    """
    cur = conn.cursor()
    try:
        cur.execute("SELECT id, question_number FROM postlab_questions WHERE question_number IS NOT NULL")
        mapping = {row[0]: row[1] for row in cur.fetchall()}
        return mapping
    except sqlite3.OperationalError:
        print("⚠️  WARNING: Could not fetch question mapping: postlab_questions table might be missing or old schema.")
        return {}



def load_question_titles(db_path: Path, question_mapping: dict) -> dict:
    """
    Load question titles from the database.

    Args:
        db_path: Path to the database
        question_mapping: Dict mapping question IDs to question numbers

    Returns:
        Dict mapping question numbers to titles (e.g., {1: "Q1: Lab Objective", ...})
    """
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    question_titles = {}

    for question_id, q_num in question_mapping.items():
        cur.execute(
            "SELECT question_text FROM postlab_questions WHERE id = ?",
            (question_id,)
        )
        row = cur.fetchone()

        if row:
            # Truncate long question text to first 50 chars for title
            question_text = row[0]
            if len(question_text) > 50:
                question_text = question_text[:47] + "..."
            question_titles[q_num] = f"Q{q_num}: {question_text}"
        else:
            # Fallback if question not found in database
            question_titles[q_num] = f"Q{q_num}"

    conn.close()
    return question_titles


# ----------------------------------------------------------------------
# Database Query Functions
# ----------------------------------------------------------------------

def get_student_grades(
    db_path: Path,
    max_points: dict,
    sections: Optional[List[int]] = None,
    student_id: Optional[int] = None
) -> List[Dict[str, Any]]:
    """
    Fetch student grades from database.

    Returns list of dicts with:
    - student_id, student_name, section_id
    - q1_score, q2_score, q3_score
    - q1_comment, q2_comment, q3_comment
    - total_score
    """
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    query = """
        SELECT
            s.id as student_id,
            s.name as student_name,
            s.section_id as section_id,
            g.q1_score,
            g.q2_score,
            g.q3_score,
            g.q1_comment,
            g.q2_comment,
            g.q3_comment,
            COALESCE(g.q1_score, 0) + COALESCE(g.q2_score, 0) + COALESCE(g.q3_score, 0) as total_score,
            g.updated_at
        FROM students s
        LEFT JOIN postlab_grades g ON s.id = g.student_id
    """

    conditions = []
    params = []

    if student_id:
        conditions.append("s.id = ?")
        params.append(student_id)

    if sections:
        placeholders = ",".join("?" * len(sections))
        conditions.append(f"s.section_id IN ({placeholders})")
        params.extend(sections)

    # Only include students who have been graded
    conditions.append("g.id IS NOT NULL")

    if conditions:
        query += " WHERE " + " AND ".join(conditions)

    query += " ORDER BY s.section_id, s.name"

    cur.execute(query, params)
    rows = cur.fetchall()

    results = []
    for row in rows:
        results.append({
            'student_id': row[0],
            'student_name': row[1],
            'section_id': row[2],
            'q1_score': row[3],
            'q2_score': row[4],
            'q3_score': row[5],
            'q1_comment': row[6],
            'q2_comment': row[7],
            'q3_comment': row[8],
            'total_score': row[9],
            'last_updated': row[10],
        })

    conn.close()
    return results


# ----------------------------------------------------------------------
# Comment Generation
# ----------------------------------------------------------------------

def build_comment(student_data: Dict[str, Any], max_points: dict, question_titles: dict) -> str:
    """
    Build a comment string for questions where points were deducted.

    Args:
        student_data: Dict with q1_score, q2_score, q3_score and corresponding comments
        max_points: Dict with max points for each question (e.g., {'q1': 3, 'q2': 3, 'q3': 4})
        question_titles: Dict with titles for each question number

    Returns:
        Formatted comment string
    """
    comment_parts = []

    # Calculate total max points
    total_max = sum(max_points.values())
    total_score = student_data['total_score']

    # Add header
    comment_parts.append(f"Post-Lab Quiz Grading Feedback")
    comment_parts.append(f"Total Score: {total_score}/{total_max} points")
    comment_parts.append("")

    # Check each question for deductions
    has_deductions = False

    # Determine number of questions from max_points
    num_questions = len(max_points)

    for q_num in range(1, num_questions + 1):
        score_key = f'q{q_num}_score'
        comment_key = f'q{q_num}_comment'
        q_key = f'q{q_num}'

        score = student_data.get(score_key)
        comment = student_data.get(comment_key)
        max_pts = max_points.get(q_key, 0)

        if score is not None:
            # Check if points were deducted
            if score < max_pts:
                has_deductions = True
                deduction = max_pts - score

                question_title = question_titles.get(q_num, f"Q{q_num}")
                comment_parts.append(f"{question_title}:")
                comment_parts.append(f"  Score: {score}/{max_pts} points (-{deduction} point{'s' if deduction != 1 else ''})")

                if comment:
                    comment_parts.append(f"  Feedback: {comment}")
                else:
                    comment_parts.append(f"  Feedback: Points deducted. Please review the question and reference materials.")

                comment_parts.append("")

    # If no deductions, add positive feedback
    if not has_deductions:
        comment_parts.append("Excellent work! You received full points on all questions.")

    return "\n".join(comment_parts)


# ----------------------------------------------------------------------
# Canvas API Functions
# ----------------------------------------------------------------------

def post_grade_to_canvas(
    student_id: int,
    total_score: float,
    comment: str,
    canvas_config: dict,
    dry_run: bool = False,
    test_post: bool = False
) -> bool:
    """
    Post grade and comment to Canvas via API.

    Args:
        student_id: Canvas student ID
        total_score: Total score to post
        comment: Comment text to add
        canvas_config: Dict with course_id, assignment_id, api_token, base_url
        dry_run: If True, don't actually post (just print what would be posted)
        test_post: If True, simulate successful Canvas posting without actual API call

    Returns:
        True if successful, False otherwise
    """
    url = (
        f"{canvas_config['base_url'].rstrip('/')}/api/v1/courses/"
        f"{canvas_config['course_id']}/assignments/{canvas_config['assignment_id']}/"
        f"submissions/{student_id}"
    )

    headers = {
        "Authorization": f"Bearer {canvas_config['api_token']}",
        "Content-Type": "application/x-www-form-urlencoded"
    }

    # Build form data
    data = {
        'submission[posted_grade]': str(total_score),
        'comment[text_comment]': comment,
    }

    if dry_run:
        print(f"\n{'='*70}")
        print(f"DRY RUN - Would post to Canvas:")
        print(f"  URL: {url}")
        print(f"  Student ID: {student_id}")
        print(f"  Grade: {total_score}")
        print(f"  Comment:\n{comment}")
        print(f"{'='*70}\n")
        return True

    if test_post:
        # Simulate successful Canvas posting
        print(f"\n{'='*70}")
        print(f"TEST POST - Simulating successful Canvas API call:")
        print(f"  URL: {url}")
        print(f"  Student ID: {student_id}")
        print(f"  Grade: {total_score}")
        print(f"  Status: ✅ 200 OK (simulated)")
        print(f"  Comment:\n{comment}")
        print(f"{'='*70}\n")
        return True

    try:
        response = requests.put(url, headers=headers, data=data, timeout=30)
        response.raise_for_status()

        return True

    except requests.exceptions.HTTPError as e:
        print(f"❌ HTTP Error posting grade for student {student_id}: {e.response.status_code}")
        print(f"   Response: {e.response.text}")
        return False
    except Exception as e:
        print(f"❌ Error posting grade for student {student_id}: {e}")
        return False


# ----------------------------------------------------------------------
# Main Processing
# ----------------------------------------------------------------------

def process_and_post_grades(
    db_path: Path,
    canvas_config: dict,
    max_points: dict,
    question_titles: dict,
    sections: Optional[List[int]] = None,
    student_id: Optional[int] = None,
    dry_run: bool = False,
    test_post: bool = False
) -> Dict[str, int]:
    """
    Process all student grades and post to Canvas.

    Returns:
        Dict with 'successful', 'failed', 'skipped' counts
    """
    # Fetch student grades
    print("📊 Fetching student grades from database...")
    students = get_student_grades(db_path, max_points, sections=sections, student_id=student_id)

    if not students:
        print("⚠️  No graded students found with the specified filters.")
        return {'successful': 0, 'failed': 0, 'skipped': 0}

    print(f"Found {len(students)} graded students to post to Canvas\n")

    results = {'successful': 0, 'failed': 0, 'skipped': 0}

    for idx, student in enumerate(students, 1):
        sid = student['student_id']
        name = student['student_name']
        total = student['total_score']
        max_total = sum(max_points.values())

        print(f"[{idx}/{len(students)}] Processing {name} (ID: {sid})")
        print(f"  Score: {total}/{max_total}")

        # Build comment
        comment = build_comment(student, max_points, question_titles)

        # Post to Canvas
        success = post_grade_to_canvas(
            student_id=sid,
            total_score=total,
            comment=comment,
            canvas_config=canvas_config,
            dry_run=dry_run,
            test_post=test_post
        )

        if success:
            results['successful'] += 1
            print(f"  ✅ Successfully posted to Canvas")
        else:
            results['failed'] += 1
            print(f"  ❌ Failed to post to Canvas")

        print()

    return results


# ----------------------------------------------------------------------
# CLI Entry Point
# ----------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(
        description="Post student grades and comments to Canvas LMS (main.yaml version).",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # Post grades for all students
  python post3.py --input "Course/NewtonLaws"

  # Post grades for specific sections
  python post3.py --input "Course/NewtonLaws" --sections 347970 347971

  # Post grade for one student
  python post3.py --input "Course/NewtonLaws" --student-id 42

  # Dry run (preview without posting)
  python post3.py --input "Course/NewtonLaws" --dry-run

Configuration:
  Canvas settings are read from main.yaml in the course folder:
    canvas:
      course_id: 237060
      assignment_id: 6672342
      api_token: your_canvas_api_token_here
      base_url: https://canvas.asu.edu  # optional, defaults to this

  You can also set environment variables (override config):
    CANVAS_COURSE_ID
    CANVAS_ASSIGNMENT_ID
    CANVAS_API_TOKEN
    CANVAS_BASE_URL
        """
    )

    parser.add_argument(
        '--input',
        required=True,
        type=str,
        help='Path to the course folder containing main.yaml'
    )
    parser.add_argument(
        '--sections',
        type=int,
        nargs='*',
        help='Filter by section IDs'
    )
    parser.add_argument(
        '--student-id',
        type=int,
        help='Post grade for a specific student ID only'
    )
    parser.add_argument(
        '--dry-run',
        action='store_true',
        help='Preview what would be posted without actually posting to Canvas'
    )
    parser.add_argument(
        '--test-post',
        action='store_true',
        help='Test posting with mock Canvas responses (simulates successful posts)'
    )

    args = parser.parse_args()

    # Resolve course folder
    course_folder = Path(args.input).resolve()

    if not course_folder.exists() or not course_folder.is_dir():
        print(f"❌ ERROR: Invalid course folder: {course_folder}")
        sys.exit(1)

    try:
        # Load configuration
        print("📝 Loading configuration...")
        config = load_config(course_folder)
        canvas_config = setup_environment(course_folder, config, dry_run=args.dry_run)

        # Get database path
        db_path = course_folder / config['outputs']['database']
        if not db_path.exists():
            print(f"❌ ERROR: Database not found at {db_path}")
            sys.exit(1)

        # Load grading configuration from main.yaml
        # Load grading configuration from main.yaml
        max_points = config['grading']['max_points']

        # Load question mapping from database
        conn = sqlite3.connect(db_path)
        question_mapping = get_question_mapping_from_db(conn)
        conn.close()

        if not question_mapping:
             print("⚠️  WARNING: No question mapping found in database. Titles might be missing.")

        # Load question titles from database
        question_titles = load_question_titles(db_path, question_mapping)

        print(f"✅ Configuration loaded")
        print(f"  Course ID: {canvas_config['course_id']}")
        print(f"  Assignment ID: {canvas_config['assignment_id']}")
        print(f"  Base URL: {canvas_config['base_url']}")
        print(f"  Questions: {len(max_points)}")

        if args.dry_run:
            print(f"  🔍 DRY RUN MODE - No actual posting will occur")

        if args.test_post:
            print(f"  🧪 TEST POST MODE - Simulating Canvas API calls")

        print()

        # Process and post grades
        results = process_and_post_grades(
            db_path=db_path,
            canvas_config=canvas_config,
            max_points=max_points,
            question_titles=question_titles,
            sections=args.sections,
            student_id=args.student_id,
            dry_run=args.dry_run,
            test_post=args.test_post
        )

        # Print summary
        print("="*70)
        print("📊 SUMMARY")
        print("="*70)
        print(f"✅ Successfully posted: {results['successful']}")
        print(f"❌ Failed: {results['failed']}")
        print(f"⏭️  Skipped: {results['skipped']}")
        print("="*70)

        if results['failed'] > 0:
            sys.exit(1)

    except Exception as e:
        print(f"❌ ERROR: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)


if __name__ == "__main__":
    main()
