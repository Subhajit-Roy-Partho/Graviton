#!/usr/bin/env python3
"""
graviton/scripts/python/download_canvas_submissions.py

Download student submissions from Canvas for a specific assignment.
Uses the assignment_id from the submission folder's main.yaml file.

Usage:
    python download_canvas_submissions.py <submission_folder>
    
Example:
    python download_canvas_submissions.py rubrics/MeasurementsOfATable
"""

import sys
import os
import logging
import argparse
from pathlib import Path
from typing import Optional

try:
    import yaml
except ImportError:
    print("ERROR: PyYAML is required. Install with: pip install pyyaml")
    sys.exit(1)

try:
    from dotenv import load_dotenv
except ImportError:
    print("ERROR: python-dotenv is required. Install with: pip install python-dotenv")
    sys.exit(1)

try:
    from canvasapi import Canvas
except ImportError:
    print("ERROR: canvasapi is required. Install with: pip install canvasapi")
    sys.exit(1)

try:
    import requests
except ImportError:
    print("ERROR: requests is required. Install with: pip install requests")
    sys.exit(1)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)]
)


def load_config(submission_folder: Path) -> dict:
    """Load main.yaml configuration from the submission folder."""
    config_path = submission_folder / "main.yaml"
    if not config_path.exists():
        raise FileNotFoundError(f"Configuration file not found: {config_path}")
    
    with open(config_path, 'r', encoding='utf-8') as f:
        config = yaml.safe_load(f)
    
    return config


def load_env_config(project_root: Path) -> dict:
    """Load environment variables from the global .env file."""
    env_path = project_root / ".env"
    
    if not env_path.exists():
        raise FileNotFoundError(f"Global .env file not found: {env_path}")
    
    # Load environment variables
    load_dotenv(env_path)
    
    # Get required variables
    canvas_api_token = os.getenv('CANVAS_API_TOKEN')
    canvas_base_url = os.getenv('CANVAS_BASE_URL', 'https://your-institution.instructure.com')
    canvas_course_id = os.getenv('CANVAS_COURSE_ID')
    
    if not canvas_api_token:
        raise ValueError("CANVAS_API_TOKEN not found in .env file")
    
    if not canvas_course_id:
        raise ValueError("CANVAS_COURSE_ID not found in .env file")
    
    return {
        'api_token': canvas_api_token,
        'base_url': canvas_base_url,
        'course_id': int(canvas_course_id)
    }


def download_submissions(
    assignment_id: int,
    course_id: int,
    canvas_api_token: str,
    canvas_base_url: str,
    output_dir: Path,
    overwrite: bool = False
) -> int:
    """
    Download submissions from Canvas for a specific assignment.
    
    Args:
        assignment_id: Canvas assignment ID
        course_id: Canvas course ID
        canvas_api_token: Canvas API access token
        canvas_base_url: Canvas base URL
        output_dir: Directory to save submissions
        overwrite: Whether to overwrite existing files
    
    Returns:
        Number of files downloaded
    """
    logging.info(f"Connecting to Canvas at {canvas_base_url}...")
    logging.info(f"Course ID: {course_id}, Assignment ID: {assignment_id}")
    
    try:
        canvas = Canvas(canvas_base_url, canvas_api_token)
        course = canvas.get_course(course_id)
        assignment = course.get_assignment(assignment_id)
    except Exception as e:
        logging.error(f"Failed to connect to Canvas: {e}")
        raise
    
    logging.info(f"Downloading submissions for: '{assignment.name}'")
    output_dir.mkdir(parents=True, exist_ok=True)
    
    # Get all submissions
    submissions = assignment.get_submissions()
    
    count = 0
    total_students = 0
    
    for submission in submissions:
        total_students += 1
        student_id = str(submission.user_id)
        
        # Check if student has submitted anything
        if not hasattr(submission, 'attachments'):
            logging.debug(f"Student {student_id}: No attachments")
            continue
        
        # Create student directory
        student_dir = output_dir / student_id
        student_dir.mkdir(exist_ok=True)
        
        # Download each attachment
        for attachment in submission.attachments:
            if not hasattr(attachment, 'filename'):
                continue
            
            filename = attachment.filename
            filepath = student_dir / filename
            
            # Skip if file exists and not overwriting
            if filepath.exists() and not overwrite:
                logging.debug(f"Skipping existing file: {filepath}")
                continue
            
            # Download file
            try:
                response = requests.get(attachment.url, timeout=30)
                if response.status_code == 200:
                    with open(filepath, 'wb') as f:
                        f.write(response.content)
                    logging.info(f"✓ Downloaded: {student_id}/{filename}")
                    count += 1
                else:
                    logging.error(f"✗ Failed to download {filename}: HTTP {response.status_code}")
            except Exception as e:
                logging.error(f"✗ Error downloading {filename}: {e}")
    
    logging.info(f"\n{'='*60}")
    logging.info(f"Download Summary:")
    logging.info(f"  Total students: {total_students}")
    logging.info(f"  Files downloaded: {count}")
    logging.info(f"  Output directory: {output_dir}")
    logging.info(f"{'='*60}")
    
    return count


