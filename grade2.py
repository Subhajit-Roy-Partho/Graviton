#!/usr/bin/env python3
"""
grade2.py

Course-agnostic grading script for lab submissions and post-lab quizzes.

This script:
1. Reads configuration from main.yaml in the specified course folder
2. Grades lab submissions and/or post-lab quiz answers
3. Stores grades in the database with detailed scoring and comments

Usage:
    python grade2.py --input "Courses/Newton's Laws"
    python grade2.py --input "Courses/Newton's Laws" --only-postlabs
    python grade2.py --input "Courses/Newton's Laws" --sections 1123 2234
"""

import argparse
import logging
import sys
import sqlite3
import json
import re
import os
from pathlib import Path
from typing import Optional, List, Dict
from concurrent.futures import ThreadPoolExecutor, as_completed
from threading import Lock

import requests
import base64
import tempfile
from io import BytesIO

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

try:
    from PIL import Image
    PIL_AVAILABLE = True
except ImportError:
    PIL_AVAILABLE = False

try:
    from pdf2image import convert_from_path
    PDF2IMAGE_AVAILABLE = True
except ImportError:
    PDF2IMAGE_AVAILABLE = False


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


def setup_environment(course_folder: Path, config: dict) -> dict:
    """Setup environment variables and return grading configuration."""
    # Load .env from project root first
    project_root = Path(__file__).resolve().parent
    root_env_path = project_root / ".env"
    if root_env_path.exists() and DOTENV_AVAILABLE:
        load_dotenv(dotenv_path=root_env_path)

    # Load .env from course folder (overrides root)
    env_path = course_folder / ".env"
    if env_path.exists() and DOTENV_AVAILABLE:
        load_dotenv(dotenv_path=env_path, override=True)

    # Get environment config sections with defaults
    env_section = config.get('environment', {})
    parallel_config = env_section.get('parallel', {'enabled': False, 'workers': 4})
    ocr_config = env_section.get('ocr', {})
    grader_config = env_section.get('grader', {})
    aggregator_config = env_section.get('aggregator', {'enabled': False, 'limit': 1.0})

    # Helper to get value from config or env var or default
    def get_conf(env_var, config_val, default=None):
        # Config in main.yaml takes precedence
        if config_val is not None:
            return config_val
        # Then check environment variables (loaded from .env)
        val = os.getenv(env_var)
        if val is not None:
            return val
        return default

    # Build environment config
    env_config = {
        'grader_endpoint': get_conf('GRADER_ENDPOINT', grader_config.get('endpoint')),
        'grader_api_key': get_conf('GRADER_API_KEY', grader_config.get('api_key')),
        'grader_model': get_conf('GRADER_MODEL', grader_config.get('model')),
        'grader_max_tokens': int(get_conf('GRADER_MODEL_MAX_TOKENS', grader_config.get('max_tokens'), 1000)),
        
        'ocr_endpoint': get_conf('OCR_ENDPOINT', ocr_config.get('endpoint'), 'http://localhost:1212/v1'),
        'ocr_api_key': get_conf('OCR_API_KEY', ocr_config.get('api_key'), ''),
        'ocr_model': get_conf('OCR_MODEL', ocr_config.get('model'), ''),
        'ocr_max_tokens': int(get_conf('OCR_MAX_TOKENS', ocr_config.get('max_tokens'), 2048)),
        'ocr_batch_size': int(get_conf('OCR_BATCH_SIZE', ocr_config.get('batch_size'), 1)),
        
        'aggregator': str(get_conf('AGGREGATOR', aggregator_config.get('enabled'), 'False')).lower() == 'true',
        'aggregator_limit': float(get_conf('AGGREGATOR_LIMIT', aggregator_config.get('limit'), 1.0)),
        
        'parallel_enabled': str(get_conf('PARALLEL_PROCESSING', parallel_config.get('enabled'), 'False')).lower() == 'true',
        'parallel_workers': int(get_conf('PARALLEL_WORKERS', parallel_config.get('workers'), 4)),
    }

    # Validate critical grader config
    if not env_config['grader_api_key']:
        logging.warning("Grader API key not found in config or environment variables.")
    
    if not env_config['grader_endpoint']:
        logging.warning("Grader endpoint not found in config or environment variables.")

    return env_config


# ----------------------------------------------------------------------
# Helper Utilities
# ----------------------------------------------------------------------

def read_file(path: Path) -> str:
    """Return the full text content of a file."""
    if not path.exists():
        raise FileNotFoundError(f"File not found: {path}")
    return path.read_text(encoding="utf-8")


def identify_postlab_question(question_text: str, question_mapping: dict) -> Optional[int]:
    """
    Identify which post-lab question number based on question text.

    This is a fallback mechanism for when question IDs don't match the mapping.
    Returns question number (1, 2, 3, etc.) or None if not recognized.

    Args:
        question_text: The text of the question
        question_mapping: Dict mapping question IDs to question numbers

    Returns:
        Question number or None
    """
    question_lower = question_text.lower()

    # Try to match common patterns for different question types
    # Q1: Objective of the lab
    if "objective" in question_lower and ("lab" in question_lower or "newton" in question_lower):
        return 1

    # Q2: Why transfer mass / mass transfer
    if ("10" in question_text or "ten" in question_lower) and \
       ("transfer" in question_lower or "moved" in question_lower) and \
       ("cart" in question_lower or "hanging" in question_lower or "mass" in question_lower):
        return 2

    # Q3: Predicted acceleration calculation
    if ("experiment 3" in question_lower or "part 3" in question_lower or "prediction" in question_lower) and \
       ("predict" in question_lower or "calculat" in question_lower) and \
       ("acceleration" in question_lower):
        return 3

    return None


def extract_question_reference(manual_html: str) -> str:
    """Extract the first <h2> heading from lab manual as question reference."""
    match = re.search(r"<h2[^>]*>(.*?)</h2>", manual_html, re.IGNORECASE | re.DOTALL)
    if match:
        text = re.sub(r"<[^>]+>", "", match.group(1))
        return text.strip()
    return "Lab Question"

    return "Lab Question"


