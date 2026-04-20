#!/usr/bin/env python3
"""
generate_postlab_report.py

Generate grading reports from the physics lab grading database.

This script creates detailed reports showing:
- Student information
- Questions and their answers
- Scores and grading comments

Output formats:
- CSV file for easy import into spreadsheets
- Detailed text report for review
- Per-student HTML reports (optional)

Usage:
    python generate_postlab_report.py --output reports/
    python generate_postlab_report.py --sections 1123 2234 --format csv
    python generate_postlab_report.py --student-id 42 --format html
"""

import argparse
import sqlite3
import csv
import sys
from pathlib import Path
from datetime import datetime
from typing import Optional, List, Dict, Any


# ----------------------------------------------------------------------
# Configuration
# ----------------------------------------------------------------------
PROJECT_ROOT = Path(__file__).resolve().parent
DB_PATH = PROJECT_ROOT / "physics_lab_grading.db"

# Question ID mapping
# Question ID mapping and Max Points (loaded dynamically)
QUESTION_ID_MAP = {}
MAX_POINTS = {}


# ----------------------------------------------------------------------
# Database Query Functions
# ----------------------------------------------------------------------

def get_question_mapping_from_db(conn: sqlite3.Connection) -> Dict[int, int]:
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

def get_student_grades(conn: sqlite3.Connection, question_map: Dict[int, int], 
                       sections: Optional[List[int]] = None,
                       student_id: Optional[int] = None) -> List[Dict[str, Any]]:
    """
    Fetch all student grades with question details.

    Returns list of dicts with keys:
    - student_id, student_name, section, section_id
    - question_id, question_num, question_text
    - answer_text, score, comment
    """
    cur = conn.cursor()

    # Build query based on filters
    query = """
        SELECT
            s.id as student_id,
            s.name as student_name,
            s.section as section,
            s.section_id as section_id,
            a.question_id as question_id,
            q.question_text as question_text,
            a.answer_text as answer_text,

            g.q1_score,
            g.q2_score,
            g.q3_score,
            g.q1_comment,
            g.q2_comment,
            g.q3_comment,
            a.submitted_at as submitted_at,
            g.updated_at as graded_at
        FROM students s
        JOIN postlab_answers a ON s.id = a.student_id
        JOIN postlab_questions q ON a.question_id = q.id
        LEFT JOIN postlab_grades g ON s.id = g.student_id
    """

    conditions = []
    params = []

    if student_id:
        conditions.append("s.id = ?")
        params.append(student_id)

    if sections:
        placeholders = ",".join("?" * len(sections))
        conditions.append(f"s.section IN ({placeholders})")
        params.extend(sections)

    if conditions:
        query += " WHERE " + " AND ".join(conditions)

    query += " ORDER BY s.section_id, s.name, a.question_id"

    cur.execute(query, params)
    rows = cur.fetchall()

    results = []
    for row in rows:
        question_id = row[4]
        q_num = question_map.get(question_id)
        
        # Determine score and comment based on question number
        # row[7]=q1_score, row[8]=q2_score, row[9]=q3_score
        # row[10]=q1_comment, row[11]=q2_comment, row[12]=q3_comment
        score = None
        comment = None
        
        if q_num == 1:
            score = row[7]
            comment = row[10]
        elif q_num == 2:
            score = row[8]
            comment = row[11]
        elif q_num == 3:
            score = row[9]
            comment = row[12]

        results.append({
            'student_id': row[0],
            'student_name': row[1],
            'section': row[2],
            'section_id': row[3],
            'question_id': question_id,
            'question_num': q_num,
            'question_text': row[5],
            'answer_text': row[6],
            'score': score,
            'comment': comment,
            'submitted_at': row[13],
            'graded_at': row[14],
        })

    return results