def main():
    parser = argparse.ArgumentParser(
        description="Download Canvas submissions for a Graviton assignment",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # Download submissions for MeasurementsOfATable assignment
  python download_canvas_submissions.py rubrics/MeasurementsOfATable
  
  # Overwrite existing files
  python download_canvas_submissions.py rubrics/MeasurementsOfATable --overwrite
"""
    )
    
    parser.add_argument(
        "submission_folder",
        type=str,
        help="Path to the submission folder (e.g., rubrics/MeasurementsOfATable)"
    )
    
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="Overwrite existing submission files"
    )
    
    parser.add_argument(
        "--output",
        type=str,
        default=None,
        help="Custom output directory (default: <submission_folder>/downloads)"
    )
    
    args = parser.parse_args()
    
    # Convert submission folder to Path
    submission_folder = Path(args.submission_folder).resolve()
    
    if not submission_folder.exists():
        logging.error(f"Submission folder not found: {submission_folder}")
        sys.exit(1)
    
    if not submission_folder.is_dir():
        logging.error(f"Path is not a directory: {submission_folder}")
        sys.exit(1)
    
    # Determine project root (graviton directory)
    # Assuming the structure is rubrics/<assignment_name>
    # Find the graviton directory by going up the tree
    current_path = submission_folder
    project_root = None
    
    while current_path != current_path.parent:
        if current_path.name.lower() == "graviton":
            project_root = current_path
            break
        current_path = current_path.parent
    
    if not project_root:
        logging.error("Could not find graviton project root directory")
        sys.exit(1)
    
    logging.info(f"Project root: {project_root}")
    logging.info(f"Submission folder: {submission_folder}")
    
    try:
        # Load configuration
        config = load_config(submission_folder)
        assignment_id = config.get('assignment_id')
        
        if not assignment_id:
            logging.error("assignment_id not found in main.yaml")
            sys.exit(1)
        
        logging.info(f"Assignment: {config.get('course', 'Unknown')}")
        logging.info(f"Assignment ID: {assignment_id}")
        
        # Load environment config
        env_config = load_env_config(project_root)
        
        # Use course_id from main.yaml if available, otherwise use from .env
        course_id = config.get('course_id')
        if course_id:
            logging.info(f"Using course_id from main.yaml: {course_id}")
        else:
            course_id = env_config['course_id']
            logging.info(f"Using course_id from .env: {course_id}")
        
        # Determine output directory
        if args.output:
            output_dir = Path(args.output).resolve()
        else:
            output_dir = submission_folder / "downloads"
        
        # Download submissions
        count = download_submissions(
            assignment_id=assignment_id,
            course_id=course_id,
            canvas_api_token=env_config['api_token'],
            canvas_base_url=env_config['base_url'],
            output_dir=output_dir,
            overwrite=args.overwrite
        )
        
        if count > 0:
            logging.info(f"\n✓ Success! Downloaded {count} file(s)")
        else:
            logging.warning("\n⚠ No new files downloaded")
        
    except FileNotFoundError as e:
        logging.error(f"File not found: {e}")
        sys.exit(1)
    except ValueError as e:
        logging.error(f"Configuration error: {e}")
        sys.exit(1)
    except Exception as e:
        logging.error(f"Unexpected error: {e}", exc_info=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
