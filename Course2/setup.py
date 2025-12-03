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
        result = subprocess.run(['pdfinfo', str(pdf_path)], capture_output=True, text=True)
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
                ['pdftotext', '-layout', '-f', str(i), '-l', str(i), str(pdf_path), '-'],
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
                ['pdftotext', '-layout', str(pdf_path), '-'],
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
        # Use -p to include page numbers in filenames: img-ppp-iii.ppm
        subprocess.run(
            ['pdfimages', '-p', str(pdf_path), str(root_name)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL
        )
        
        for img in sorted(output_dir.glob("img-*")):
            if img.suffix.lower() in ['.ppm', '.pbm', '.pgm']:
                png_path = img.with_suffix('.png')
                try:
                    subprocess.run(
                        ['sips', '-s', 'format', 'png', str(img), '--out', str(png_path)],
                        check=True,
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL
                    )
                    image_paths.append(png_path)
                    img.unlink()
                except subprocess.CalledProcessError:
                    logging.error(f"Failed to convert {img} to png")
            elif img.suffix.lower() in ['.jpg', '.jpeg', '.png']:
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

def parse_submission_sections(pages: List[Tuple[int, str]], section_names: List[str]) -> List[Dict]:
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
        
    return sections

def main():
    base_dir = Path(__file__).resolve().parent
    ass1_dir = base_dir / "Ass1"
    
    if not ass1_dir.exists():
        logging.error(f"Directory not found: {ass1_dir}")
        sys.exit(1)
        
    config = load_config(ass1_dir)
    logging.info(f"Loaded config for {ass1_dir.name}")
    
    db_path = ass1_dir / "course2.db"
    init_database(db_path)
    
    conn = sqlite3.connect(db_path)
    
    # Load Rubrics
    load_rubrics_from_config(config, conn)
    
    # Get distinct section names for parsing
    cur = conn.cursor()
    cur.execute("SELECT DISTINCT section_name FROM rubric_items")
    section_names = [row[0] for row in cur.fetchall()]
    
    # Process Submissions
    submissions_dir = ass1_dir / "submissions"
    images_base_dir = ass1_dir / "images"
    
    if submissions_dir.exists():
        logging.info(f"Processing submissions in: {submissions_dir}")
        
        for pdf_file in submissions_dir.glob("*.pdf"):
            logging.info(f"  Processing: {pdf_file.name}")
            
            # Extract text pages
            pages = extract_text_pages_from_pdf(pdf_file)
            full_text = "\n".join([p[1] for p in pages])
            
            # Insert submission
            try:
                cur.execute(
                    "INSERT INTO submissions (filename, full_text) VALUES (?, ?)",
                    (pdf_file.name, full_text)
                )
                submission_id = cur.lastrowid
            except sqlite3.IntegrityError:
                cur.execute("SELECT id FROM submissions WHERE filename = ?", (pdf_file.name,))
                submission_id = cur.fetchone()[0]
                cur.execute("UPDATE submissions SET full_text = ? WHERE id = ?", (full_text, submission_id))
                cur.execute("DELETE FROM submission_sections WHERE submission_id = ?", (submission_id,))
                cur.execute("DELETE FROM submission_images WHERE submission_id = ?", (submission_id,))

            # Parse sections
            parsed_sections = parse_submission_sections(pages, section_names)
            
            # Insert sections and keep track of IDs
            section_map = [] # List of (section_id, start_page, end_page)
            for section in parsed_sections:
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
            
            # Extract Images
            submission_images_dir = images_base_dir / pdf_file.stem
            if submission_images_dir.exists():
                shutil.rmtree(submission_images_dir)
            
            images = extract_images_from_pdf(pdf_file, submission_images_dir)
            logging.info(f"    Extracted {len(images)} images")
            
            for img_path in images:
                rel_path = img_path.relative_to(ass1_dir)
                page_num = None
                try:
                    # Expected format with -p: img-ppp-iii.png (e.g., img-001-000.png)
                    # Split by '-' and take the second to last part as page number
                    parts = img_path.stem.split('-')
                    if len(parts) >= 3:
                        page_num = int(parts[-2])
                except ValueError:
                    pass
                
                # Find which section this page belongs to
                section_id = None
                if page_num:
                    for sec in section_map:
                        if sec['start'] <= page_num <= sec['end']:
                            section_id = sec['id']
                            # If sections overlap pages, this might pick the first one. 
                            # Ideally we'd have more granular mapping, but this is a good start.
                            break
                
                cur.execute(
                    "INSERT INTO submission_images (submission_id, section_id, image_path, page_number) VALUES (?, ?, ?, ?)",
                    (submission_id, section_id, str(rel_path), page_num)
                )

    conn.commit()
    conn.close()
    logging.info("Setup completed.")

if __name__ == "__main__":
    main()