def get_student_summary(conn: sqlite3.Connection, max_points_map: Dict[int, int], sections: Optional[List[int]] = None) -> List[Dict[str, Any]]:
    """
    Get summary statistics for each student.

    Returns list of dicts with:
    - student_id, student_name, section, section_id
    - q1_score, q2_score, q3_score
    - total_score, max_total (10 points)
    - percentage
    """
    cur = conn.cursor()

    query = """
        SELECT
            s.id as student_id,
            s.name as student_name,
            s.section as section,
            s.section_id as section_id,
            g.q1_score,
            g.q2_score,
            g.q3_score,
            COALESCE(g.q1_score, 0) + COALESCE(g.q2_score, 0) + COALESCE(g.q3_score, 0) as total_score,
            g.updated_at as last_updated
        FROM students s
        LEFT JOIN postlab_grades g ON s.id = g.student_id
    """

    if sections:
        placeholders = ",".join("?" * len(sections))
        query += f" WHERE s.section IN ({placeholders})"
        cur.execute(query, sections)
    else:
        cur.execute(query)

    rows = cur.fetchall()

    results = []
    max_total = sum(max_points_map.values())

    for row in rows:
        total = row[7] if row[7] else 0
        percentage = (total / max_total * 100) if max_total > 0 else 0

        results.append({
            'student_id': row[0],
            'student_name': row[1],
            'section': row[2],
            'section_id': row[3],
            'q1_score': row[4],
            'q2_score': row[5],
            'q3_score': row[6],
            'total_score': total,
            'max_total': max_total,
            'percentage': round(percentage, 2),
            'last_updated': row[8],
        })

    return results


# ----------------------------------------------------------------------
# Report Generation Functions
# ----------------------------------------------------------------------

