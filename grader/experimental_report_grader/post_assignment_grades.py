#!/usr/bin/env python3
"""
post.py

Post grading results to Canvas LMS for Course2.

This script:
1. Reads Canvas configuration from main.yaml.
2. Reads rubric from database (rubric_items).
3. Fetches student grades from the database (submissions -> submission_sections -> evaluations).
4. Parses detailed grading JSON from evaluations.
5. Posts total scores and detailed comments to Canvas.

Usage:
    python post.py --input "Assignment1"
    python post.py --input "Assignment1" --dry-run
"""

import argparse
import sqlite3
import sys
import os
import json
from pathlib import Path
from typing import Optional, List, Dict, Any
import requests
import yaml

try:
    from dotenv import load_dotenv
    DOTENV_AVAILABLE = True
except ImportError:
    DOTENV_AVAILABLE = False


# ----------------------------------------------------------------------
# Configuration Loading
# ----------------------------------------------------------------------

def load_config(ass_folder: Path) -> dict:
    """Load and validate the main.yaml configuration file."""
    config_path = ass_folder / "main.yaml"

    if not config_path.exists():
        raise FileNotFoundError(f"Configuration file not found: {config_path}")

    with open(config_path, 'r', encoding='utf-8') as f:
        config = yaml.safe_load(f)

    return config