def get_question_mapping_from_db(conn: sqlite3.Connection) -> dict:
    """
    Fetch question mapping from the database.
    Returns a dict mapping question_id (int) to question_number (int).
    """
    cur = conn.cursor()
    try:
        cur.execute("SELECT id, question_number FROM postlab_questions WHERE question_number IS NOT NULL")
        mapping = {row[0]: row[1] for row in cur.fetchall()}
        if not mapping:
            logging.warning("No question mapping found in database (postlab_questions table).")
        return mapping
    except sqlite3.OperationalError:
        logging.warning("Could not fetch question mapping: postlab_questions table might be missing or old schema.")
        return {}
# ----------------------------------------------------------------------
# OCR Functions
# ----------------------------------------------------------------------

def ocr_image(image_path: Path, prompt: str, env_config: dict) -> str:
    """
    Send a single image to the OCR endpoint and return the HTML response.

    Args:
        image_path: Path to the image file
        prompt: OCR system prompt
        env_config: Environment configuration dict with OCR settings

    Returns:
        HTML content extracted from the image
    """
    if not PIL_AVAILABLE:
        logging.error("PIL is not available. Install with: pip install pillow")
        return ""

    try:
        # Open and resize image
        with Image.open(image_path) as img:
            img = img.convert("RGB")
            max_dim = 800
            width, height = img.size
            if max(width, height) > max_dim:
                scale = max_dim / max(width, height)
                new_size = (int(width * scale), int(height * scale))
                _resampling = getattr(Image, "Resampling", None)
                if _resampling:
                    resample_filter = getattr(_resampling, "LANCZOS", getattr(_resampling, "BICUBIC", 0))
                else:
                    resample_filter = getattr(Image, "LANCZOS", getattr(Image, "BICUBIC", 0))
                img = img.resize(new_size, resample=resample_filter)
            buffer = BytesIO()
            img.save(buffer, format="PNG", optimize=True)
            b64_image = base64.b64encode(buffer.getvalue()).decode("utf-8")

        # Construct OCR request
        payload = {
            "model": env_config['ocr_model'],
            "messages": [
                {"role": "system", "content": prompt},
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": "Extract the content of the attached image as HTML."},
                        {
                            "type": "image_url",
                            "image_url": {"url": f"data:image/png;base64,{b64_image}"}
                        },
                    ],
                },
            ],
            "max_tokens": env_config['ocr_max_tokens'],
        }

        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {env_config['ocr_api_key']}",
        }

        response = requests.post(
            f"{env_config['ocr_endpoint'].rstrip('/')}/chat/completions",
            json=payload,
            headers=headers,
            timeout=120,
        )
        response.raise_for_status()
        result = response.json()
        return result.get("choices", [{}])[0].get("message", {}).get("content", "")

    except Exception as e:
        logging.error(f"OCR request failed for {image_path}: {e}")
        return ""


def process_pdf_ocr(pdf_path: Path, prompt: str, env_config: dict) -> str:
    """
    Convert PDF pages to images, OCR each page, and concatenate HTML.

    Args:
        pdf_path: Path to PDF file
        prompt: OCR system prompt
        env_config: Environment configuration dict with OCR settings

    Returns:
        Concatenated HTML from all pages
    """
    if not PDF2IMAGE_AVAILABLE:
        logging.error("pdf2image is not available. Install with: pip install pdf2image")
        return ""

    if not PIL_AVAILABLE:
        logging.error("PIL is not available. Install with: pip install pillow")
        return ""

    html_fragments = []
    try:
        images = convert_from_path(str(pdf_path), fmt="png")
    except Exception as e:
        logging.error(f"PDF conversion failed for {pdf_path}: {e}")
        return ""

    for idx, pil_img in enumerate(images):
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
            img = pil_img.convert("RGB")
            max_dim = 800
            width, height = img.size
            if max(width, height) > max_dim:
                scale = max_dim / max(width, height)
                new_size = (int(width * scale), int(height * scale))
                if hasattr(Image, "Resampling"):
                    resample_filter = Image.Resampling.LANCZOS
                else:
                    resample_filter = getattr(Image, "LANCZOS", getattr(Image, "BICUBIC", 0))
                img = img.resize(new_size, resample=resample_filter)
            img.save(tmp.name, format="PNG", optimize=True)
            html = ocr_image(Path(tmp.name), prompt, env_config)
            html_fragments.append(html)
            os.unlink(tmp.name)
            logging.info(f"OCR completed for page {idx+1}/{len(images)} of {pdf_path.name}")

    return "\n".join(html_fragments)


def process_lab_manual(course_folder: Path, config: dict, env_config: dict) -> None:
    """
    Process lab manual PDF and save as HTML.

    Args:
        course_folder: Path to course folder
        config: Course configuration dict
        env_config: Environment configuration dict
    """
    project_root = Path(__file__).resolve().parent
    pdf_path = course_folder / config['inputs']['lab_manual_pdf']
    output_path = course_folder / config['outputs']['lab_manual_html']

    # Load OCR prompt - prefer course folder, then project root
    ocr_prompt_file = config['inputs'].get('ocr_system_prompt', 'ocr-system-prompt.txt')
    ocr_prompt_path = course_folder / ocr_prompt_file
    if not ocr_prompt_path.exists():
        ocr_prompt_path = project_root / ocr_prompt_file

    if output_path.exists():
        logging.info(f"Lab manual HTML already exists at {output_path}")
        return

    if not pdf_path.exists():
        logging.warning(f"Lab manual PDF not found at {pdf_path}")
        return

    if not ocr_prompt_path.exists():
        logging.error(f"OCR system prompt not found at {ocr_prompt_path}")
        return

    logging.info(f"Processing lab manual: {pdf_path}")
    prompt = read_file(ocr_prompt_path)
    html_content = process_pdf_ocr(pdf_path, prompt, env_config)

    if html_content:
        output_path.write_text(html_content, encoding="utf-8")
        logging.info(f"Lab manual OCR completed. Output saved to {output_path}")
    else:
        logging.error("OCR failed or produced empty output.")


