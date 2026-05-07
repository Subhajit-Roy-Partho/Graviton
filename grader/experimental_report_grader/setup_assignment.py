#!/usr/bin/env python3
"""
Course2/setup.py

Setup script for Course2 Assignment 1.
- Initializes SQLite database (course2.db) with new schema.
- Loads rubrics from main.yaml.
- Extracts text from student submissions (PDFs) page-by-page.
- Segregates submissions into sections based on rubric headers.
- Extracts images and maps them to sections based on page numbers.
"""

import sqlite3
import subprocess
import re
import sys
import logging
import shutil
from pathlib import Path
from typing import List, Dict, Optional, Tuple

import argparse
import os
from dotenv import load_dotenv
from canvasapi import Canvas
import requests
import json
import base64
import csv

try:
    import yaml
except ImportError:
    print("ERROR: PyYAML is required. Install with: pip install pyyaml")
    sys.exit(1)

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

    root_env = Path(__file__).resolve().parent.parent / ".env"
    parse_env_file(root_env)
    
    return env_vars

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

def init_database(db_path: Path):
    """Initialize the SQLite database with the new schema."""
    if db_path.exists():
        logging.info(f"Database already exists at {db_path}")
    
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    # Create tables
    cur.executescript("""
    DROP TABLE IF EXISTS evaluations;
    DROP TABLE IF EXISTS submission_images;
    DROP TABLE IF EXISTS submission_sections;
    DROP TABLE IF EXISTS submissions;
    DROP TABLE IF EXISTS rubric_items;
    DROP TABLE IF EXISTS rubrics; -- Old table

    CREATE TABLE rubric_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        section_name TEXT NOT NULL,
        subsection_name TEXT,
        instruction TEXT,
        max_points REAL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE submissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id TEXT,
        filename TEXT NOT NULL UNIQUE,
        full_text TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE submission_sections (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        submission_id INTEGER NOT NULL,
        section_name TEXT NOT NULL,
        content TEXT NOT NULL,
        start_page INTEGER,
        end_page INTEGER,
        FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
    );

    CREATE TABLE submission_images (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        submission_id INTEGER NOT NULL,
        section_id INTEGER, -- Nullable, linked to submission_sections
        image_path TEXT NOT NULL,
        page_number INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE,
        FOREIGN KEY (section_id) REFERENCES submission_sections(id) ON DELETE SET NULL
    );

    CREATE TABLE evaluations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        submission_section_id INTEGER NOT NULL,
        score REAL,
        comment TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (submission_section_id) REFERENCES submission_sections(id) ON DELETE CASCADE
    );
    """)
    conn.commit()
    conn.close()
    logging.info("Database initialized with new schema.")

def download_submissions(config: dict, output_dir: Path, overwrite: bool = False, student_ids: List[str] = None):
    """Download submissions from Canvas."""
    # Load env
    env_path = Path(__file__).resolve().parent.parent / ".env"
    load_dotenv(env_path)
    
    api_url = os.getenv('CANVAS_BASE_URL', 'https://your-institution.instructure.com')
    api_key = os.getenv('CANVAS_API_TOKEN')
    
    if not api_key:
        logging.warning("CANVAS_API_TOKEN not found in .env. Skipping download.")
        return

    if 'canvas' not in config:
        logging.warning("No 'canvas' section in config. Skipping download.")
        return

    course_id = config['canvas'].get('course_id')
    assignment_id = config['canvas'].get('assignment_id')

    if not course_id or not assignment_id:
        logging.warning("Missing course_id or assignment_id in config. Skipping download.")
        return

    logging.info(f"Connecting to Canvas (Course: {course_id}, Assignment: {assignment_id})...")
    
    try:
        canvas = Canvas(api_url, api_key)
        course = canvas.get_course(course_id)
        assignment = course.get_assignment(assignment_id)
    except Exception as e:
        logging.error(f"Failed to connect to Canvas: {e}")
        return

    logging.info(f"Downloading submissions for: {assignment.name}")
    output_dir.mkdir(parents=True, exist_ok=True)
    
    logging.info(f"Downloading submissions for: {assignment.name}")
    output_dir.mkdir(parents=True, exist_ok=True)
    
    if student_ids:
        logging.info(f"Filtering by {len(student_ids)} student IDs.")
        # canvasapi get_submissions accepts user_ids argument
        submissions = assignment.get_submissions(user_ids=student_ids)
    else:
        submissions = assignment.get_submissions()

    count = 0
    
    for submission in submissions:
        student_id = str(submission.user_id)
        
        if student_ids and student_id not in student_ids:
            logging.debug(f"Skipping student {student_id} (not in list)")
            continue

        if not hasattr(submission, 'attachments'):
            continue

        student_dir = output_dir / student_id
        student_dir.mkdir(exist_ok=True)

        for attachment in submission.attachments:
            if hasattr(attachment, 'filename'):
                filename = attachment.filename
            else:
                continue
                
            filepath = student_dir / filename
            
            if filepath.exists() and not overwrite:
                logging.debug(f"Skipping existing file: {filepath}")
                continue
                
            try:
                response = requests.get(attachment.url)
                if response.status_code == 200:
                    with open(filepath, 'wb') as f:
                        f.write(response.content)
                    logging.info(f"Downloaded: {filepath}")
                    count += 1
                else:
                    logging.error(f"Failed to download {filename}: Status {response.status_code}")
            except Exception as e:
                logging.error(f"Error downloading {filename}: {e}")
                
    logging.info(f"Download complete. {count} new files downloaded.")

