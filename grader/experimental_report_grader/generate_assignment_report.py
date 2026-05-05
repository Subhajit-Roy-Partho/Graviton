#!/usr/bin/env python3
"""
report.py

Generate grading reports from the Course2 grading database.
Focuses on generating an HTML report for all graded students.
"""

import argparse
import sqlite3
import json
import sys
from pathlib import Path
from datetime import datetime
from typing import List, Dict, Any, Tuple

def get_rubric_max_points(conn: sqlite3.Connection) -> Dict[Tuple[str, str], float]:
    """
    Fetch max points for each section/subsection from rubric_items.
    Returns a dict: (section_name, subsection_name) -> max_points
    """
    cur = conn.cursor()
    try:
        cur.execute("SELECT section_name, subsection_name, max_points FROM rubric_items")
        mapping = {}
        for row in cur.fetchall():
            # (section, subsection) -> points
            mapping[(row[0], row[1])] = row[2]
        return mapping
    except sqlite3.OperationalError:
        print("⚠️  WARNING: Could not fetch rubric items. Max points might be missing.")
        return {}

def get_student_evaluations(conn: sqlite3.Connection) -> Dict[str, Any]:
    """
    Fetch all evaluations and organize by student.
    """
    cur = conn.cursor()
    
    query = """
        SELECT
            s.student_id,
            s.filename,
            ss.section_name,
            e.score as section_total_score,
            e.comment as section_details,
            e.created_at
        FROM evaluations e
        JOIN submission_sections ss ON e.submission_section_id = ss.id
        JOIN submissions s ON ss.submission_id = s.id
        ORDER BY s.student_id, ss.section_name
    """
    
    cur.execute(query)
    rows = cur.fetchall()
    
    students = {}
    
    for row in rows:
        student_id = row[0]
        filename = row[1]
        section_name = row[2]
        section_score = row[3]
        details_json = row[4]
        graded_at = row[5]
        
        if student_id not in students:
            students[student_id] = {
                'student_id': student_id,
                'filename': filename,
                'sections': {},
                'total_score': 0,
                'graded_at': graded_at
            }
            
        # Parse the JSON details
        try:
            subsections = json.loads(details_json)
        except json.JSONDecodeError:
            subsections = []
            print(f"⚠️  Error parsing JSON for student {student_id}, section {section_name}")

        students[student_id]['sections'][section_name] = {
            'score': section_score,
            'subsections': subsections
        }
        
        # Accumulate total score (sum of section scores)
        if section_score is not None:
            students[student_id]['total_score'] += section_score
            
    return students