def process_submission(file_path: Path, prompt: str, env_config: dict) -> str:
    """
    Process a single submission file (PDF or image) and return HTML content.

    Args:
        file_path: Path to submission file
        prompt: OCR system prompt
        env_config: Environment configuration dict

    Returns:
        HTML content from OCR
    """
    ext = file_path.suffix.lower()
    if ext == ".pdf":
        return process_pdf_ocr(file_path, prompt, env_config)
    elif ext in {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".bmp"}:
        return ocr_image(file_path, prompt, env_config)
    else:
        logging.warning(f"Unsupported file format: {ext}")
        return ""


def extract_student_name_from_filename(filename: str) -> str:
    """
    Extract student name from filename.
    Convention: <student_name>_<...>.<ext>
    Takes the part before the first underscore.
    """
    base = os.path.basename(filename)
    name_part = base.split("_")[0]
    cleaned = re.sub(r"[^A-Za-z0-9]+", " ", name_part).strip()
    return cleaned.title()


def get_or_create_student_by_name(conn: sqlite3.Connection, name: str) -> int:
    """
    Return the student ID for the given name.
    If the student doesn't exist, insert a placeholder row.
    """
    cur = conn.cursor()
    cur.execute("SELECT id FROM students WHERE name = ?", (name,))
    row = cur.fetchone()
    if row:
        return row[0]

    # Insert placeholder student
    cur.execute(
        "INSERT INTO students (name, section, section_id) VALUES (?, 0, 0)",
        (name,),
    )
    conn.commit()
    rowid = cur.lastrowid
    if rowid is None:
        raise RuntimeError("Failed to retrieve last inserted row ID.")
    return int(rowid)


def process_submissions_folder(course_folder: Path, config: dict, env_config: dict) -> None:
    """
    Process all submission files in the submissions folder and store in database.

    Args:
        course_folder: Path to course folder
        config: Course configuration dict
        env_config: Environment configuration dict
    """
    project_root = Path(__file__).resolve().parent
    submissions_dir = course_folder / config['inputs']['submissions_folder']

    # Load OCR prompt - prefer course folder, then project root
    ocr_prompt_file = config['inputs'].get('ocr_system_prompt', 'ocr-system-prompt.txt')
    ocr_prompt_path = course_folder / ocr_prompt_file
    if not ocr_prompt_path.exists():
        ocr_prompt_path = project_root / ocr_prompt_file

    db_path = course_folder / config['outputs']['database']

    if not submissions_dir.exists():
        logging.warning(f"Submissions folder not found at {submissions_dir}")
        return

    if not ocr_prompt_path.exists():
        logging.error(f"OCR system prompt not found at {ocr_prompt_path}")
        return

    logging.info(f"Processing submissions from {submissions_dir}")
    prompt = read_file(ocr_prompt_path)

    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    # Get list of already processed files
    cur.execute("SELECT file_path FROM submissions")
    processed_files = {row[0] for row in cur.fetchall()}

    # Process each file
    count = 0
    for root, _, files in os.walk(submissions_dir):
        for filename in files:
            if filename.startswith("."):
                continue

            file_path = Path(root) / filename
            ext = file_path.suffix.lower()
            if ext not in {".pdf", ".jpg", ".jpeg", ".png", ".tif", ".tiff", ".bmp"}:
                continue

            # Skip if already processed
            if str(file_path) in processed_files:
                logging.info(f"Skipping already processed file: {file_path}")
                continue

            # Extract student name and get/create student
            student_name = extract_student_name_from_filename(filename)
            student_id = get_or_create_student_by_name(conn, student_name)

            # Process file
            logging.info(f"Processing submission: {file_path}")
            html_content = process_submission(file_path, prompt, env_config)

            if html_content:
                cur.execute(
                    """
                    INSERT INTO submissions (student_id, file_path, html_content, submitted_date)
                    VALUES (?, ?, ?, datetime('now'))
                    """,
                    (student_id, str(file_path), html_content),
                )
                conn.commit()
                count += 1
                logging.info(f"Stored submission for student: {student_name} (ID: {student_id})")
            else:
                logging.warning(f"OCR returned empty result for: {file_path}")

    conn.close()
    logging.info(f"Processed {count} new submissions")


# ----------------------------------------------------------------------
# Grading API Functions
# ----------------------------------------------------------------------

def call_detailed_grader(rubric_prompt: str, question: str, answer: str, env_config: dict) -> Optional[dict]:
    """
    Send grading request with detailed rubric and parse JSON response.
    Returns dict with 'score' and 'comment' or None on failure.
    """
    user_content = f"[Question]: {question}\n[Student's Answer]: {answer}"
    payload = {
        "model": env_config['grader_model'],
        "messages": [
            {"role": "system", "content": rubric_prompt},
            {"role": "user", "content": user_content},
        ],
        "max_tokens": env_config['grader_max_tokens'],
    }

    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {env_config['grader_api_key']}",
    }

    try:
        response = requests.post(
            f"{env_config['grader_endpoint'].rstrip('/')}/chat/completions",
            json=payload,
            headers=headers,
            timeout=30,
        )
        response.raise_for_status()
        data = response.json()
        content = data.get("choices", [{}])[0].get("message", {}).get("content", "")

        # Parse JSON response
        json_match = re.search(r'\{[^}]+\}', content, re.DOTALL)
        if json_match:
            result = json.loads(json_match.group(0))
            return result
        else:
            logging.warning(f"Could not parse JSON from grader response: {content}")
            return None

    except requests.exceptions.HTTPError as e:
        logging.error(f"Grader HTTP error {e.response.status_code}: {e.response.text}")
        return None
    except Exception as e:
        logging.error(f"Grader request failed: {e}")
        return None


