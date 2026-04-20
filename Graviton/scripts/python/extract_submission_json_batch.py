#!/usr/bin/env python3
"""
graviton/scripts/python/extract_submission_json_batch.py

Batch convert PDF submissions to JSON format by extracting embedded Graviton data.
Similar to graviton/scripts/extract-pdf-submission-json.js but works with directories.

Usage:
    python extract_submission_json_batch.py <submission_folder>
    
Example:
    python extract_submission_json_batch.py rubrics/MeasurementsOfATable
"""

import sys
import os
import re
import json
import base64
import logging
import subprocess
from pathlib import Path
from typing import Optional, Dict, Any, Tuple
from urllib.parse import unquote

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)]
)

# Data markers used in Graviton PDFs
DATA_START_MARKER = 'GRAVITON_DATA_START'
DATA_END_MARKER = 'GRAVITON_DATA_END'


def extract_text_from_pdf(pdf_path: Path) -> Optional[str]:
    """
    Extract text content from PDF using pdftotext.
    
    Args:
        pdf_path: Path to the PDF file
        
    Returns:
        Extracted text as string, or None if extraction fails
    """
    try:
        result = subprocess.run(
            ['pdftotext', '-layout', str(pdf_path), '-'],
            capture_output=True,
            text=True,
            check=True,
            timeout=30
        )
        return result.stdout
    except subprocess.CalledProcessError as e:
        logging.error(f"✗ {pdf_path.name}: pdftotext failed: {e}")
        return None
    except subprocess.TimeoutExpired:
        logging.error(f"✗ {pdf_path.name}: pdftotext timed out")
        return None
    except FileNotFoundError:
        logging.error("pdftotext command not found. Please install poppler-utils.")
        return None