def setup_environment(ass_folder: Path, config: dict, dry_run: bool = False) -> dict:
    """Setup environment variables and return Canvas configuration."""
    # Load .env if available
    if DOTENV_AVAILABLE:
        # 1. Load from project root (parent of Course2)
        # Course2/post.py -> Course2 -> Root
        root_env = ass_folder.parent.parent / ".env"
        if root_env.exists():
            load_dotenv(dotenv_path=root_env, override=True)

        # 2. Load from assignment folder (overrides root)
        ass_env = ass_folder / ".env"
        if ass_env.exists() and ass_env != root_env:
            load_dotenv(dotenv_path=ass_env, override=True)

    # Get Canvas configuration
    canvas_config = config.get('canvas', {})

    # Build Canvas config with environment variable overrides
    env_config = {
        'course_id': os.getenv('CANVAS_COURSE_ID', canvas_config.get('course_id')),
        'assignment_id': os.getenv('CANVAS_ASSIGNMENT_ID', canvas_config.get('assignment_id')),
        'api_token': os.getenv('CANVAS_API_TOKEN', canvas_config.get('api_token')),
        'base_url': os.getenv('CANVAS_BASE_URL', canvas_config.get('base_url', 'https://your-institution.instructure.com')),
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


# ----------------------------------------------------------------------
# Database & Rubric Functions
# ----------------------------------------------------------------------

def load_rubric(conn: sqlite3.Connection) -> Dict[str, Dict[str, float]]:
    """
    Load rubric items from database.
    Returns:
        Dict[section_name, Dict[subsection_name, max_points]]
    """
    cur = conn.cursor()
    cur.execute("SELECT section_name, subsection_name, max_points FROM rubric_items")
    rows = cur.fetchall()
    
    rubric = {}
    for r in rows:
        section = r[0]
        subsection = r[1] if r[1] else "General"
        points = r[2]
        
        if section not in rubric:
            rubric[section] = {}
        rubric[section][subsection] = points
        
    return rubric


def get_student_grades(
    db_path: Path,
    student_id: Optional[str] = None
) -> List[Dict[str, Any]]:
    """
    Fetch student grades from database.
    
    Returns list of dicts with:
    - student_id (Canvas ID)
    - filename
    - sections: List of dicts (section_name, score, detailed_json)
    """
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    # Get all submissions
    query = "SELECT id, student_id, filename FROM submissions"
    params = []
    
    if student_id:
        query += " WHERE student_id = ?"
        params.append(student_id)
        
    cur.execute(query, params)
    submissions = cur.fetchall()
    
    results = []
    
    for sub in submissions:
        sub_id = sub[0]
        sid = sub[1]
        filename = sub[2]
        
        # Get sections and evaluations
        cur.execute("""
            SELECT s.section_name, e.score, e.comment
            FROM submission_sections s
            LEFT JOIN evaluations e ON s.id = e.submission_section_id
            WHERE s.submission_id = ?
        """, (sub_id,))
        
        sections_data = cur.fetchall()
        
        # Skip if no evaluations found at all
        has_evals = any(row[1] is not None for row in sections_data)
        if not has_evals:
            continue
            
        student_data = {
            'student_id': sid,
            'filename': filename,
            'sections': []
        }
        
        for row in sections_data:
            section_name = row[0]
            score = row[1]
            comment_json = row[2]
            
            if score is not None:
                student_data['sections'].append({
                    'section_name': section_name,
                    'score': score,
                    'comment_json': comment_json
                })
                
        results.append(student_data)

    conn.close()
    return results


# ----------------------------------------------------------------------
# Comment Generation
# ----------------------------------------------------------------------

def build_comment(student_data: Dict[str, Any], rubric: Dict[str, Dict[str, float]]) -> str:
    """
    Build a comment string for the student.
    """
    comment_parts = []
    
    total_score = 0
    total_max = 0
    
    # Calculate totals first
    # Note: We sum up max points from the rubric, but we only have student data for sections present.
    # Assuming student submitted all sections. If not, they get 0 for missing ones?
    # For now, let's sum based on what we have graded.
    # Actually, we should sum based on the full rubric if we want to show "Total Score: X/Y" correctly.
    
    # Calculate total max points from rubric
    for sec, subsecs in rubric.items():
        for pts in subsecs.values():
            total_max += pts
            
    # Calculate student total
    for section in student_data['sections']:
        total_score += section['score']
        
    # Add header
    comment_parts.append(f"Grading Feedback")
    comment_parts.append(f"Total Score: {total_score}/{total_max} points")
    comment_parts.append("")
    
    # Iterate through sections in order (if possible, but dict is unordered usually. 
    # We can rely on list order from DB or sort keys)
    
    # Sort sections by name or some order? 
    # Let's just iterate through the student's graded sections.
    
    for section in student_data['sections']:
        section_name = section['section_name']
        # section_score = section['score'] # This is total for section
        comment_json = section['comment_json']
        
        try:
            subsections_data = json.loads(comment_json)
        except (json.JSONDecodeError, TypeError):
            # Fallback if not JSON
            comment_parts.append(f"{section_name}:")
            comment_parts.append(f"  Score: {section['score']}")
            comment_parts.append(f"  Feedback: {comment_json}")
            comment_parts.append("")
            continue
            
        # Check for deductions in this section
        section_has_deductions = False
        section_buffer = []
        
        section_buffer.append(f"{section_name}:")
        
        for sub in subsections_data:
            sub_name = sub.get('name')
            score = sub.get('score', 0)
            feedback = sub.get('comment', '')
            
            # Get max points
            max_pts = rubric.get(section_name, {}).get(sub_name, 0)
            
            if score < max_pts:
                section_has_deductions = True
                deduction = max_pts - score
                section_buffer.append(f"  {sub_name}:")
                section_buffer.append(f"    Score: {score}/{max_pts} (-{deduction})")
                if feedback:
                    section_buffer.append(f"    Feedback: {feedback}")
                else:
                    section_buffer.append(f"    Feedback: Points deducted.")
            
        if section_has_deductions:
            comment_parts.extend(section_buffer)
            comment_parts.append("")
            
    if len(comment_parts) <= 3: # Only header
        comment_parts.append("Excellent work! You received full points on all graded sections.")

    return "\n".join(comment_parts), total_score


# ----------------------------------------------------------------------
# Canvas API Functions
# ----------------------------------------------------------------------

def post_grade_to_canvas(
    student_id: str,
    total_score: float,
    comment: str,
    canvas_config: dict,
    dry_run: bool = False,
    overwrite: bool = False
) -> bool:
    """
    Post grade and comment to Canvas via API.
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

    # Check for existing grade if not overwriting
    if not overwrite:
        if dry_run:
            print(f"  🔍 DRY RUN - Checking existing grade for student {student_id}...")
        else:
            try:
                get_response = requests.get(url, headers=headers, timeout=30)
                get_response.raise_for_status()
                submission_data = get_response.json()
                
                current_score = submission_data.get('score')
                if current_score is None:
                    current_score = submission_data.get('entered_score')
                
                if current_score is not None and float(current_score) > 0:
                    print(f"  ⏭️  Skipping student {student_id}: Already has grade {current_score} (use --overwrite to force update)")
                    return True
            except Exception as e:
                print(f"  ⚠️  Warning: Could not check existing grade: {e}")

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

def main():
    parser = argparse.ArgumentParser(description="Post student grades to Canvas for Course2.")
    parser.add_argument('--input', required=True, help='Assignment folder name (e.g., Assignment1)')
    parser.add_argument('--student-id', help='Post grade for a specific student ID only')
    parser.add_argument('--dry-run', action='store_true', help='Preview what would be posted')
    parser.add_argument('--overwrite', action='store_true', help='Overwrite existing grades')

    args = parser.parse_args()

    # Resolve assignment folder
    # Assuming script is in Course2/post.py
    base_dir = Path(__file__).resolve().parent
    ass_folder = base_dir / args.input

    if not ass_folder.exists() or not ass_folder.is_dir():
        print(f"❌ ERROR: Invalid assignment folder: {ass_folder}")
        sys.exit(1)

    try:
        print("📝 Loading configuration...")
        config = load_config(ass_folder)
        canvas_config = setup_environment(ass_folder, config, dry_run=args.dry_run)

        db_path = ass_folder / "course2.db"
        if not db_path.exists():
            print(f"❌ ERROR: Database not found at {db_path}")
            sys.exit(1)

        conn = sqlite3.connect(db_path)
        rubric = load_rubric(conn)
        conn.close()

        print(f"✅ Configuration loaded")
        print(f"  Course ID: {canvas_config['course_id']}")
        print(f"  Assignment ID: {canvas_config['assignment_id']}")
        
        if args.dry_run:
            print(f"  🔍 DRY RUN MODE")

        print("\n📊 Fetching student grades...")
        students = get_student_grades(db_path, student_id=args.student_id)
        
        if not students:
            print("⚠️  No graded students found.")
            return

        print(f"Found {len(students)} graded students.\n")

        results = {'successful': 0, 'failed': 0}

        for idx, student in enumerate(students, 1):
            sid = student['student_id']
            print(f"[{idx}/{len(students)}] Processing Student ID: {sid}")

            comment, total_score = build_comment(student, rubric)

            success = post_grade_to_canvas(
                student_id=sid,
                total_score=total_score,
                comment=comment,
                canvas_config=canvas_config,
                dry_run=args.dry_run,
                overwrite=args.overwrite
            )

            if success:
                results['successful'] += 1
            else:
                results['failed'] += 1
            
            print()

        print("="*70)
        print(f"✅ Successful: {results['successful']}")
        print(f"❌ Failed: {results['failed']}")
        print("="*70)

    except Exception as e:
        print(f"❌ ERROR: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()