def call_generic_grader(system_prompt: str, question: str, answer: str, env_config: dict) -> Optional[int]:
    """
    Send generic grading request (1-5 scale).
    Returns numeric score or None on failure.
    """
    user_content = f"[Question]: {question}\n[Student's Answer]: {answer}"
    payload = {
        "model": env_config['grader_model'],
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_content},
        ],
        "max_tokens": 10,
    }

    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {env_config['grader_api_key']}",
    }

    try:
        response = requests.post(
            f"{env_config['grader_endpoint'].rstrip('/')}/chat/completions",
            json=payload,
            headers=headers,
            timeout=30,
        )
        response.raise_for_status()
        data = response.json()
        content = data.get("choices", [{}])[0].get("message", {}).get("content", "")

        # Extract 1-5 score
        score_match = re.search(r"\b([1-5])\b", content)
        if score_match:
            return int(score_match.group(1))
        else:
            logging.warning(f"Could not extract score from: {content}")
            return None

    except Exception as e:
        logging.error(f"Generic grader failed: {e}")
        return None


def call_batch_grader(batch_items: List[dict], env_config: dict) -> List[Optional[dict]]:
    """
    Send multiple grading requests in a single API call.

    Args:
        batch_items: List of dicts with keys: 'rubric_prompt', 'question', 'answer', 'student_id', 'q_num'
        env_config: Environment configuration dict

    Returns:
        List of grading results (dicts with 'score' and 'comment') or None for failures.
        Order matches the input batch_items.
    """
    if not batch_items:
        return []

    # Build batch prompt
    batch_prompt = "You are grading multiple student answers. For each student, provide a JSON response with the score and comment.\n\n"
    batch_prompt += "Return your response as a JSON array where each element corresponds to one student in order.\n"
    batch_prompt += "Format: [{\"score\": <number>, \"comment\": \"<text>\"}, {\"score\": <number>, \"comment\": \"<text>\"}, ...]\n\n"

    user_content = ""
    for idx, item in enumerate(batch_items, 1):
        user_content += f"\n{'='*60}\n"
        user_content += f"STUDENT {idx} (ID: {item['student_id']}, Question {item['q_num']}):\n"
        user_content += f"{'='*60}\n\n"
        user_content += f"GRADING RUBRIC:\n{item['rubric_prompt']}\n\n"
        user_content += f"[Question]: {item['question']}\n"
        user_content += f"[Student's Answer]: {item['answer']}\n"

    payload = {
        "model": env_config['grader_model'],
        "messages": [
            {"role": "system", "content": batch_prompt},
            {"role": "user", "content": user_content},
        ],
        "max_tokens": env_config['grader_max_tokens'],
    }

    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {env_config['grader_api_key']}",
    }

    try:
        response = requests.post(
            f"{env_config['grader_endpoint'].rstrip('/')}/chat/completions",
            json=payload,
            headers=headers,
            timeout=120,  # Longer timeout for batch requests
        )
        response.raise_for_status()
        data = response.json()
        content = (
            data.get("choices", [{}])[0].get("message", {}).get("content", "")
        )

        # Try to parse JSON array from response
        json_match = re.search(r'\[.*\]', content, re.DOTALL)
        if json_match:
            results = json.loads(json_match.group(0))

            # Verify we got the right number of results
            if len(results) != len(batch_items):
                print(f"\n⚠️  WARNING: Expected {len(batch_items)} results but got {len(results)}")
                print("─" * 70)

                # Log which items were successfully graded
                print(f"✅ SUCCESSFULLY RETURNED RESULTS ({len(results)}):")
                for i in range(min(len(results), len(batch_items))):
                    item = batch_items[i]
                    result_status = "✓ With valid data" if results[i] is not None else "✓ (None/empty)"
                    print(f"   Position {i+1}: Student {item.get('student_id')} - Q{item.get('q_num')} {result_status}")

                # Log missing results
                missing_count = len(batch_items) - len(results)
                if missing_count > 0:
                    print(f"\n❌ MISSING RESULTS ({missing_count}):")
                    for i in range(len(results), len(batch_items)):
                        item = batch_items[i]
                        print(f"   Position {i+1}: Student {item.get('student_id')} - Q{item.get('q_num')} ← NOT IN RESPONSE")
                print("─" * 70 + "\n")

                # Pad with None if we got fewer results
                while len(results) < len(batch_items):
                    results.append(None)

            return results[:len(batch_items)]
        else:
            logging.warning(f"Could not parse JSON array from batch grader response: {content[:200]}...")
            return [None] * len(batch_items)

    except requests.exceptions.HTTPError as e:
        logging.error(f"Batch grader request failed with HTTP {e.response.status_code}: {e.response.text}")
        return [None] * len(batch_items)
    except Exception as e:
        logging.error(f"Batch grader request failed: {e}")
        return [None] * len(batch_items)


# ----------------------------------------------------------------------
# Lab Grading
# ----------------------------------------------------------------------