def parse_text_based_graviton_pdf(text: str) -> Optional[Dict[str, Any]]:
    """
    Parse text-based Graviton PDF (Print to PDF format) and extract structured data.
    
    The format has field labels followed by values in brackets: [value]
    Tables have multiple values per row: [val1] [val2] [val3]
    
    Args:
        text: Extracted text from PDF
        
    Returns:
        Dictionary with extracted data, or None if parsing fails
    """
    # Extract student info from header
    student_match = re.search(r'Student:\s*(.+?)\s*\((.+?)\)', text)
    submission_id_match = re.search(r'Submission ID:\s*(.+)', text)
    lab_id_match = re.search(r'Lab\s+(\d+):', text)
    
    if not student_match:
        return None
    
    student_name = student_match.group(1).strip()
    student_id = student_match.group(2).strip()
    lab_id = f"lab-{lab_id_match.group(1).zfill(2)}" if lab_id_match else "lab-01"
    
    # Initialize answers dictionary
    answers = {}
    
    # Extract all field values
    # Pattern: field label followed by one or more bracketed values
    # Need to identify the field ID somehow...
    
    # For tables, we see patterns like:
    # Length: [185] [12] [20]
    # Width: [76] [-1] [20]
    
    # Let's extract all bracket values with their context
    lines = text.split('\n')
    current_field_id = None
    
    # Define field mappings based on the lab structure we know
    # We'll try to identify fields by their labels
    field_patterns = {
        # Objective
        r'Objective Statement': 'obj_concepts',
        
        # Part 1 - Wooden sticks
        r'Wooden Sticks Data.*?Length:': 'data_wooden_0',
        r'Wooden Sticks Data.*?Width:': 'data_wooden_1',
        
        # Standard deviations
        r'Measurements within Standard Deviations.*?Length:': 'data_std_dist_0',
        r'Measurements within Standard Deviations.*?Width:': 'data_std_dist_1',
        
        # Calculations
        r'Percentage Calculations': 'calc_percent_sigma',
        r'Uncertainty Calculations': 'calc_uncertainty_wooden',
        r'Estimated Area \(A_est\)': 'area_est',
        
        # Part 2 - Meter stick
        r'Meter Stick Data.*?Length:': 'data_meter_0',
        r'Meter Stick Data.*?Width:': 'data_meter_1',
        r'Calculated Area \(A_theor\)': 'area_calc',
        r'Error Propagation Work': 'calc_error_prop',
        
        # Results
        r'Final Results.*?l_est:': 'results_table_0',
        r'Final Results.*?w_est:': 'results_table_1',
        r'Final Results.*?A_est:': 'results_table_2',
        r'Final Results.*?A_theor:': 'results_table_3',
        r'Percent Discrepancy': 'percent_discrepancy',
        r'Relative Uncertainty': 'relative_uncertainty',
        r'Conclusion Answer': 'conclusion',
    }
    
    # Extract textarea/text fields (non-table data in brackets following field label)
    for i, line in enumerate(lines):
        # Check for textarea content (multi-line text NOT in brackets)
        if 'Objective Statement' in line:
            # Get next non-empty lines until we hit another section
            content_lines = []
            for j in range(i+1, min(i + 20, len(lines))):
                next_line = lines[j].strip()
                if next_line and not next_line.startswith('Experimental Data') and '[' not in next_line:
                    content_lines.append(next_line)
                elif next_line.startswith('Experimental Data') or 'Part 1' in next_line:
                    break
            if content_lines:
                answers['obj_concepts'] = ' '.join(content_lines)
        
        # Extract bracketed values
        bracket_matches = re.findall(r'\[([^\]]*)\]', line)
        if bracket_matches:
            # Try to identify which field this belongs to
            if 'Length:' in line:
                if 'Wooden Sticks Data' in text[max(0, text.find(line)-500):text.find(line)]:
                    for idx, val in enumerate(bracket_matches):
                        answers[f'data_wooden_0_{idx}'] = val.strip()
                elif 'Meter Stick Data' in text[max(0, text.find(line)-500):text.find(line)]:
                    for idx, val in enumerate(bracket_matches):
                        answers[f'data_meter_0_{idx}'] = val.strip()
                elif 'within Standard Deviations' in text[max(0, text.find(line)-500):text.find(line)]:
                    for idx, val in enumerate(bracket_matches):
                        answers[f'data_std_dist_0_{idx}'] = val.strip()
                elif 'Final Results' in text[max(0, text.find(line)-500):text.find(line)]:
                    for idx, val in enumerate(bracket_matches):
                        answers[f'results_table_0_{idx}'] = val.strip()
                        
            elif 'Width:' in line:
                if 'Wooden Sticks Data' in text[max(0, text.find(line)-500):text.find(line)]:
                    for idx, val in enumerate(bracket_matches):
                        answers[f'data_wooden_1_{idx}'] = val.strip()
                elif 'Meter Stick Data' in text[max(0, text.find(line)-500):text.find(line)]:
                    for idx, val in enumerate(bracket_matches):
                        answers[f'data_meter_1_{idx}'] = val.strip()
                elif 'within Standard Deviations' in text[max(0, text.find(line)-500):text.find(line)]:
                    for idx, val in enumerate(bracket_matches):
                        answers[f'data_std_dist_1_{idx}'] = val.strip()
                elif 'Final Results' in text[max(0, text.find(line)-500):text.find(line)]:
                    for idx, val in enumerate(bracket_matches):
                        answers[f'results_table_1_{idx}'] = val.strip()
            
            # Single value fields
            elif 'A_est:' in line or 'Estimated Area' in line:
                if bracket_matches:
                    if 'Final Results' in text[max(0, text.find(line)-500):text.find(line)]:
                        answers['results_table_2_0'] = bracket_matches[0].strip()
                        if len(bracket_matches) > 1:
                            answers['results_table_2_1'] = bracket_matches[1].strip()
                    else:
                        answers['area_est'] = bracket_matches[0].strip()
            elif 'A_theor:' in line or 'Calculated Area' in line:
                if bracket_matches:
                    if 'Final Results' in text[max(0, text.find(line)-500):text.find(line)]:
                        answers['results_table_3_0'] = bracket_matches[0].strip()
                        if len(bracket_matches) > 1:
                            answers['results_table_3_1'] = bracket_matches[1].strip()
                    else:
                        answers['area_calc'] = bracket_matches[0].strip()
            elif 'Percent Discrepancy' in line and bracket_matches:
                answers['percent_discrepancy'] = bracket_matches[0].strip()
            elif 'Relative Uncertainty' in line and bracket_matches:
                answers['relative_uncertainty'] = bracket_matches[0].strip()
    
    # Extract multi-line text fields (calc fields, conclusion)
    calc_sections = [
        ('Percentage Calculations', 'calc_percent_sigma', 'Uncertainty Calculations'),
        ('Uncertainty Calculations', 'calc_uncertainty_wooden', 'Estimated Area'),  
        ('Error Propagation Work', 'calc_error_prop', 'Results'),
        ('Conclusion Answer', 'conclusion', None),
    ]
    
    for start_marker, field_id, end_marker in calc_sections:
        start_idx = text.find(start_marker)
        if start_idx != -1:
            start_idx += len(start_marker)
            if end_marker:
                end_idx = text.find(end_marker, start_idx)
            else:
                end_idx = len(text)
            
            if end_idx != -1:
                content = text[start_idx:end_idx].strip()
                # Remove bracket patterns and clean up
                content = re.sub(r'\[.*?\]', '', content)
                content = re.sub(r'\n\s*\n+', '\n\n', content)
                content = content.strip()
                if content:
                    answers[field_id] = content
    
    return {
        'labId': lab_id,
        'section': 'Guest',
        'student': {
            'name': student_name,
            'id': student_id
        },
        'answers': answers
    }