def extract_text_pages_from_pdf(pdf_path: Path) -> List[Tuple[int, str]]:
    """
    Extract text from PDF page by page.
    Returns a list of (page_number, text_content) tuples.
    Page numbers are 1-based.
    """
    pages = []
    try:
        # Get number of pages first
        # pdfinfo is part of poppler-utils
        result = subprocess.run(['/usr/bin/pdfinfo', str(pdf_path)], capture_output=True, text=True)
        num_pages = 0
        for line in result.stdout.splitlines():
            if "Pages:" in line:
                num_pages = int(line.split(":")[1].strip())
                break
        
        if num_pages == 0:
            # Fallback if pdfinfo fails or returns 0, try to read all at once to check if valid
            # But we need pages. Let's assume at least 1 and try reading until failure?
            # Or just use pdftotext with -f and -l
            pass

        for i in range(1, num_pages + 1):
            # Extract text for specific page
            res = subprocess.run(
                ['/usr/bin/pdftotext', '-layout', '-f', str(i), '-l', str(i), str(pdf_path), '-'],
                capture_output=True,
                text=False, # bytes
                check=True
            )
            text = res.stdout.decode('utf-8', errors='replace')
            # Clean zero-width spaces and other potential artifacts
            text = text.replace('\u200b', '')
            pages.append((i, text))
            
    except (subprocess.CalledProcessError, ValueError) as e:
        logging.error(f"Failed to extract text pages from {pdf_path}: {e}")
        # Fallback: extract all text as page 1 if page extraction fails
        try:
             res = subprocess.run(
                ['/usr/bin/pdftotext', '-layout', str(pdf_path), '-'],
                capture_output=True,
                text=False,
                check=True
            )
             text = res.stdout.decode('utf-8', errors='replace')
             text = text.replace('\u200b', '')
             pages.append((1, text))
        except subprocess.CalledProcessError:
             pass

    except FileNotFoundError:
        logging.error("pdftotext or pdfinfo command not found. Please install poppler-utils.")
        sys.exit(1)
        
    return pages