def grade_lab_submissions(
    course_folder: Path,
    config: dict,
    env_config: dict,
    sections: Optional[List[int]] = None,
    override_scores: bool = False
) -> None:
    """Grade lab submissions and store results in lab_grades table."""
    # Check if lab manual exists
    lab_manual_path = course_folder / config['outputs']['lab_manual_html']
    if not lab_manual_path.exists():
        logging.warning(f"Lab manual not found at {lab_manual_path}")
        logging.info("Skipping lab grading. Process lab manual first with process_lab_manual.py")
        return

    # Load resources
    project_root = Path(__file__).resolve().parent
    manual_html = read_file(lab_manual_path)
    question_ref = extract_question_reference(manual_html)

    # Load generic prompt - prefer course folder, then project root
    generic_prompt_path = course_folder / config['grading']['generic_prompt']
    if not generic_prompt_path.exists():
        generic_prompt_path = project_root / config['grading']['generic_prompt']
    system_prompt = read_file(generic_prompt_path)

    # Connect to database
    db_path = course_folder / config['outputs']['database']
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    # Fetch submissions
    if override_scores:
        if sections:
            placeholders = ",".join("?" * len(sections))
            query = f"""
                SELECT s.id, s.student_id, s.html_content
                FROM submissions s
                JOIN students st ON s.student_id = st.id
                WHERE st.section IN ({placeholders})
            """
            cur.execute(query, sections)
        else:
            cur.execute("SELECT s.id, s.student_id, s.html_content FROM submissions s")
    else:
        if sections:
            placeholders = ",".join("?" * len(sections))
            query = f"""
                SELECT s.id, s.student_id, s.html_content
                FROM submissions s
                JOIN students st ON s.student_id = st.id
                LEFT JOIN lab_grades g ON s.student_id = g.student_id
                WHERE g.id IS NULL AND st.section IN ({placeholders})
            """
            cur.execute(query, sections)
        else:
            cur.execute("""
                SELECT s.id, s.student_id, s.html_content
                FROM submissions s
                LEFT JOIN lab_grades g ON s.student_id = g.student_id
                WHERE g.id IS NULL
            """)

    rows = cur.fetchall()
    logging.info(f"Grading {len(rows)} lab submissions")

    for sub_id, student_id, html_answer in rows:
        score = call_generic_grader(system_prompt, question_ref, html_answer, env_config)

        if score is None:
            logging.warning(f"Skipping submission {sub_id} (student {student_id}) – grading failed")
            continue

        if override_scores:
            cur.execute("DELETE FROM lab_grades WHERE student_id = ?", (student_id,))

        cur.execute(
            """
            INSERT INTO lab_grades (student_id, question_reference, score, grader_notes)
            VALUES (?, ?, ?, NULL)
            """,
            (student_id, question_ref, score),
        )
        conn.commit()
        logging.info(f"Lab graded: student_id={student_id}, score={score}")

    conn.close()


# ----------------------------------------------------------------------
# Post-Lab Grading Helper Functions
# ----------------------------------------------------------------------

def _store_postlab_grade(cur, conn, student_id: int, q_num: int, score: float, comment: str):
    """Helper to store post-lab grade in database using simplified UPDATE pattern."""
    # First, check if student row exists
    cur.execute(
        "SELECT id FROM postlab_grades WHERE student_id = ?",
        (student_id,)
    )
    exists = cur.fetchone()

    if not exists:
        # Create a new row for this student
        cur.execute(
            """
            INSERT INTO postlab_grades (student_id)
            VALUES (?)
            """,
            (student_id,)
        )

    # Update the appropriate columns based on question number
    if q_num == 1:
        cur.execute(
            """
            UPDATE postlab_grades
            SET q1_score = ?, q1_comment = ?, updated_at = CURRENT_TIMESTAMP
            WHERE student_id = ?
            """,
            (score, comment, student_id),
        )
    elif q_num == 2:
        cur.execute(
            """
            UPDATE postlab_grades
            SET q2_score = ?, q2_comment = ?, updated_at = CURRENT_TIMESTAMP
            WHERE student_id = ?
            """,
            (score, comment, student_id),
        )
    elif q_num == 3:
        cur.execute(
            """
            UPDATE postlab_grades
            SET q3_score = ?, q3_comment = ?, updated_at = CURRENT_TIMESTAMP
            WHERE student_id = ?
            """,
            (score, comment, student_id),
        )

    # Calculate and update total_score if all three questions have been graded
    cur.execute(
        """
        SELECT q1_score, q2_score, q3_score
        FROM postlab_grades
        WHERE student_id = ?
        """,
        (student_id,)
    )
    row = cur.fetchone()
    if row:
        q1_score, q2_score, q3_score = row
        # Only calculate total if all three scores are present (not None)
        if q1_score is not None and q2_score is not None and q3_score is not None:
            total_score = q1_score + q2_score + q3_score
            cur.execute(
                """
                UPDATE postlab_grades
                SET total_score = ?, updated_at = CURRENT_TIMESTAMP
                WHERE student_id = ?
                """,
                (total_score, student_id),
            )

    conn.commit()


def _grade_answer_item(item_data: dict, env_config: dict) -> dict:
    """
    Grade a single answer item (used for parallel processing).

    Args:
        item_data: Dict with keys: answer_id, student_id, question_id, question_text, answer_text, q_num, rubric_prompt
        env_config: Environment configuration dict

    Returns:
        Dict with keys: answer_id, student_id, q_num, result, error
    """
    try:
        answer_id = item_data['answer_id']
        student_id = item_data['student_id']
        question_text = item_data['question_text']
        answer_text = item_data['answer_text']
        q_num = item_data['q_num']
        rubric_prompt = item_data['rubric_prompt']

        # Grade with detailed rubric
        result = call_detailed_grader(rubric_prompt, question_text, answer_text, env_config)

        return {
            'answer_id': answer_id,
            'student_id': student_id,
            'q_num': q_num,
            'result': result,
            'error': None
        }
    except Exception as e:
        return {
            'answer_id': item_data.get('answer_id'),
            'student_id': item_data.get('student_id'),
            'q_num': item_data.get('q_num'),
            'result': None,
            'error': str(e)
        }