def extract_json_from_pdf(pdf_path: Path, only_web: bool = False) -> Optional[Dict[str, Any]]:
    """
    Extract embedded JSON data from a Graviton PDF submission.
    Tries embedded format first, then falls back to text parsing.
    
    Args:
        pdf_path: Path to the PDF file
        only_web: If True, only extract from web app PDFs (skip text-based parsing)
        
    Returns:
        Extracted JSON data as a dictionary, or None if extraction fails
    """
    try:
        # Try embedded format first
        # Read PDF as binary and decode as latin-1 (preserves bytes)
        with open(pdf_path, 'rb') as f:
            content = f.read().decode('latin-1', errors='ignore')
        
        # Find data markers
        start_idx = content.find(DATA_START_MARKER)
        end_idx = content.find(DATA_END_MARKER)
        
        if start_idx != -1 and end_idx != -1:
            # Extract raw data between markers
            raw_data = content[start_idx + len(DATA_START_MARKER):end_idx]
            
            # PDF content is often split into chunks like: (Part1) Tj T* (Part2) Tj
            clean_data = re.sub(r'\).*?\(', '', raw_data, flags=re.DOTALL)
            
            # Remove any lingering whitespace/newlines
            final_data = re.sub(r'\s', '', clean_data)
            
            # Decode Base64
            try:
                decoded_bytes = base64.b64decode(final_data)
                json_string = unquote(decoded_bytes.decode('utf-8'))
                data = json.loads(json_string)
                
                # Transform to desired format
                if 'studentId' in data and 'studentName' in data:
                    data['student'] = {
                        'name': data['studentName'],
                        'id': data['studentId']
                    }
                    del data['studentName']
                    del data['studentId']
                
                return data
            except Exception:
                pass  # Fall through to text parsing
        
        # If embedded format failed, try text-based parsing (unless --only-web is set)
        if not only_web:
            text_content = extract_text_from_pdf(pdf_path)
            if text_content:
                data = parse_text_based_graviton_pdf(text_content)
                if data:
                    logging.info(f"  → Extracted from text-based PDF")
                    return data
        
        if only_web:
            logging.warning(f"⚠ {pdf_path.name}: No embedded data found (skipping text-based parsing)")
        else:
            logging.warning(f"⚠ {pdf_path.name}: No valid Graviton data found (embedded or text-based)")
        return None
        
    except Exception as e:
        logging.error(f"✗ {pdf_path.name}: Unexpected error: {e}")
        return None


