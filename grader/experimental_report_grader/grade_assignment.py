#!/usr/bin/env python3
"""
Course2/grader.py

Grades Course2 assignments using LLM with vision capabilities.
- Reads submissions and sections from course2.db.
- Fetches rubrics from database.
- Constructs prompts with text and images.
- Calls LLM to grade.
- Stores results in evaluations table.
"""

import sqlite3
import requests
import yaml
import argparse
import logging
import sys
import base64
import json
import os
from pathlib import Path
from typing import List, Dict, Optional, Any

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)]
)

def load_config(course_folder: Path) -> dict:
    """Load main.yaml configuration."""
    config_path = course_folder / "main.yaml"
    if not config_path.exists():
        raise FileNotFoundError(f"Configuration file not found: {config_path}")
    with open(config_path, 'r', encoding='utf-8') as f:
        return yaml.safe_load(f)

def load_env(course_folder: Path) -> dict:
    """Load environment variables from .env files."""
    env_vars = {}
    
    # Helper to parse .env file
    def parse_env_file(path: Path):
        if path.exists():
            with open(path, 'r') as f:
                for line in f:
                    line = line.strip()
                    if not line or line.startswith('#'):
                        continue
                    if '=' in line:
                        key, val = line.split('=', 1)
                        # Remove quotes if present
                        val = val.strip()
                        if (val.startswith('"') and val.endswith('"')) or (val.startswith("'") and val.endswith("'")):
                            val = val[1:-1]
                        env_vars[key.strip()] = val

    # Load from project root
    project_root = course_folder.parent.parent # Assuming experimental_report_grader/assignments/assignment1 -> experimental_report_grader -> grader -> repo root.
    # Actually script is in Course2/grader.py, so parent is Course2, parent.parent is Root.
    # Wait, the script is likely run from Root or Course2.
    # Let's assume standard location: /Users/subhajitrouy/Documents/Github/PhysicsGrader/.env
    
    root_env = Path(__file__).resolve().parent.parent / ".env"
    parse_env_file(root_env)
    
    # Load from course folder (grader/.env or experimental_report_grader/assignments/assignment1/.env?)
    # Usually .env is at root.
    
    return env_vars

def get_db_connection(db_path: Path) -> sqlite3.Connection:
    if not db_path.exists():
        raise FileNotFoundError(f"Database not found: {db_path}")
    return sqlite3.connect(db_path)

def encode_image(image_path: Path) -> str:
    """Encode image to base64."""
    with open(image_path, "rb") as image_file:
        return base64.b64encode(image_file.read()).decode('utf-8')

def call_llm(prompt: str, images: List[Path], system_prompt: str, env_config: dict) -> Optional[Dict]:
    """Call the LLM API."""
    
    endpoint = env_config.get('GRADER_ENDPOINT')
    api_key = env_config.get('GRADER_API_KEY')
    model = env_config.get('GRADER_MODEL', 'gpt-4o')
    max_tokens = int(env_config.get('GRADER_MODEL_MAX_TOKENS', 4096))
    
    if not endpoint or not api_key:
        logging.error("Missing GRADER_ENDPOINT or GRADER_API_KEY")
        return None

    messages = [
        {"role": "system", "content": system_prompt}
    ]
    
    user_content = [{"type": "text", "text": prompt}]
    
    for img_path in images:
        if img_path.exists():
            base64_image = encode_image(img_path)
            # Determine mime type
            ext = img_path.suffix.lower()
            mime_type = "image/png" if ext == ".png" else "image/jpeg"
            
            user_content.append({
                "type": "image_url",
                "image_url": {
                    "url": f"data:{mime_type};base64,{base64_image}"
                }
            })
        else:
            logging.warning(f"Image not found: {img_path}")

    messages.append({"role": "user", "content": user_content})

    payload = {
        "model": model,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": 0.0 # Deterministic
    }
    
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key}"
    }
    
    try:
        if env_config.get('MOCK_GRADING'):
            logging.info("Returning MOCK response")
            # Generate a mock response based on the prompt content (heuristic)
            # We need to return a JSON structure matching the rubric
            # This is a bit hard to do generically without parsing the rubric from the prompt
            # But for testing, we can return a generic structure or just success
            return {
                "subsections": [
                    {"name": "Mock Subsection 1", "score": 10, "comment": ""},
                    {"name": "Mock Subsection 2", "score": 5, "comment": "Mock deduction"}
                ]
            }

        response = requests.post(
            f"{endpoint.rstrip('/')}/chat/completions",
            json=payload,
            headers=headers,
            timeout=120
        )
        response.raise_for_status()
        result = response.json()
        content = result.get("choices", [{}])[0].get("message", {}).get("content", "")
        
        # Parse JSON from content
        # Find JSON block
        json_match = None
        try:
            # Try to find { ... }
            start = content.find('{')
            end = content.rfind('}') + 1
            if start != -1 and end != -1:
                json_str = content[start:end]
                return json.loads(json_str)
        except json.JSONDecodeError:
            logging.error(f"Failed to parse JSON response: {content}")
            return None
            
        return None

    except Exception as e:
        logging.error(f"LLM request failed: {e}")
        return None