def generate_csv_detailed(grades: List[Dict], output_path: Path, max_points_map: Dict[int, int]):
    """Generate detailed CSV with one row per question per student."""
    fieldnames = [
        'student_id', 'student_name', 'section', 'section_id',
        'question_num', 'question_text', 'answer_text',
        'score', 'max_points', 'comment', 'submitted_at', 'graded_at'
    ]

    with open(output_path, 'w', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()

        for grade in grades:
            q_num = grade['question_num']
            writer.writerow({
                'student_id': grade['student_id'],
                'student_name': grade['student_name'],
                'section': grade['section'],
                'section_id': grade['section_id'],
                'question_num': f"Q{q_num}" if q_num else "Unknown",
                'question_text': grade['question_text'],
                'answer_text': grade['answer_text'],
                'score': grade['score'] if grade['score'] is not None else 'Not Graded',
                'max_points': max_points_map.get(q_num, ''),
                'comment': grade['comment'] if grade['comment'] else '',
                'submitted_at': grade['submitted_at'],
                'graded_at': grade['graded_at'],
            })

    print(f"✅ Detailed CSV report saved to: {output_path}")


def generate_csv_summary(summary: List[Dict], output_path: Path):
    """Generate summary CSV with one row per student."""
    fieldnames = [
        'student_id', 'student_name', 'section', 'section_id',
        'q1_score', 'q2_score', 'q3_score', 'total_score', 'max_total', 'percentage',
        'last_updated'
    ]

    with open(output_path, 'w', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()

        for student in summary:
            writer.writerow({
                'student_id': student['student_id'],
                'student_name': student['student_name'],
                'section': student['section'],
                'section_id': student['section_id'],
                'q1_score': student['q1_score'] if student['q1_score'] is not None else '',
                'q2_score': student['q2_score'] if student['q2_score'] is not None else '',
                'q3_score': student['q3_score'] if student['q3_score'] is not None else '',
                'total_score': student['total_score'],
                'max_total': student['max_total'],
                'percentage': f"{student['percentage']}%",
                'last_updated': student['last_updated'],
            })

    print(f"✅ Summary CSV report saved to: {output_path}")


def generate_text_report(grades: List[Dict], output_path: Path, max_points_map: Dict[int, int]):
    """Generate human-readable text report."""
    with open(output_path, 'w', encoding='utf-8') as f:
        f.write("="*80 + "\n")
        f.write("PHYSICS LAB GRADING REPORT - Newton's Laws\n")
        f.write(f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n")
        f.write("="*80 + "\n\n")

        # Group by student
        students = {}
        for grade in grades:
            sid = grade['student_id']
            if sid not in students:
                students[sid] = {
                    'info': {
                        'name': grade['student_name'],
                        'section': grade['section'],
                        'section_id': grade['section_id'],
                    },
                    'questions': []
                }
            students[sid]['questions'].append(grade)

        # Write each student's report
        for sid, data in students.items():
            info = data['info']
            questions = sorted(data['questions'], key=lambda x: x['question_num'] or 999)

            f.write(f"\nSTUDENT: {info['name']} (ID: {sid})\n")
            f.write(f"Section: {info['section']} (Section ID: {info['section_id']})\n")
            f.write("-"*80 + "\n\n")

            total_score = 0
            total_possible = 0

            for q in questions:
                q_num = q['question_num']
                if not q_num:
                    continue

                max_pts = max_points_map.get(q_num, 0)
                score = q['score'] if q['score'] is not None else 'Not Graded'

                f.write(f"QUESTION {q_num} (out of {max_pts} points):\n")
                f.write(f"{q['question_text']}\n\n")

                f.write(f"STUDENT ANSWER:\n")
                f.write(f"{q['answer_text']}\n\n")

                f.write(f"SCORE: {score}/{max_pts}\n")

                if q['comment']:
                    f.write(f"GRADING COMMENT:\n{q['comment']}\n")
                else:
                    f.write("GRADING COMMENT: None\n")

                f.write("\n" + "-"*80 + "\n\n")

                if q['score'] is not None:
                    total_score += q['score']
                    total_possible += max_pts

            f.write(f"TOTAL SCORE: {total_score}/{total_possible} ")
            if total_possible > 0:
                percentage = (total_score / total_possible) * 100
                f.write(f"({percentage:.1f}%)")
            f.write("\n")
            f.write("="*80 + "\n\n")

    print(f"✅ Text report saved to: {output_path}")


def generate_html_report(grades: List[Dict], output_path: Path, max_points_map: Dict[int, int]):
    """Generate HTML report for easy viewing."""
    html = """<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>Physics Lab Grading Report</title>
    <style>
        body {
            font-family: Arial, sans-serif;
            max-width: 1200px;
            margin: 20px auto;
            padding: 20px;
            background-color: #f5f5f5;
        }
        .header {
            background-color: #2c3e50;
            color: white;
            padding: 20px;
            border-radius: 5px;
            margin-bottom: 20px;
        }
        .student {
            background-color: white;
            padding: 20px;
            margin-bottom: 20px;
            border-radius: 5px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        }
        .student-header {
            border-bottom: 2px solid #3498db;
            padding-bottom: 10px;
            margin-bottom: 15px;
        }
        .question {
            margin-bottom: 20px;
            padding: 15px;
            background-color: #f9f9f9;
            border-left: 4px solid #3498db;
        }
        .question-text {
            font-weight: bold;
            color: #2c3e50;
            margin-bottom: 10px;
        }
        .answer {
            background-color: white;
            padding: 10px;
            margin: 10px 0;
            border: 1px solid #ddd;
            border-radius: 3px;
        }
        .score {
            display: inline-block;
            background-color: #27ae60;
            color: white;
            padding: 5px 15px;
            border-radius: 3px;
            font-weight: bold;
        }
        .score.not-graded {
            background-color: #95a5a6;
        }
        .comment {
            background-color: #fff3cd;
            padding: 10px;
            margin-top: 10px;
            border-left: 4px solid #ffc107;
            font-style: italic;
        }
        .summary {
            background-color: #e8f5e9;
            padding: 15px;
            border-radius: 5px;
            margin-top: 20px;
            font-weight: bold;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 10px;
        }
        th, td {
            padding: 8px;
            text-align: left;
            border-bottom: 1px solid #ddd;
        }
        th {
            background-color: #3498db;
            color: white;
        }
    </style>
</head>
<body>
"""

    html += f"""
    <div class="header">
        <h1>Physics Lab Grading Report</h1>
        <h2>Newton's Laws - Post-Lab Quiz</h2>
        <p>Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}</p>
    </div>
"""

    # Group by student
    students = {}
    for grade in grades:
        sid = grade['student_id']
        if sid not in students:
            students[sid] = {
                'info': {
                    'name': grade['student_name'],
                    'section': grade['section'],
                    'section_id': grade['section_id'],
                },
                'questions': []
            }
        students[sid]['questions'].append(grade)

    # Write each student
    for sid, data in students.items():
        info = data['info']
        questions = sorted(data['questions'], key=lambda x: x['question_num'] or 999)

        html += f"""
    <div class="student">
        <div class="student-header">
            <h2>{info['name']}</h2>
            <p>Student ID: {sid} | Section: {info['section']} (ID: {info['section_id']})</p>
        </div>
"""

        total_score = 0
        total_possible = 0

        for q in questions:
            q_num = q['question_num']
            if not q_num:
                continue

            max_pts = max_points_map.get(q_num, 0)
            score = q['score']

            score_class = "" if score is not None else "not-graded"
            score_text = f"{score}/{max_pts}" if score is not None else "Not Graded"

            html += f"""
        <div class="question">
            <div class="question-text">Question {q_num} (out of {max_pts} points):</div>
            <p>{q['question_text']}</p>

            <div class="answer">
                <strong>Student Answer:</strong><br>
                {q['answer_text']}
            </div>

            <p><span class="score {score_class}">Score: {score_text}</span></p>
"""

            if q['comment']:
                html += f"""
            <div class="comment">
                <strong>Grading Comment:</strong><br>
                {q['comment']}
            </div>
"""

            html += "        </div>\n"

            if score is not None:
                total_score += score
                total_possible += max_pts

        percentage = (total_score / total_possible * 100) if total_possible > 0 else 0

        html += f"""
        <div class="summary">
            TOTAL SCORE: {total_score}/{total_possible} ({percentage:.1f}%)
        </div>
    </div>
"""

    html += """
</body>
</html>
"""

    with open(output_path, 'w', encoding='utf-8') as f:
        f.write(html)

    print(f"✅ HTML report saved to: {output_path}")


# ----------------------------------------------------------------------
# Main Function
# ----------------------------------------------------------------------

try:
    import yaml
except ImportError:
    yaml = None

# ... (existing imports)

def main():
    parser = argparse.ArgumentParser(
        description="Generate grading reports from the physics lab database.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # Generate all report formats in reports/ directory
  python generate_postlab_report.py --output reports/

  # Generate only CSV summary for specific sections
  python generate_postlab_report.py --sections 1123 2234 --format csv-summary

  # Generate detailed report for one student
  python generate_postlab_report.py --student-id 42 --format all

  # Generate HTML report for all students
  python generate_postlab_report.py --format html --output student_reports.html
        """
    )

    parser.add_argument(
        '--output',
        type=str,
        default='reports',
        help='Output directory or file path for reports (default: reports/)'
    )
    parser.add_argument(
        '--sections',
        type=int,
        nargs='*',
        help='Filter by section numbers'
    )
    parser.add_argument(
        '--student-id',
        type=int,
        help='Generate report for a specific student ID'
    )
    parser.add_argument(
        '--format',
        choices=['all', 'csv-detailed', 'csv-summary', 'text', 'html'],
        default='all',
        help='Report format to generate (default: all)'
    )
    parser.add_argument(
        '--database',
        type=str,
        help=f'Path to database file (default: {DB_PATH})'
    )
    parser.add_argument(
        '--input',
        type=str,
        help='Input directory containing the physics_lab_grading.db file'
    )

    args = parser.parse_args()

    # Determine database path and load config
    question_map = {}
    max_points_map = {}
    
    if args.database:
        db_path = Path(args.database)
    elif args.input:
        input_dir = Path(args.input)
        # Try to read main.yaml to find database name and grading config
        config_path = input_dir / "main.yaml"
        db_filename = "physics_lab_grading.db" # Default fallback
        
        if config_path.exists():
            if yaml is None:
                print("⚠️  PyYAML not installed. Cannot read main.yaml for database name. Using default.")
            else:
                try:
                    with open(config_path, 'r', encoding='utf-8') as f:
                        config = yaml.safe_load(f)
                        db_filename = config.get('outputs', {}).get('database', db_filename)
                        
                        # Load question mapping
                        q_map_config = config.get('grading', {}).get('question_mapping', {})
                        for q_id, q_num in q_map_config.items():
                            question_map[int(q_id)] = int(q_num)
                            
                        # Load max points
                        max_pts_config = config.get('grading', {}).get('max_points', {})
                        for q_key, pts in max_pts_config.items():
                            # Handle keys like 'q1', 'q2' or just 1, 2
                            if isinstance(q_key, str) and q_key.startswith('q'):
                                try:
                                    q_num = int(q_key[1:])
                                    max_points_map[q_num] = pts
                                except ValueError:
                                    pass
                            elif isinstance(q_key, int):
                                max_points_map[q_key] = pts
                                
                except Exception as e:
                    print(f"⚠️  Error reading main.yaml: {e}. Using default database name and empty config.")
        
        db_path = input_dir / db_filename
    else:
        db_path = DB_PATH
        
    # Fallback to defaults if no config loaded (e.g. running without input dir or yaml missing)
    if not question_map:
        # Default for Newton's Laws (backward compatibility)
        question_map = {
            27129425: 1,
            27129426: 2,
            27129427: 3,
        }
    if not max_points_map:
        max_points_map = {
            1: 3,
            2: 3,
            3: 4,
        }

    if not db_path.exists():
        print(f"❌ ERROR: Database not found at {db_path}")
        sys.exit(1)

    # Connect to database
    conn = sqlite3.connect(db_path)

    # If question map not loaded from config, try loading from database
    if not question_map:
        print("ℹ️  Loading question mapping from database...")
        question_map = get_question_mapping_from_db(conn)

    # Fetch data
    print("📊 Fetching grading data from database...")
    grades = get_student_grades(conn, question_map, sections=args.sections, student_id=args.student_id)
    summary = get_student_summary(conn, max_points_map, sections=args.sections)

    if not grades:
        print("⚠️  No grading data found with the specified filters.")
        conn.close()
        sys.exit(0)

    print(f"Found {len(summary)} students with {len(grades)} graded answers")

    # Prepare output path
    output = Path(args.output)

    # If output is a directory, create it and use default filenames
    if not output.suffix or output.is_dir():
        output.mkdir(parents=True, exist_ok=True)
        timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')

        csv_detailed_path = output / f"grades_detailed_{timestamp}.csv"
        csv_summary_path = output / f"grades_summary_{timestamp}.csv"
        text_path = output / f"grades_report_{timestamp}.txt"
        html_path = output / f"grades_report_{timestamp}.html"
    else:
        # Use the specified file path
        base = output.stem
        ext = output.suffix
        parent = output.parent
        parent.mkdir(parents=True, exist_ok=True)

        csv_detailed_path = parent / f"{base}_detailed.csv"
        csv_summary_path = parent / f"{base}_summary.csv"
        text_path = parent / f"{base}.txt"
        html_path = parent / f"{base}.html"

    # Generate reports based on format
    print(f"\n📝 Generating reports...\n")

    if args.format in ['all', 'csv-detailed']:
        generate_csv_detailed(grades, csv_detailed_path, max_points_map)

    if args.format in ['all', 'csv-summary']:
        generate_csv_summary(summary, csv_summary_path)

    if args.format in ['all', 'text']:
        generate_text_report(grades, text_path, max_points_map)

    if args.format in ['all', 'html']:
        generate_html_report(grades, html_path, max_points_map)

    conn.close()

    print("\n✅ Report generation complete!")


if __name__ == "__main__":
    main()