def _grade_postlab_individual_parallel(rows, rubrics, question_mapping, max_points, env_config, conn, cur):
    """Grade post-lab answers in parallel using thread pool."""

    # Prepare all items for parallel processing
    items_to_grade = []
    for answer_id, student_id, question_id, question_text, answer_text in rows:
        q_num = question_mapping.get(question_id)

        # Try fallback identification if question_id not in mapping
        if not q_num:
            q_num = identify_postlab_question(question_text, question_mapping)
            if q_num:
                logging.info(f"Identified question {q_num} for student {student_id} using text analysis (question_id {question_id})")
            else:
                logging.warning(f"Unknown question_id {question_id} for student {student_id}, skipping")
                continue

        q_key = f"q{q_num}"
        if q_key not in rubrics:
            logging.warning(f"No rubric for {q_key}, skipping")
            continue

        items_to_grade.append({
            'answer_id': answer_id,
            'student_id': student_id,
            'question_id': question_id,
            'question_text': question_text,
            'answer_text': answer_text,
            'q_num': q_num,
            'rubric_prompt': rubrics[q_key]
        })

    if not items_to_grade:
        return

    # Determine number of workers
    num_workers = min(env_config['parallel_workers'], len(items_to_grade))

    print(f"\n🔄 Parallel Processing: Grading {len(items_to_grade)} answers with {num_workers} workers")

    with ThreadPoolExecutor(max_workers=num_workers) as executor:
        # Submit all tasks
        futures = {executor.submit(_grade_answer_item, item, env_config): item for item in items_to_grade}

        graded_count = 0
        failed_count = 0

        # Process results as they complete
        for future in as_completed(futures):
            result_data = future.result()

            if result_data['error']:
                failed_count += 1
                print(f"❌ Failed: Student {result_data['student_id']}, Answer {result_data['answer_id']} - {result_data['error']}")
                continue

            if result_data['result'] is None:
                failed_count += 1
                print(f"❌ Failed: Student {result_data['student_id']}, Q{result_data['q_num']} - No result returned")
                continue

            # Store the result
            student_id = result_data['student_id']
            q_num = result_data['q_num']
            score = result_data['result'].get("score", 0)
            comment = result_data['result'].get("comment", "")
            q_key = f"q{q_num}"
            max_pts = max_points[q_key]

            _store_postlab_grade(cur, conn, student_id, q_num, score, comment)
            print(f"✅ Graded: Student {student_id} - Q{q_num} = {score}/{max_pts} pts")
            graded_count += 1

    print(f"\n📊 Parallel Grading Complete: {graded_count} graded, {failed_count} failed\n")


def _grade_postlab_individual(rows, rubrics, question_mapping, max_points, env_config, conn, cur):
    """Grade post-lab answers one by one (individual mode)."""
    for answer_id, student_id, question_id, question_text, answer_text in rows:
        q_num = question_mapping.get(question_id)

        # Try fallback identification if question_id not in mapping
        if not q_num:
            q_num = identify_postlab_question(question_text, question_mapping)
            if q_num:
                logging.info(f"Identified question {q_num} for student {student_id} using text analysis (question_id {question_id})")
            else:
                logging.warning(f"Unknown question_id {question_id} for student {student_id}, skipping")
                continue

        q_key = f"q{q_num}"
        if q_key not in rubrics:
            logging.warning(f"No rubric for {q_key}, skipping")
            continue

        # Grade with detailed rubric
        result = call_detailed_grader(rubrics[q_key], question_text, answer_text, env_config)

        if result is None:
            logging.warning(f"Skipping answer {answer_id} (student {student_id}, Q{q_num}) – grading failed")
            continue

        score = result.get("score", 0)
        comment = result.get("comment", "")
        max_pts = max_points[q_key]

        # Store grade
        _store_postlab_grade(cur, conn, student_id, q_num, score, comment)
        logging.info(f"Post-lab Q{q_num} graded: student_id={student_id}, score={score}/{max_pts}, comment='{comment[:50]}...'")


def _call_batch_grader_parallel(batch_list: List[List[dict]], env_config: dict) -> List[List[Optional[dict]]]:
    """
    Process multiple batches in parallel using thread pool.

    Args:
        batch_list: List of batches, where each batch is a list of items to grade
        env_config: Environment configuration dict

    Returns:
        List of results lists, corresponding to each batch in the same order
    """
    if not batch_list:
        return []

    if not env_config['parallel_enabled'] or len(batch_list) == 1:
        # Fall back to sequential processing
        return [call_batch_grader(batch, env_config) for batch in batch_list]

    results_list = [None] * len(batch_list)
    results_lock = Lock()

    def process_batch_wrapper(batch_with_index):
        """Wrapper to process a single batch and store result with index."""
        batch_idx, batch = batch_with_index
        batch_results = call_batch_grader(batch, env_config)

        with results_lock:
            results_list[batch_idx] = batch_results

        return batch_idx, batch_results

    num_workers = min(env_config['parallel_workers'], len(batch_list))
    print(f"\n🔄 Parallel Batch Processing: Submitting {len(batch_list)} batches to {num_workers} workers")

    with ThreadPoolExecutor(max_workers=num_workers) as executor:
        # Create list of (index, batch) tuples
        batch_with_indices = list(enumerate(batch_list))

        # Submit all batches
        futures = {
            executor.submit(process_batch_wrapper, item): item[0]
            for item in batch_with_indices
        }

        completed = 0
        failed = 0

        # Process results as they complete
        for future in as_completed(futures):
            batch_idx = futures[future]
            try:
                idx, batch_results = future.result()
                successful_count = sum(1 for r in batch_results if r is not None)
                total_count = len(batch_results)
                print(f"  ✅ Batch {idx+1} completed: {successful_count}/{total_count} results")
                completed += 1
            except Exception as e:
                print(f"  ❌ Batch {batch_idx+1} failed: {e}")
                failed += 1

    print(f"📊 Parallel Batch Processing Complete: {completed} batches succeeded, {failed} failed\n")

    return results_list