def extract_images_from_pdf(pdf_path: Path, output_dir: Path) -> List[Path]:
    """Extract images from PDF using pdfimages."""
    if not output_dir.exists():
        output_dir.mkdir(parents=True)
    
    image_paths = []
    try:
        root_name = output_dir / "img"
        # Use -p to include page numbers in filenames: img-ppp-iii.png
        # Use -png to output PNG directly
        subprocess.run(
            ['/usr/bin/pdfimages', '-png', '-p', str(pdf_path), str(root_name)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL
        )
        
        for img in sorted(output_dir.glob("img-*")):
            if img.suffix.lower() in ['.png', '.jpg', '.jpeg']:
                image_paths.append(img)
            
    except subprocess.CalledProcessError as e:
        logging.error(f"Failed to extract images from {pdf_path}: {e}")
    except FileNotFoundError:
        logging.error("pdfimages command not found. Please install poppler-utils.")
    
    return sorted(image_paths)

def load_rubrics_from_config(config: dict, conn: sqlite3.Connection):
    """Load rubrics from config dict into database."""
    cur = conn.cursor()
    cur.execute("DELETE FROM rubric_items")
    
    rubrics = config.get('rubrics', [])
    for r in rubrics:
        section_name = r.get('name')
        # Check if it has subsections
        subsections = r.get('subsections', [])
        if subsections:
            for sub in subsections:
                cur.execute(
                    """INSERT INTO rubric_items 
                       (section_name, subsection_name, instruction, max_points) 
                       VALUES (?, ?, ?, ?)""",
                    (section_name, sub.get('name'), sub.get('instruction'), sub.get('max_points'))
                )
        else:
            # No subsections, just main section
            cur.execute(
                """INSERT INTO rubric_items 
                   (section_name, subsection_name, instruction, max_points) 
                   VALUES (?, ?, ?, ?)""",
                (section_name, None, r.get('instruction'), r.get('max_points'))
            )
    conn.commit()
    logging.info("Rubrics loaded from configuration.")

def parse_submission_sections(pages: List[Tuple[int, str]], section_names: List[str], env_config: dict = None) -> List[Dict]:
    """
    Parse submission text into sections based on rubric section names.
    Uses page information to track where sections start and end.
    """
    full_text = "\n".join([p[1] for p in pages])
    
    # We need to find where each section starts in the full text
    # And map that back to page numbers.
    
    # Create a map of character index to page number
    char_to_page = []
    current_idx = 0
    for page_num, content in pages:
        length = len(content) + 1 # +1 for newline join
        char_to_page.append((current_idx, length, page_num))
        current_idx += length
        
    def get_page_for_index(idx: int) -> int:
        for start, length, page in char_to_page:
            if start <= idx < start + length:
                return page
        return char_to_page[-1][2] if char_to_page else 1

    sections = []
    sorted_names = sorted(section_names, key=len, reverse=True)
    escaped_names = [re.escape(name) for name in sorted_names]
    pattern_str = r'(?:^|\n)\s*(' + '|'.join(escaped_names) + r')\s*(?::)?\s*(?=\n|$)'
    header_pattern = re.compile(pattern_str, re.IGNORECASE)
    
    matches = list(header_pattern.finditer(full_text))
    
    if not matches:
        return [{'section_name': 'Uncategorized', 'content': full_text, 'start_page': 1, 'end_page': pages[-1][0] if pages else 1}]

    for i, match in enumerate(matches):
        found_name = match.group(1)
        canonical_name = next((name for name in section_names if name.lower() == found_name.lower()), found_name)
        
        start_idx = match.end()
        end_idx = matches[i+1].start() if i + 1 < len(matches) else len(full_text)
        
        content = full_text[start_idx:end_idx].strip()
        start_page = get_page_for_index(match.start()) # Header start
        end_page = get_page_for_index(end_idx - 1) # Content end
        
        sections.append({
            'section_name': canonical_name,
            'content': content,
            'start_page': start_page,
            'end_page': end_page
        })
        
    # Check if we found all sections. If not, and we have env_config, try LLM fallback.
    # We only trigger fallback if we found FEWER sections than expected, or if we have "Uncategorized" (which shouldn't happen if matches were found, but check logic).
    # Actually, if matches is empty, we returned Uncategorized above.
    
    if len(sections) != len(section_names) and env_config:
        logging.info(f"Regex found {len(sections)} sections, expected {len(section_names)}. Triggering LLM fallback.")
        
        system_prompt = """You are a document parser. 
Your task is to split the provided student submission text into specific sections.
The required sections are: {sections_list}
Return the result strictly as a JSON object with the following structure:
{{
  "sections": [
    {{
      "name": "<section_name>",
      "content": "<exact_content_from_text>"
    }},
    ...
  ]
}}
Ensure all required sections are present. If a section is missing in the text, provide an empty string for content.
Do not hallucinate content. Only extract what is in the text.
""".format(sections_list=", ".join(section_names))

        user_prompt = f"TEXT:\n{full_text}\n\nPlease split this text into the required sections."
        
        llm_result = call_llm(user_prompt, [], system_prompt, env_config)
        
        if llm_result and 'sections' in llm_result:
            llm_sections = llm_result['sections']
            new_sections = []
            
            for item in llm_sections:
                name = item.get('name')
                content = item.get('content', '').strip()
                
                # Try to find content in full_text to get page numbers
                # This is tricky if content is slightly modified or if it appears multiple times.
                # We'll do a best effort search.
                
                start_page = 1
                end_page = pages[-1][0] if pages else 1
                
                if content:
                    idx = full_text.find(content)
                    if idx != -1:
                        start_page = get_page_for_index(idx)
                        end_page = get_page_for_index(idx + len(content))
                
                new_sections.append({
                    'section_name': name,
                    'content': content,
                    'start_page': start_page,
                    'end_page': end_page
                })
            
            # If LLM returned sections, use them
            if new_sections:
                logging.info("LLM successfully parsed sections.")
                return new_sections
            else:
                logging.warning("LLM returned no sections.")
        else:
            logging.warning("LLM fallback failed.")

    return sections

def convert_docx_to_pdf(docx_path: Path):
    """Convert docx to pdf using libreoffice."""
    try:
        # libreoffice places the output in --outdir. 
        # If outdir is same as source, it creates .pdf there.
        subprocess.run(
            ['libreoffice', '--headless', '--convert-to', 'pdf', str(docx_path), '--outdir', str(docx_path.parent)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL
        )
        logging.info(f"Converted {docx_path.name} to PDF")
    except subprocess.CalledProcessError as e:
        logging.error(f"Failed to convert {docx_path}: {e}")
    except FileNotFoundError:
        logging.error("libreoffice command not found. Cannot convert docx.")

import concurrent.futures

def process_student(student_dir: Path, images_base_dir: Path, section_names: List[str], ass_dir: Path, env_config: dict = None) -> Optional[Dict]:
    """
    Process a single student's submission.
    Returns a dictionary with extracted data or None if no PDF found.
    """
    student_id = student_dir.name
    
    # Convert DOCX to PDF first
    for docx_file in student_dir.glob("*.docx"):
        pdf_path = docx_file.with_suffix(".pdf")
        if not pdf_path.exists():
            convert_docx_to_pdf(docx_file)
    
    # Find PDF files
    pdf_files = list(student_dir.glob("*.pdf"))
    if not pdf_files:
        return None
        
    # Process the first PDF found (assuming one submission per student for now)
    # If multiple, we might want to process all, but the DB schema links student_id to submission.
    # The current schema allows multiple submissions per student (id is PK).
    # Let's process all PDFs.
    
    results = []
    
    for pdf_file in pdf_files:
        logging.info(f"  Processing: {pdf_file.name} (Student: {student_id})")
        
        # Extract text pages
        pages = extract_text_pages_from_pdf(pdf_file)
        full_text = "\n".join([p[1] for p in pages])
        
        # Parse sections
        parsed_sections = parse_submission_sections(pages, section_names, env_config)
        
        # Extract Images
        # Use student_id in path to avoid collisions
        submission_images_dir = images_base_dir / student_id / pdf_file.stem
        if submission_images_dir.exists():
            shutil.rmtree(submission_images_dir)
        
        images = extract_images_from_pdf(pdf_file, submission_images_dir)
        
        image_data = []
        for img_path in images:
            rel_path = img_path.relative_to(ass_dir)
            page_num = None
            try:
                parts = img_path.stem.split('-')
                if len(parts) >= 3:
                    page_num = int(parts[-2])
            except ValueError:
                pass
            
            image_data.append({
                'path': str(rel_path),
                'page_number': page_num
            })
            
        results.append({
            'student_id': student_id,
            'filename': pdf_file.name,
            'full_text': full_text,
            'sections': parsed_sections,
            'images': image_data
        })
        
    return results

def main():
    parser = argparse.ArgumentParser(description="Setup Course2 Assignment.")
    parser.add_argument("--input", default="Ass1", help="Input assignment folder (default: Ass1)")
    parser.add_argument("--overwrite", action="store_true", help="Overwrite existing submissions")
    parser.add_argument("--workers", type=int, default=os.cpu_count(), help="Number of worker processes")
    parser.add_argument("--studentID", help="CSV file with student IDs (column name 'ID')")
    args = parser.parse_args()

    base_dir = Path(__file__).resolve().parent
    ass_dir = base_dir / args.input
    
    if not ass_dir.exists():
        logging.error(f"Directory not found: {ass_dir}")
        sys.exit(1)
        
    config = load_config(ass_dir)
    logging.info(f"Loaded config for {ass_dir.name}")
    
    # Load Env
    env_config = load_env(ass_dir)

    # Parse Student IDs if provided
    student_ids = None
    if args.studentID:
        csv_path = Path(args.studentID)
        if not csv_path.exists():
             logging.error(f"CSV file not found: {csv_path}")
             sys.exit(1)
        
        student_ids = []
        try:
            with open(csv_path, 'r', encoding='utf-8-sig') as f:
                reader = csv.DictReader(f)
                for row in reader:
                    if 'ID' in row and row['ID']:
                        student_ids.append(row['ID'].strip())
        except Exception as e:
            logging.error(f"Failed to read CSV: {e}")
            sys.exit(1)
            
        if not student_ids:
            logging.warning("No student IDs found in CSV.")

    # Download Submissions
    submissions_dir = ass_dir / "submissions"
    download_submissions(config, submissions_dir, args.overwrite, student_ids)
    
    db_path = ass_dir / "course2.db"
    init_database(db_path)
    
    conn = sqlite3.connect(db_path)
    
    # Load Rubrics
    load_rubrics_from_config(config, conn)
    
    # Get distinct section names for parsing
    cur = conn.cursor()
    cur.execute("SELECT DISTINCT section_name FROM rubric_items")
    section_names = [row[0] for row in cur.fetchall()]
    conn.close() # Close connection before forking/threading if needed, but we reopen for writing.
    
    # Process Submissions
    images_base_dir = ass_dir / "images"
    
    if submissions_dir.exists():
        logging.info(f"Processing submissions in: {submissions_dir}")
        
        student_dirs = [d for d in submissions_dir.iterdir() if d.is_dir()]
        
        if student_ids:
            student_dirs = [d for d in student_dirs if d.name in student_ids]
            logging.info(f"Filtering processing to {len(student_dirs)} students.")
        
        logging.info(f"Found {len(student_dirs)} student directories. utilizing {args.workers} workers.")
        
        all_results = []
        with concurrent.futures.ProcessPoolExecutor(max_workers=args.workers) as executor:
            future_to_student = {
                executor.submit(process_student, s_dir, images_base_dir, section_names, ass_dir, env_config): s_dir 
                for s_dir in student_dirs
            }
            
            for future in concurrent.futures.as_completed(future_to_student):
                s_dir = future_to_student[future]
                try:
                    data = future.result()
                    if data:
                        all_results.extend(data)
                except Exception as exc:
                    logging.error(f"Student {s_dir.name} generated an exception: {exc}")

        # Write to DB sequentially
        logging.info("Writing results to database...")
        conn = sqlite3.connect(db_path)
        cur = conn.cursor()
        
        for res in all_results:
            student_id = res['student_id']
            filename = res['filename']
            full_text = res['full_text']
            
            # Insert submission
            try:
                cur.execute(
                    "INSERT INTO submissions (student_id, filename, full_text) VALUES (?, ?, ?)",
                    (student_id, filename, full_text)
                )
                submission_id = cur.lastrowid
            except sqlite3.IntegrityError:
                cur.execute("SELECT id FROM submissions WHERE filename = ?", (filename,))
                submission_id = cur.fetchone()[0]
                cur.execute("UPDATE submissions SET full_text = ?, student_id = ? WHERE id = ?", (full_text, student_id, submission_id))
                cur.execute("DELETE FROM submission_sections WHERE submission_id = ?", (submission_id,))
                cur.execute("DELETE FROM submission_images WHERE submission_id = ?", (submission_id,))

            # Insert sections
            section_map = []
            for section in res['sections']:
                cur.execute(
                    """INSERT INTO submission_sections 
                       (submission_id, section_name, content, start_page, end_page) 
                       VALUES (?, ?, ?, ?, ?)""",
                    (submission_id, section['section_name'], section['content'], section['start_page'], section['end_page'])
                )
                section_map.append({
                    'id': cur.lastrowid,
                    'start': section['start_page'],
                    'end': section['end_page']
                })
            
            # Insert Images
            for img in res['images']:
                page_num = img['page_number']
                section_id = None
                if page_num:
                    for sec in section_map:
                        if sec['start'] <= page_num <= sec['end']:
                            section_id = sec['id']
                            break
                
                cur.execute(
                    "INSERT INTO submission_images (submission_id, section_id, image_path, page_number) VALUES (?, ?, ?, ?)",
                    (submission_id, section_id, img['path'], page_num)
                )
                
        conn.commit()
        conn.close()
        logging.info("Setup completed.")

if __name__ == "__main__":
    main()