def grade_section(conn: sqlite3.Connection, section_id: int, env_config: dict, ass1_dir: Path):
    """Grade a specific submission section."""
    cur = conn.cursor()
    
    # Fetch section details
    cur.execute("SELECT submission_id, section_name, content FROM submission_sections WHERE id = ?", (section_id,))
    row = cur.fetchone()
    if not row:
        return
    submission_id, section_name, content = row
    
    # Fetch images for this section
    cur.execute("SELECT image_path FROM submission_images WHERE section_id = ?", (section_id,))
    image_rows = cur.fetchall()
    image_paths = [ass1_dir / row[0] for row in image_rows]
    
    # Fetch rubric items for this section
    cur.execute("SELECT subsection_name, instruction, max_points FROM rubric_items WHERE section_name = ?", (section_name,))
    rubric_rows = cur.fetchall()
    
    if not rubric_rows:
        logging.warning(f"No rubric found for section: {section_name}")
        return

    # Construct Rubric Text
    rubric_text = ""
    for r in rubric_rows:
        sub_name = r[0] if r[0] else "General"
        instruction = r[1]
        points = r[2]
        rubric_text += f"- Subsection: {sub_name} (Max {points} pts)\n"
        rubric_text += f"  Instruction: {instruction}\n\n"

    # Construct System Prompt
    system_prompt = """You are an expert physics grader. 
Your task is to grade a student's submission section based on the provided rubric.
You will be given the text content of the section and any associated images.
For each subsection in the rubric, you must determine the score and provide a comment.
IMPORTANT: Only provide a comment if points are deducted. If full marks are awarded, the comment must be an empty string.
Return the result strictly as a JSON object with the following structure:
{
  "subsections": [
    {
      "name": "<subsection_name>",
      "score": <numeric_score>,
      "comment": "<comment_or_empty_string>"
    },
    ...
  ]
}
Ensure all subsections from the rubric are included in the response.
"""

    # Construct User Prompt
    user_prompt = f"""
SECTION: {section_name}

CONTENT:
{content}

RUBRIC:
{rubric_text}

Please grade the submission.
"""

    logging.info(f"Grading Section {section_id} ({section_name})...")
    result = call_llm(user_prompt, image_paths, system_prompt, env_config)
    
    if result and 'subsections' in result:
        # Store results
        # We store the aggregate score in `evaluations` table?
        # The `evaluations` table has `score` and `comment`.
        # But we have multiple subsections.
        # We should probably store the JSON result in `comment` or create a new table?
        # The user asked to "report the score of each subsection".
        # The `evaluations` table schema is:
        # id, submission_section_id, score, comment
        
        # I will calculate the total score and store the detailed JSON in the comment field.
        # This is a common pattern if we don't want to normalize further.
        
        total_score = 0
        detailed_comments = []
        
        for sub in result['subsections']:
            score = sub.get('score', 0)
            total_score += score
            # Format comment: "Subsection Name: [Score] Comment"
            if sub.get('comment'):
                detailed_comments.append(f"{sub.get('name')}: [{score}] {sub.get('comment')}")
            else:
                detailed_comments.append(f"{sub.get('name')}: [{score}]")
        
        # Store as JSON string in comment for machine readability?
        # Or human readable?
        # The user said "only add comment if marks is deducted, otherwise just empty string".
        # But that was for the JSON output.
        # For the database, I should probably store the JSON so I can parse it later if needed.
        # Or I can store a string representation.
        # Let's store the JSON string in `comment` field for now, as it's most flexible.
        
        comment_json = json.dumps(result['subsections'])
        
        cur.execute(
            "INSERT INTO evaluations (submission_section_id, score, comment) VALUES (?, ?, ?)",
            (section_id, total_score, comment_json)
        )
        conn.commit()
        logging.info(f"Graded Section {section_id}: Total Score {total_score}")
    else:
        logging.error(f"Failed to grade section {section_id}")

def main():
    parser = argparse.ArgumentParser(description="Grade Course2 assignments.")
    parser.add_argument("--ass", default="Ass1", help="Assignment folder name (default: Ass1)")
    parser.add_argument("--dry-run", action="store_true", help="Dry run (do not save to DB)")
    parser.add_argument("--mock", action="store_true", help="Use mock grading responses")
    args = parser.parse_args()

    base_dir = Path(__file__).resolve().parent
    ass_dir = base_dir / args.ass
    
    if not ass_dir.exists():
        logging.error(f"Assignment directory not found: {ass_dir}")
        sys.exit(1)

    config = load_config(ass_dir)
    env_config = load_env(ass_dir)
    
    if args.mock:
        env_config['MOCK_GRADING'] = True
    
    db_path = ass_dir / "course2.db"
    conn = get_db_connection(db_path)
    
    # Find ungraded sections
    # We want sections that are NOT in evaluations table
    cur = conn.cursor()
    cur.execute("""
        SELECT s.id, s.section_name, sub.student_id
        FROM submission_sections s
        JOIN submissions sub ON s.submission_id = sub.id
        LEFT JOIN evaluations e ON s.id = e.submission_section_id
        WHERE e.id IS NULL
    """)
    
    sections_to_grade = cur.fetchall()
    logging.info(f"Found {len(sections_to_grade)} ungraded sections.")
    
    for sec_id, sec_name, student_id in sections_to_grade:
        if args.dry_run:
            logging.info(f"[Dry Run] Would grade Student {student_id}, section {sec_id}: {sec_name}")
        else:
            logging.info(f"Processing Student {student_id}, Section {sec_name}...")
            grade_section(conn, sec_id, env_config, ass_dir)
            
    conn.close()

if __name__ == "__main__":
    main()
