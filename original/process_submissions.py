#!/usr/bin/env python3
"""
process_submissions.py

Walks through the `submissions/` directory, performs OCR on each file
(PDF → images → OCR, image → OCR) and stores the resulting HTML in the
`submissions` table of `physics_lab_grading.db`.

Requirements:
- OCR endpoint URL is read from the `.env` file (OCR_ENDPOINT)
- OCR model path is read from the `.env` file (OCR_MODEL_PATH)
- System prompt for the OCR model is read from `ocr-system-prompt.txt`
- Student name is extracted from the filename (text before the first underscore)
- If a student does not exist in the `students` table, a placeholder entry is
  created (section and section_id default to 0)
"""

import os
import re
import sqlite3
import tempfile
import base64
from pathlib import Path

import requests
import concurrent.futures
from io import BytesIO
from PIL import Image
# No additional imports needed for typing here
try:
    from dotenv import load_dotenv as _load_dotenv
    def load_dotenv(*args, **kwargs):
        _load_dotenv(*args, **kwargs)
        return None
except ImportError:  # pragma: no cover
    def load_dotenv(*args, **kwargs):
        return None

# pdf2image is used for PDF → image conversion.
# It requires poppler to be installed on the host system.
try:
    from pdf2image import convert_from_path
except ImportError:  # pragma: no cover
    def convert_from_path(*_, **__) -> list:  # type: ignore[override]
        raise RuntimeError(
            "pdf2image is required for PDF processing but is not installed. "
            "Install it via `pip install pdf2image` and ensure poppler is available."
        )

# ----------------------------------------------------------------------
# Configuration
# ----------------------------------------------------------------------
PROJECT_ROOT = Path(__file__).resolve().parent
SUBMISSIONS_DIR = PROJECT_ROOT / "submissions"
DB_PATH = PROJECT_ROOT / "physics_lab_grading.db"
ENV_PATH = PROJECT_ROOT / ".env"
OCR_PROMPT_PATH = PROJECT_ROOT / "ocr-system-prompt.txt"

load_dotenv(dotenv_path=ENV_PATH)

OCR_ENDPOINT = os.getenv("OCR_ENDPOINT", "http://localhost:1212/v1")
OCR_MODEL = os.getenv(
    "OCR_MODEL",
    "/home/nav/.cache/llama.cpp/unsloth_Qwen3-VL-2B-Instruct-GGUF_Qwen3-VL-2B-Instruct-UD-Q5_K_XL.gguf",
)
OCR_API_KEY = os.getenv("OCR_API_KEY", "")

# ----------------------------------------------------------------------
# Helper functions
# ----------------------------------------------------------------------


def read_system_prompt() -> str:
    """Load the OCR system prompt from the text file."""
    with open(OCR_PROMPT_PATH, "r", encoding="utf-8") as f:
        return f.read().strip()


def extract_student_name(filename: str) -> str:
    """
    Extract the student identifier from a filename.
    The convention used in the dataset is:
        <student_name>_<...>.<ext>
    We take the part before the first underscore.
    """
    base = os.path.basename(filename)
    name_part = base.split("_")[0]
    # Replace any non‑alphanumeric characters with a space and title‑case it.
    cleaned = re.sub(r"[^A-Za-z0-9]+", " ", name_part).strip()
    return cleaned.title()


def get_or_create_student(conn: sqlite3.Connection, name: str) -> int:
    """
    Return the `students.id` for the given name.
    If the student does not exist, insert a placeholder row.
    """
    cur = conn.cursor()
    cur.execute("SELECT id FROM students WHERE name = ?", (name,))
    row = cur.fetchone()
    if row:
        return row[0]

    # Insert a placeholder student (section & section_id default to 0)
    cur.execute(
        "INSERT INTO students (name, section, section_id) VALUES (?, 0, 0)",
        (name,),
    )
    conn.commit()
    # cur.lastrowid is guaranteed to be an int after a successful INSERT.
    # The type checker may think it could be None, but SQLite always returns an int.
    rowid = cur.lastrowid
    if rowid is None:
        raise RuntimeError("Failed to retrieve last inserted row ID.")
    return int(rowid)