def generate_html_report(students: Dict[str, Any], max_points_map: Dict[Tuple[str, str], float], output_path: Path):
    """Generate HTML report."""
    
    # Calculate total possible points from rubric
    total_possible_points = 0
    # We need to sum max_points for all unique section/subsection pairs
    # But wait, the map is (section, subsection) -> points.
    # We should sum all values in the map.
    total_possible_points = sum(max_points_map.values())
    
    html = """<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>Course 2 Grading Report</title>
    <style>
        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            max-width: 1200px;
            margin: 0 auto;
            padding: 20px;
            background-color: #f5f7fa;
            color: #333;
        }
        .header {
            background-color: #2c3e50;
            color: white;
            padding: 30px;
            border-radius: 8px;
            margin-bottom: 30px;
            box-shadow: 0 4px 6px rgba(0,0,0,0.1);
        }
        .header h1 { margin: 0; font-size: 2.5em; }
        .header h2 { margin: 10px 0 0; font-weight: normal; color: #ecf0f1; }
        .timestamp { margin-top: 15px; font-size: 0.9em; opacity: 0.8; }
        
        .student-card {
            background-color: white;
            padding: 0;
            margin-bottom: 30px;
            border-radius: 8px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.05);
            overflow: hidden;
        }
        .student-header {
            background-color: #34495e;
            color: white;
            padding: 20px;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        .student-title h2 { margin: 0; font-size: 1.5em; }
        .student-meta { opacity: 0.9; font-size: 0.9em; }
        .student-score {
            text-align: right;
        }
        .total-score {
            font-size: 1.8em;
            font-weight: bold;
            color: #2ecc71;
        }
        .total-max { font-size: 0.8em; opacity: 0.8; }
        
        .section-container {
            padding: 20px;
        }
        .section {
            margin-bottom: 25px;
            border: 1px solid #e0e0e0;
            border-radius: 6px;
            overflow: hidden;
        }
        .section-header {
            background-color: #ecf0f1;
            padding: 10px 20px;
            font-weight: bold;
            font-size: 1.1em;
            color: #2c3e50;
            border-bottom: 1px solid #e0e0e0;
            display: flex;
            justify-content: space-between;
        }
        .subsection {
            padding: 15px 20px;
            border-bottom: 1px solid #f0f0f0;
        }
        .subsection:last-child { border-bottom: none; }
        .subsection-header {
            display: flex;
            justify-content: space-between;
            margin-bottom: 10px;
        }
        .subsection-title {
            font-weight: 600;
            color: #2980b9;
        }
        .subsection-score {
            font-weight: bold;
            background-color: #e8f6f3;
            color: #16a085;
            padding: 2px 8px;
            border-radius: 4px;
        }
        .comment {
            background-color: #fff9c4;
            padding: 10px 15px;
            border-left: 4px solid #f1c40f;
            border-radius: 0 4px 4px 0;
            font-style: italic;
            color: #555;
            line-height: 1.5;
        }
        .no-comment {
            color: #95a5a6;
            font-style: italic;
            font-size: 0.9em;
        }
    </style>
</head>
<body>
"""

    html += f"""
    <div class="header">
        <h1>Grading Report</h1>
        <h2>Course 2 - Assignment 1</h2>
        <div class="timestamp">Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}</div>
    </div>
"""

    # Sort students by ID
    sorted_student_ids = sorted(students.keys())

    for sid in sorted_student_ids:
        data = students[sid]
        
        # Calculate percentage
        total_score = data['total_score']
        percentage = (total_score / total_possible_points * 100) if total_possible_points > 0 else 0
        
        html += f"""
    <div class="student-card">
        <div class="student-header">
            <div class="student-title">
                <h2>Student ID: {sid}</h2>
                <div class="student-meta">File: {data['filename']}</div>
            </div>
            <div class="student-score">
                <div class="total-score">{total_score:.1f} <span class="total-max">/ {total_possible_points}</span></div>
                <div>{percentage:.1f}%</div>
            </div>
        </div>
        <div class="section-container">
"""
        
        # Sort sections (Introduction, Methods, Results, Discussion, Questions)
        # We can define a preferred order
        section_order = ["Introduction", "Methods", "Results", "Discussion", "Questions"]
        
        # Get all sections present for this student
        present_sections = list(data['sections'].keys())
        # Sort based on preferred order, putting others at the end
        present_sections.sort(key=lambda x: section_order.index(x) if x in section_order else 999)
        
        for section_name in present_sections:
            sec_data = data['sections'][section_name]
            subsections = sec_data['subsections']
            
            html += f"""
            <div class="section">
                <div class="section-header">
                    <span>{section_name}</span>
                    <span>{sec_data['score']} pts</span>
                </div>
"""
            
            for sub in subsections:
                sub_name = sub.get('name', 'Unknown')
                sub_score = sub.get('score', 0)
                sub_comment = sub.get('comment', '')
                
                # Get max points for this subsection
                max_pts = max_points_map.get((section_name, sub_name), '?')
                
                html += f"""
                <div class="subsection">
                    <div class="subsection-header">
                        <span class="subsection-title">{sub_name}</span>
                        <span class="subsection-score">{sub_score} / {max_pts}</span>
                    </div>
"""
                if sub_comment:
                    html += f"""
                    <div class="comment">
                        {sub_comment}
                    </div>
"""
                else:
                    html += f"""
                    <div class="no-comment">No comment provided.</div>
"""
                
                html += "                </div>" # End subsection
            
            html += "            </div>" # End section
            
        html += """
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

def main():
    parser = argparse.ArgumentParser(description="Generate HTML grading report.")
    parser.add_argument('--db', default='Ass1/course2.db', help='Path to the database file')
    parser.add_argument('--output', default='report.html', help='Output HTML file path')
    
    args = parser.parse_args()
    
    db_path = Path(args.db)
    if not db_path.exists():
        print(f"❌ Database not found at: {db_path}")
        sys.exit(1)
        
    conn = sqlite3.connect(db_path)
    
    print("📊 Fetching rubric configuration...")
    max_points_map = get_rubric_max_points(conn)
    
    print("📊 Fetching student evaluations...")
    students = get_student_evaluations(conn)
    
    if not students:
        print("⚠️  No evaluations found.")
        conn.close()
        sys.exit(0)
        
    print(f"Found {len(students)} graded students.")
    
    generate_html_report(students, max_points_map, Path(args.output))
    
    conn.close()

if __name__ == "__main__":
    main()