def _grade_postlab_batch(rows, rubrics, question_mapping, max_points, env_config, conn, cur):
    """Grade post-lab answers in batches for efficiency with optional parallel processing."""
    # Estimate tokens per item (rough approximation: 4 chars = 1 token)
    max_batch_tokens = int(env_config['grader_max_tokens'] * env_config['aggregator_limit'])

    # Collect all batches first for parallel processing
    all_batches = []
    all_batch_metadata = []

    batch = []
    batch_metadata = []
    current_batch_size = 0

    # First pass: collect all batches
    for answer_id, student_id, question_id, question_text, answer_text in rows:
        q_num = question_mapping.get(question_id)

        # Try fallback identification if question_id not in mapping
        if not q_num:
            q_num = identify_postlab_question(question_text, question_mapping)
            if q_num:
                logging.info(f"Identified question {q_num} for student {student_id} using text analysis (question_id {question_id})")
            else:
                logging.warning(f"Unknown question_id {question_id} for student {student_id}, skipping")
                continue

        q_key = f"q{q_num}"
        if q_key not in rubrics:
            logging.warning(f"No rubric for {q_key}, skipping")
            continue

        # Estimate size of this item
        item_text = rubrics[q_key] + question_text + answer_text
        item_tokens = len(item_text) // 4  # Rough estimate

        # If adding this would exceed limit, save current batch and start new one
        if batch and (current_batch_size + item_tokens > max_batch_tokens):
            all_batches.append(batch)
            all_batch_metadata.append(batch_metadata)
            batch = []
            batch_metadata = []
            current_batch_size = 0

        # Add to batch
        batch.append({
            'rubric_prompt': rubrics[q_key],
            'question': question_text,
            'answer': answer_text,
            'student_id': student_id,
            'q_num': q_num,
        })
        batch_metadata.append({
            'answer_id': answer_id,
            'student_id': student_id,
            'question_id': question_id,
            'q_num': q_num,
        })
        current_batch_size += item_tokens

    # Don't forget the last batch
    if batch:
        all_batches.append(batch)
        all_batch_metadata.append(batch_metadata)

    # Process all batches (sequentially or in parallel)
    if not all_batches:
        return

    print(f"\n📦 Total batches to process: {len(all_batches)}")
    if env_config['parallel_enabled'] and len(all_batches) > 1:
        print(f"🔄 Using parallel processing with {env_config['parallel_workers']} workers")
        batch_results_list = _call_batch_grader_parallel(all_batches, env_config)
    else:
        print("⏳ Using sequential batch processing")
        batch_results_list = [call_batch_grader(batch, env_config) for batch in all_batches]

    # Process results from all batches
    for batch_idx, (batch_results, batch_meta) in enumerate(zip(batch_results_list, all_batch_metadata)):
        print(f"\n📋 Processing results from batch {batch_idx+1}/{len(all_batches)}...")

        successful = 0
        failed = 0

        for result_idx, (result, metadata) in enumerate(zip(batch_results, batch_meta)):
            answer_id = metadata['answer_id']
            student_id = metadata['student_id']
            q_num = metadata['q_num']

            if result is None:
                print(f"❌ FAILED (batch {batch_idx+1}, position {result_idx+1}): Answer {answer_id} - Student {student_id}, Q{q_num} – No result returned from grader")
                failed += 1
                continue

            score = result.get("score", 0)
            comment = result.get("comment", "")

            # Store grade
            _store_postlab_grade(cur, conn, student_id, q_num, score, comment)

            q_key = f"q{q_num}"
            max_pts = max_points[q_key]
            print(f"✅ GRADED (batch {batch_idx+1}, position {result_idx+1}): Student {student_id} - Q{q_num} = {score}/{max_pts} pts")
            successful += 1

        print(f"📊 Batch {batch_idx+1} Summary: {successful} graded, {failed} failed")


# ----------------------------------------------------------------------
# Post-Lab Grading
# ----------------------------------------------------------------------

def grade_postlab_answers(
    course_folder: Path,
    config: dict,
    env_config: dict,
    sections: Optional[List[int]] = None,
    override_scores: bool = False
) -> None:
    """Grade post-lab quiz answers using detailed rubrics."""
    project_root = Path(__file__).resolve().parent

    # Connect to database
    db_path = course_folder / config['outputs']['database']
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    # Load rubrics - prefer course folder, then project root
    rubrics = {}
    for q_key, rubric_file in config['grading']['rubrics'].items():
        # Try course folder first
        rubric_path = course_folder / rubric_file
        if not rubric_path.exists():
            # Fall back to project root
            rubric_path = project_root / rubric_file

        if rubric_path.exists():
            rubrics[q_key] = read_file(rubric_path)
        else:
            logging.warning(f"Rubric not found: {rubric_path}")

    # Get question mapping from DB
    question_mapping = get_question_mapping_from_db(conn)
    if not question_mapping:
        logging.error("Failed to load question mapping from database. Ensure setup1.py has been run with the updated schema.")
        conn.close()
        return

    max_points = config['grading']['max_points']

    # Helper to get ID for a specific question number
    def get_id_for_num(num):
        for qid, qnum in question_mapping.items():
            if qnum == num:
                return qid
        return None

    q1_id = get_id_for_num(1)
    q2_id = get_id_for_num(2)
    q3_id = get_id_for_num(3)

    # Fetch answers
    if override_scores:
        if sections:
            placeholders = ",".join("?" * len(sections))
            query = f"""
                SELECT a.id, a.student_id, a.question_id, q.question_text, a.answer_text
                FROM postlab_answers a
                JOIN postlab_questions q ON a.question_id = q.id
                JOIN students st ON a.student_id = st.id
                WHERE st.section IN ({placeholders})
            """
            cur.execute(query, sections)
        else:
            cur.execute("""
                SELECT a.id, a.student_id, a.question_id, q.question_text, a.answer_text
                FROM postlab_answers a
                JOIN postlab_questions q ON a.question_id = q.id
            """)
    else:
        # Build dynamic exclusion clause based on available questions
        exclusion_clauses = []
        if q1_id:
            exclusion_clauses.append(f"(a.question_id = {q1_id} AND g.q1_score IS NOT NULL)")
        if q2_id:
            exclusion_clauses.append(f"(a.question_id = {q2_id} AND g.q2_score IS NOT NULL)")
        if q3_id:
            exclusion_clauses.append(f"(a.question_id = {q3_id} AND g.q3_score IS NOT NULL)")
        
        exclusion_sql = " OR ".join(exclusion_clauses) if exclusion_clauses else "0"

        if sections:
            placeholders = ",".join("?" * len(sections))
            query = f"""
                SELECT a.id, a.student_id, a.question_id, q.question_text, a.answer_text
                FROM postlab_answers a
                JOIN postlab_questions q ON a.question_id = q.id
                JOIN students st ON a.student_id = st.id
                WHERE NOT EXISTS (
                    SELECT 1 FROM postlab_grades g
                    WHERE g.student_id = a.student_id
                    AND ({exclusion_sql})
                )
                AND st.section IN ({placeholders})
            """
            cur.execute(query, sections)
        else:
            query = f"""
                SELECT a.id, a.student_id, a.question_id, q.question_text, a.answer_text
                FROM postlab_answers a
                JOIN postlab_questions q ON a.question_id = q.id
                WHERE NOT EXISTS (
                    SELECT 1 FROM postlab_grades g
                    WHERE g.student_id = a.student_id
                    AND ({exclusion_sql})
                )
            """
            cur.execute(query)

    rows = cur.fetchall()
    logging.info(f"Grading {len(rows)} post-lab answers")

    # Choose grading mode based on aggregator and parallel settings
    if env_config['aggregator']:
        # Batch grading mode (with optional parallel batch processing)
        parallel_status = "enabled" if env_config['parallel_enabled'] else "disabled"
        logging.info(f"Using batch grading mode (AGGREGATOR=true, limit={env_config['aggregator_limit']}, parallel={parallel_status})")
        _grade_postlab_batch(rows, rubrics, question_mapping, max_points, env_config, conn, cur)
    else:
        # Individual grading mode (with optional parallel processing)
        if env_config['parallel_enabled']:
            logging.info(f"Using parallel individual grading mode (workers={env_config['parallel_workers']})")
            _grade_postlab_individual_parallel(rows, rubrics, question_mapping, max_points, env_config, conn, cur)
        else:
            logging.info("Using sequential individual grading mode")
            _grade_postlab_individual(rows, rubrics, question_mapping, max_points, env_config, conn, cur)

    conn.close()