def process_submission_folder(submission_folder: Path, output_format: str = 'individual', only_web: bool = False) -> int:
    """
    Process all PDF files in a submission folder and extract JSON data.
    
    Args:
        submission_folder: Path to the submission folder
        output_format: 'individual' (one JSON per student) or 'combined' (one JSON with all students)
        only_web: If True, only extract from web app PDFs (skip text-based parsing)
        
    Returns:
        Number of successfully processed files
    """
    downloads_dir = submission_folder / "downloads"
    
    if not downloads_dir.exists():
        logging.error(f"Downloads directory not found: {downloads_dir}")
        return 0
    
    # Create output directory
    output_dir = submission_folder / "json_output"
    output_dir.mkdir(exist_ok=True)
    
    logging.info(f"Processing PDFs in: {downloads_dir}")
    logging.info(f"Output directory: {output_dir}")
    
    # Find all student directories
    student_dirs = [d for d in downloads_dir.iterdir() if d.is_dir()]
    
    if not student_dirs:
        logging.warning("No student directories found in downloads/")
        return 0
    
    successful_count = 0
    all_submissions = []
    
    for student_dir in sorted(student_dirs):
        student_id = student_dir.name
        
        # Find PDF files in student directory
        pdf_files = list(student_dir.glob("*.pdf"))
        
        if not pdf_files:
            logging.debug(f"No PDF files found for student {student_id}")
            continue
        
        # Process each PDF (usually just one per student)
        for pdf_file in pdf_files:
            logging.info(f"Processing: {student_id}/{pdf_file.name}")
            
            data = extract_json_from_pdf(pdf_file, only_web=only_web)
            
            if data:
                # Add metadata
                data['_metadata'] = {
                    'canvasUserId': student_id,
                    'originalFilename': pdf_file.name,
                    'extractedAt': None  # Will be set by JSON serialization
                }
                
                if output_format == 'individual':
                    # Save individual JSON file
                    output_file = output_dir / f"{student_id}.json"
                    with open(output_file, 'w', encoding='utf-8') as f:
                        json.dump(data, f, indent=2, ensure_ascii=False)
                    logging.info(f"✓ Saved: {output_file.name}")
                else:
                    # Add to combined list
                    all_submissions.append(data)
                
                successful_count += 1
            else:
                logging.warning(f"⚠ Failed to extract data from {student_id}/{pdf_file.name}")
    
    # Save combined output if requested
    if output_format == 'combined' and all_submissions:
        output_file = output_dir / "all_submissions.json"
        with open(output_file, 'w', encoding='utf-8') as f:
            json.dump(all_submissions, f, indent=2, ensure_ascii=False)
        logging.info(f"✓ Saved combined file: {output_file.name}")
    
    return successful_count


def main():
    import argparse
    
    parser = argparse.ArgumentParser(
        description="Extract JSON data from Graviton PDF submissions",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # Process all PDFs and create individual JSON files
  python extract_submission_json_batch.py rubrics/MeasurementsOfATable
  
  # Create a single combined JSON file
  python extract_submission_json_batch.py rubrics/MeasurementsOfATable --format combined
"""
    )
    
    parser.add_argument(
        "submission_folder",
        type=str,
        help="Path to the submission folder (e.g., rubrics/MeasurementsOfATable)"
    )
    
    parser.add_argument(
        "--format",
        choices=['individual', 'combined'],
        default='individual',
        help="Output format: 'individual' (one JSON per student) or 'combined' (all in one file)"
    )
    
    parser.add_argument(
        "--only-web",
        action="store_true",
        help="Only extract PDFs with embedded data (web app submissions), skip text-based parsing"
    )
    
    args = parser.parse_args()
    
    # Convert to Path
    submission_folder = Path(args.submission_folder).resolve()
    
    if not submission_folder.exists():
        logging.error(f"Submission folder not found: {submission_folder}")
        sys.exit(1)
    
    if not submission_folder.is_dir():
        logging.error(f"Path is not a directory: {submission_folder}")
        sys.exit(1)
    
    try:
        if args.only_web:
            logging.info("Mode: Only extracting web app PDFs (--only-web enabled)")
        
        count = process_submission_folder(submission_folder, args.format, args.only_web)
        
        logging.info(f"\n{'='*60}")
        logging.info(f"Conversion Summary:")
        logging.info(f"  Successfully processed: {count} file(s)")
        logging.info(f"  Output directory: {submission_folder / 'json_output'}")
        logging.info(f"{'='*60}")
        
        if count > 0:
            logging.info(f"\n✓ Success! Extracted {count} submission(s)")
        else:
            logging.warning("\n⚠ No files were successfully processed")
            sys.exit(1)
            
    except Exception as e:
        logging.error(f"Unexpected error: {e}", exc_info=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
