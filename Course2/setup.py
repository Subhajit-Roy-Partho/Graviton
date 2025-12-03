#!/usr/bin/env python3
"""
Course2/setup.py

Setup script for Course2 Assignment 1.
- Initializes SQLite database (course2.db).
- Extracts text from rubric.pdf and segregates into sections.
- Extracts text from student submissions (PDFs) and segregates into sections.
- Extracts images from student submissions.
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
    CREATE TABLE IF NOT EXISTS rubrics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        section_name TEXT NOT NULL,
        content TEXT NOT NULL,
        max_points REAL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS submissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id TEXT,
        filename TEXT NOT NULL UNIQUE,
        full_text TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS submission_sections (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        submission_id INTEGER NOT NULL,
        section_name TEXT NOT NULL,
        content TEXT NOT NULL,
        FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS submission_images (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        submission_id INTEGER NOT NULL,
        image_path TEXT NOT NULL,
        page_number INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS evaluations (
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
    logging.info("Database initialized.")

def extract_text_from_pdf(pdf_path: Path) -> str:
    """Extract text from PDF using pdftotext."""
    try:
        # Use errors='replace' to handle encoding issues
        result = subprocess.run(
            ['pdftotext', '-layout', str(pdf_path), '-'],
            capture_output=True,
            text=False, # Get bytes first
            check=True
        )
        return result.stdout.decode('utf-8', errors='replace')
    except subprocess.CalledProcessError as e:
        logging.error(f"Failed to extract text from {pdf_path}: {e}")
        return ""
    except FileNotFoundError:
        logging.error("pdftotext command not found. Please install poppler-utils or xpdf.")
        sys.exit(1)

def extract_images_from_pdf(pdf_path: Path, output_dir: Path) -> List[Path]:
    """Extract images from PDF using pdfimages."""
    if not output_dir.exists():
        output_dir.mkdir(parents=True)
    
    image_paths = []
    try:
        # pdfimages -all <pdf-file> <image-root>
        # -all extracts images in their native format (or png/tiff if needed)
        # Using -png to ensure consistent format for VL models might be better, 
        # but -all is often preferred for quality. Let's use -png for easier handling.
        # UPDATE: User has Xpdf's pdfimages which supports -j (JPEG) but not -png.
        # UPDATE 2: -j fails if images are not JPEGs. We will extract all (default ppm/pbm) and convert using sips.
        root_name = output_dir / "img"
        subprocess.run(
            ['pdfimages', str(pdf_path), str(root_name)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL
        )
        
        # Collect generated images and convert if necessary
        # pdfimages generates .ppm, .pbm, .pgm, .jpg (if -j used, but we didn't use it here to be safe)
        # We want to convert everything to png or keep jpg
        for img in sorted(output_dir.glob("img-*")):
            if img.suffix.lower() in ['.ppm', '.pbm', '.pgm']:
                # Convert to png using sips
                png_path = img.with_suffix('.png')
                try:
                    subprocess.run(
                        ['sips', '-s', 'format', 'png', str(img), '--out', str(png_path)],
                        check=True,
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL
                    )
                    image_paths.append(png_path)
                    img.unlink() # Remove original
                except subprocess.CalledProcessError:
                    logging.error(f"Failed to convert {img} to png")
            elif img.suffix.lower() in ['.jpg', '.jpeg', '.png']:
                image_paths.append(img)
            
    except subprocess.CalledProcessError as e:
        logging.error(f"Failed to extract images from {pdf_path}: {e}")
    except FileNotFoundError:
        logging.error("pdfimages command not found. Please install poppler-utils.")
    
    return sorted(image_paths)

def parse_rubric(text: str) -> List[Dict]:
    """
    Parse rubric text into sections.
    Heuristic: Look for headers like 'Introduction: (50 pts)', 'Methods: (10 pts)', etc.
    """
    sections = []
    # Regex to find headers with points, e.g., "Introduction: (50 pts)"
    # We assume the section name is at the start of a line
    header_pattern = re.compile(r'^([A-Za-z\s]+):\s*\((\d+)\s*pts\)', re.MULTILINE)
    
    matches = list(header_pattern.finditer(text))
    
    if not matches:
        logging.warning("No standard rubric headers found. Saving as 'General'.")
        return [{'section_name': 'General', 'content': text, 'max_points': 0}]

    for i, match in enumerate(matches):
        section_name = match.group(1).strip()
        max_points = int(match.group(2))
        start_idx = match.end()
        
        # End index is the start of the next match, or end of string
        end_idx = matches[i+1].start() if i + 1 < len(matches) else len(text)
        
        content = text[start_idx:end_idx].strip()
        sections.append({
            'section_name': section_name,
            'content': content,
            'max_points': max_points
        })
        
    return sections

def parse_submission(text: str, section_names: List[str]) -> List[Dict]:
    """
    Parse submission text into sections based on rubric section names.
    Heuristic: Look for the section names as headers (case-insensitive).
    """
    sections = []
    
    # Construct a regex pattern to find any of the section names
    # We'll look for the section name on its own line or followed by a colon
    # e.g., "Introduction" or "Introduction:"
    # We sort by length descending to match longer names first if there's overlap
    sorted_names = sorted(section_names, key=len, reverse=True)
    escaped_names = [re.escape(name) for name in sorted_names]
    
    # Updated regex:
    # (?:^|\n) : Start of string or newline
    # \s* : Optional whitespace
    # (...) : The name
    # \s* : Optional whitespace
    # (?::)? : Optional colon
    # \s* : Optional whitespace
    # (?=\n|$) : Lookahead for newline or end of string
    pattern_str = r'(?:^|\n)\s*(' + '|'.join(escaped_names) + r')\s*(?::)?\s*(?=\n|$)'
    
    header_pattern = re.compile(pattern_str, re.IGNORECASE)
    
    matches = list(header_pattern.finditer(text))
    
    if not matches:
        logging.warning("No matching section headers found in submission.")
        # Fallback: treat whole text as one section or try to map to first section?
        # For now, let's just return the whole text as 'Uncategorized'
        return [{'section_name': 'Uncategorized', 'content': text}]

    for i, match in enumerate(matches):
        # Normalize section name to match the rubric (we need to map back)
        found_name = match.group(1)
        # Find the matching canonical name
        canonical_name = next((name for name in section_names if name.lower() == found_name.lower()), found_name)
        
        start_idx = match.end()
        end_idx = matches[i+1].start() if i + 1 < len(matches) else len(text)
        
        content = text[start_idx:end_idx].strip()
        sections.append({
            'section_name': canonical_name,
            'content': content
        })
        
    return sections

def main():
    base_dir = Path(__file__).resolve().parent
    ass1_dir = base_dir / "Ass1" # Assuming we are running for Ass1 for now, or we could make it an arg
    
    if not ass1_dir.exists():
        logging.error(f"Directory not found: {ass1_dir}")
        sys.exit(1)
        
    config = load_config(ass1_dir)
    logging.info(f"Loaded config for {ass1_dir.name}")
    
    db_path = ass1_dir / "course2.db"
    init_database(db_path)
    
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    
    # Process Rubric
    rubric_filename = config['inputs'].get('rubrics', 'rubric.pdf')
    rubric_path = ass1_dir / rubric_filename
    
    rubric_sections = []
    if rubric_path.exists():
        logging.info(f"Processing rubric: {rubric_path}")
        rubric_text = extract_text_from_pdf(rubric_path)
        rubric_sections = parse_rubric(rubric_text)
        
        # Clear existing rubrics
        cur.execute("DELETE FROM rubrics")
        
        for section in rubric_sections:
            logging.info(f"  Found section: {section['section_name']} ({section['max_points']} pts)")
            cur.execute(
                "INSERT INTO rubrics (section_name, content, max_points) VALUES (?, ?, ?)",
                (section['section_name'], section['content'], section['max_points'])
            )
    else:
        logging.warning(f"Rubric file not found: {rubric_path}")

    # Process Submissions
    submissions_dir = ass1_dir / "submissions"
    images_base_dir = ass1_dir / "images"
    
    if submissions_dir.exists():
        logging.info(f"Processing submissions in: {submissions_dir}")
        
        # Get list of section names from rubric to help parsing
        section_names = [s['section_name'] for s in rubric_sections]
        
        for pdf_file in submissions_dir.glob("*.pdf"):
            logging.info(f"  Processing: {pdf_file.name}")
            text = extract_text_from_pdf(pdf_file)
            
            # Insert submission
            try:
                cur.execute(
                    "INSERT INTO submissions (filename, full_text) VALUES (?, ?)",
                    (pdf_file.name, text)
                )
                submission_id = cur.lastrowid
            except sqlite3.IntegrityError:
                # Already exists, get ID
                cur.execute("SELECT id FROM submissions WHERE filename = ?", (pdf_file.name,))
                submission_id = cur.fetchone()[0]
                # Update text if needed? For now, assume immutable or overwrite
                cur.execute("UPDATE submissions SET full_text = ? WHERE id = ?", (text, submission_id))
                # Clear old sections and images
                cur.execute("DELETE FROM submission_sections WHERE submission_id = ?", (submission_id,))
                cur.execute("DELETE FROM submission_images WHERE submission_id = ?", (submission_id,))

            # Parse sections
            parsed_sections = parse_submission(text, section_names)
            for section in parsed_sections:
                cur.execute(
                    "INSERT INTO submission_sections (submission_id, section_name, content) VALUES (?, ?, ?)",
                    (submission_id, section['section_name'], section['content'])
                )
            
            # Extract Images
            submission_images_dir = images_base_dir / pdf_file.stem
            # Clean up existing images for this submission if any (to avoid stale images)
            if submission_images_dir.exists():
                shutil.rmtree(submission_images_dir)
            
            images = extract_images_from_pdf(pdf_file, submission_images_dir)
            logging.info(f"    Extracted {len(images)} images")
            
            for img_path in images:
                # Store relative path to course folder or absolute? Let's store relative to Ass1 dir for now
                rel_path = img_path.relative_to(ass1_dir)
                # Try to guess page number from filename (img-001.png -> 1)
                try:
                    page_num = int(img_path.stem.split('-')[-1])
                except ValueError:
                    page_num = None
                    
                cur.execute(
                    "INSERT INTO submission_images (submission_id, image_path, page_number) VALUES (?, ?, ?)",
                    (submission_id, str(rel_path), page_num)
                )
                
    else:
        logging.warning(f"Submissions directory not found: {submissions_dir}")

    conn.commit()
    conn.close()
    logging.info("Setup completed.")

if __name__ == "__main__":
    main()