# ----------------------------------------------------------------------
# CLI Entry Point
# ----------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(
        description="Grade lab submissions and post-lab quiz answers.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # Grade all sections defined in main.yaml (default)
  python grade2.py --input "Courses/Newton's Laws"

  # Grade only specific sections
  python grade2.py --input "Courses/Newton's Laws" --sections 1123 2234

  # Grade only post-labs (all sections in main.yaml)
  python grade2.py --input "Courses/Newton's Laws" --only-postlabs

  # Grade specific sections, override existing grades
  python grade2.py --input "Courses/Newton's Laws" --sections 1123 --override-scores
        """
    )
    parser.add_argument(
        "--input",
        required=True,
        type=str,
        help="Path to the course folder containing main.yaml"
    )
    parser.add_argument(
        "--sections",
        type=int,
        nargs="*",
        default=None,
        help="Section IDs to grade (space-separated). If not provided, grades all sections specified in main.yaml."
    )
    parser.add_argument(
        "--all-sections",
        action="store_true",
        help="Grade all sections defined in main.yaml"
    )
    parser.add_argument(
        "--only-labs",
        action="store_true",
        help="Grade only lab submissions (skip post-labs)"
    )
    parser.add_argument(
        "--only-postlabs",
        action="store_true",
        help="Grade only post-lab quizzes (skip labs)"
    )
    parser.add_argument(
        "--override-scores",
        action="store_true",
        help="Re-grade already graded submissions"
    )
    parser.add_argument(
        "--process-lab-manual",
        action="store_true",
        help="Process lab manual PDF with OCR before grading"
    )
    parser.add_argument(
        "--process-submissions",
        action="store_true",
        help="Process submission files with OCR before grading"
    )

    args = parser.parse_args()

    # Resolve course folder
    course_folder = Path(args.input).resolve()

    if not course_folder.exists() or not course_folder.is_dir():
        print(f"ERROR: Invalid course folder: {course_folder}")
        sys.exit(1)

    try:
        # Load configuration
        config = load_config(course_folder)
        env_config = setup_environment(course_folder, config)

        # Handle section selection
        sections = None
        if args.sections is not None:
            # Grade specific sections provided via command line
            sections = args.sections if args.sections else None
        else:
            # Grade all sections defined in main.yaml (default behavior)
            # Check both 'grading.sections' and 'course.sections' for backward compatibility
            if 'grading' in config and 'sections' in config['grading'] and config['grading']['sections']:
                sections = config['grading']['sections']
            elif 'course' in config and 'sections' in config['course'] and config['course']['sections']:
                sections = config['course']['sections']

        # --all-sections is now redundant with default behavior, but kept for backward compatibility
        if args.all_sections:
            logging.debug("--all-sections flag has no effect; all sections are graded by default")

        # Setup logging
        log_path = course_folder / config['outputs']['log_file']
        logging.basicConfig(
            level=logging.INFO,
            format="%(asctime)s %(levelname)s %(message)s",
            handlers=[
                logging.FileHandler(log_path, mode="a", encoding="utf-8"),
                logging.StreamHandler(sys.stdout),
            ],
        )

        logging.info("="*60)
        logging.info(f"Grading: {config['course']['name']}")
        logging.info(f"Course folder: {course_folder}")
        if sections:
            logging.info(f"Sections: {sections}")
        if args.override_scores:
            logging.info("Mode: Override (re-grading)")
        logging.info("="*60)

        # Step 1: Process lab manual if requested
        if args.process_lab_manual:
            logging.info("Step 1: Processing lab manual with OCR...")
            process_lab_manual(course_folder, config, env_config)
            logging.info("Lab manual processing completed.\n")

        # Step 2: Process submissions if requested
        if args.process_submissions:
            logging.info("Step 2: Processing submissions with OCR...")
            process_submissions_folder(course_folder, config, env_config)
            logging.info("Submissions processing completed.\n")

        # Determine what to grade
        grade_labs = not args.only_postlabs
        grade_postlabs = not args.only_labs

        if grade_labs:
            logging.info("Starting lab grading...")
            grade_lab_submissions(course_folder, config, env_config, sections, args.override_scores)
            logging.info("Lab grading completed.\n")
        else:
            logging.info("Skipping lab grading (--only-postlabs specified).\n")

        if grade_postlabs:
            logging.info("Starting post-lab grading...")
            grade_postlab_answers(course_folder, config, env_config, sections, args.override_scores)
            logging.info("Post-lab grading completed.")
        else:
            logging.info("Skipping post-lab grading (--only-labs specified).")

        logging.info("="*60)
        logging.info("Grading completed successfully!")
        logging.info("="*60)

    except Exception as e:
        logging.error(f"Grading failed: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()