def ocr_image(image_path: Path, prompt: str) -> str:
    """
    Send a single image to the OCR endpoint and return the HTML response.

    The endpoint expects a multipart/form‑data request with:
        - `model_path`: path to the GGUF model on the server
        - `system_prompt`: the OCR system prompt
        - `image`: the binary image file
    The exact API contract may differ; adjust as needed.
    """
    # Perform the request using the OpenAI‑compatible API.
    # The service expects a JSON payload with a model name and a list of messages.
    # We embed the image as a base64‑encoded data URI in the user message.
    try:
        # Open the image, resize to a maximum of 800x800 while preserving aspect ratio,
        # and re‑encode it as PNG with compression before base64‑encoding.
        with Image.open(image_path) as img:
            img = img.convert("RGB")
            max_dim = 800
            width, height = img.size
            if max(width, height) > max_dim:
                scale = max_dim / max(width, height)
                new_size = (int(width * scale), int(height * scale))
                # Choose a resampling filter compatible with Pillow versions.
                # Use getattr to avoid static attribute errors in type checking.
                _resampling = getattr(Image, "Resampling", None)
                if _resampling:
                    # Pillow >= 9.0.0 provides Resampling enum.
                    resample_filter = getattr(_resampling, "LANCZOS", getattr(_resampling, "BICUBIC", 0))
                else:
                    # Fallback for older Pillow versions.
                    resample_filter = getattr(Image, "LANCZOS", getattr(Image, "BICUBIC", 0))
                img = img.resize(new_size, resample=resample_filter)
            buffer = BytesIO()
            img.save(buffer, format="PNG", optimize=True)
            b64_image = base64.b64encode(buffer.getvalue()).decode("utf-8")
        # Construct the message payload.
        payload = {
            "model": OCR_MODEL,
            "messages": [
                {"role": "system", "content": prompt},
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": "Extract the content of the attached image as HTML."},
                        {
                            "type": "image_url",
                            "image_url": {
                                "url": f"data:image/png;base64,{b64_image}"
                            },
                        },
                    ],
                },
            ],
        }
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {OCR_API_KEY}",
        }
        # The endpoint should point to the chat completions route.
        response = requests.post(f"{OCR_ENDPOINT.rstrip('/')}/chat/completions", json=payload, headers=headers, timeout=120)
        response.raise_for_status()
        result = response.json()
        # Return the generated content (HTML) from the first choice.
        return result.get("choices", [{}])[0].get("message", {}).get("content", "")
    except Exception as e:
        print(f"OCR request failed for {image_path}: {e}")
        return ""


def process_pdf(pdf_path: Path, prompt: str) -> str:
    """
    Convert each page of a PDF to an image, OCR each image, and concatenate
    the resulting HTML fragments.
    """
    html_fragments = []
    # Convert PDF pages to PIL images (default DPI = 200)
    try:
        images = convert_from_path(str(pdf_path), fmt="png")
    except Exception as e:
        print(f"PDF conversion failed for {pdf_path}: {e}")
        return ""
    for idx, pil_img in enumerate(images):
        # Resize each page image before sending to OCR to limit size.
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
            # Convert to RGB and resize if needed.
            img = pil_img.convert("RGB")
            max_dim = 800
            width, height = img.size
            if max(width, height) > max_dim:
                scale = max_dim / max(width, height)
                new_size = (int(width * scale), int(height * scale))
                # Choose a resampling filter compatible with Pillow versions.
                if hasattr(Image, "Resampling"):
                    resample_filter = Image.Resampling.LANCZOS
                else:
                    resample_filter = getattr(Image, "LANCZOS", getattr(Image, "BICUBIC", 0))
                img = img.resize(new_size, resample=resample_filter)
            # Save the (potentially resized) image as an optimized PNG.
            img.save(tmp.name, format="PNG", optimize=True)
            html = ocr_image(Path(tmp.name), prompt)
            html_fragments.append(html)
            os.unlink(tmp.name)
    return "\n".join(html_fragments)


def process_image(image_path: Path, prompt: str) -> str:
    """OCR a single image file."""
    return ocr_image(image_path, prompt)


def store_submission(
    conn: sqlite3.Connection,
    student_id: int,
    file_path: str,
    html_content: str,
) -> None:
    """Insert a new row into the `submissions` table."""
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO submissions (student_id, file_path, html_content, submitted_date)
        VALUES (?, ?, ?, datetime('now'))
        """,
        (student_id, file_path, html_content),
    )
    conn.commit()


def main() -> None:
    # Load the OCR system prompt once.
    system_prompt = read_system_prompt()

    # Open a connection to the SQLite database.
    conn = sqlite3.connect(DB_PATH)

    # Walk through the submissions directory.
    import argparse

    parser = argparse.ArgumentParser(description="Process OCR submissions.")
    parser.add_argument(
        "--dir",
        type=str,
        default=str(SUBMISSIONS_DIR),
        help="Directory containing submission files (default: submissions/)",
    )
    parser.add_argument(
        "--batch-size",
        "-b",
        type=int,
        default=1,
        help="Number of files to process concurrently (default: 1)",
    )
    args = parser.parse_args()
    target_dir = Path(args.dir)

    # Gather all eligible files first
    tasks = []
    for root, _, files in os.walk(target_dir):
        for filename in files:
            if filename.startswith("."):
                continue
            file_path = Path(root) / filename
            ext = file_path.suffix.lower()
            if ext not in {".pdf", ".jpg", ".jpeg", ".png", ".tif", ".tiff", ".bmp"}:
                continue
            student_name = extract_student_name(filename)
            student_id = get_or_create_student(conn, student_name)
            tasks.append((file_path, ext, student_id))

    batch_size = args.batch_size if args.batch_size > 0 else 1
    with concurrent.futures.ThreadPoolExecutor(max_workers=batch_size) as executor:
        future_to_task = {}
        for file_path, ext, student_id in tasks:
            if ext == ".pdf":
                future = executor.submit(process_pdf, file_path, system_prompt)
            else:
                future = executor.submit(process_image, file_path, system_prompt)
            future_to_task[future] = (file_path, student_id)

        for future in concurrent.futures.as_completed(future_to_task):
            file_path, student_id = future_to_task[future]
            try:
                html = future.result()
                if html:
                    store_submission(conn, student_id, str(file_path), html)
                    print(f"Processed and stored: {file_path}")
                else:
                    print(f"OCR returned empty result for: {file_path}")
            except Exception as e:
                print(f"Error processing {file_path}: {e}")

    conn.close()


if __name__ == "__main__":
    main()