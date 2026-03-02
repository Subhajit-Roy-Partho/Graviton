#!/usr/bin/env python3
"""
process_lab_manual.py

Convert the lab manual PDF "PHY 113_Lab_Newtons Laws.pdf" to images,
run OCR on each page using the same OCR endpoint and system prompt as
the main submission processor, and save the concatenated HTML output to
`lab_manual.html` for later grading use.
"""

import os
import base64
import tempfile
from pathlib import Path

import argparse
import concurrent.futures
import requests
from io import BytesIO
from PIL import Image
from io import BytesIO
from PIL import Image

try:
    from dotenv import load_dotenv as _load_dotenv
    def load_dotenv(*_, **__) -> bool:
        """Wrapper that matches the original `load_dotenv` return type (bool)."""
        _load_dotenv(*_, **__)
        return True
except ImportError:  # pragma: no cover
    def load_dotenv(*_, **__) -> bool:
        """No‑op fallback when python‑dotenv is unavailable."""
        return True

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
PDF_PATH = PROJECT_ROOT / "PHY 113_Lab_Newtons Laws.pdf"
OUTPUT_HTML = PROJECT_ROOT / "lab_manual.html"
ENV_PATH = PROJECT_ROOT / ".env"
OCR_PROMPT_PATH = PROJECT_ROOT / "ocr-system-prompt.txt"

load_dotenv(dotenv_path=ENV_PATH)

OCR_ENDPOINT = os.getenv("OCR_ENDPOINT", "http://localhost:1212/v1")
OCR_MODEL = os.getenv(
    "OCR_MODEL",
    "/home/nav/.cache/llama.cpp/unsloth_Qwen3-VL-2B-Instruct-GGUF_Qwen3-VL-2B-Instruct-UD-Q5_K_XL.gguf",
)
OCR_API_KEY = os.getenv("OCR_API_KEY", "")

def read_system_prompt() -> str:
    """Load the OCR system prompt from the text file."""
    with open(OCR_PROMPT_PATH, "r", encoding="utf-8") as f:
        return f.read().strip()

def ocr_image(image_path: Path, prompt: str) -> str:
    """Send a single image to the OCR endpoint and return the HTML response."""
    try:
        with open(image_path, "rb") as img_file:
            img_bytes = img_file.read()
        b64_image = base64.b64encode(img_bytes).decode("utf-8")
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
                            "image_url": {"url": f"data:image/png;base64,{b64_image}"},
                        },
                    ],
                },
            ],
            "max_tokens": 2048,
        }
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {OCR_API_KEY}",
        }
        response = requests.post(
            f"{OCR_ENDPOINT.rstrip('/')}/chat/completions",
            json=payload,
            headers=headers,
            timeout=120,
        )
        response.raise_for_status()
        result = response.json()
        return result.get("choices", [{}])[0].get("message", {}).get("content", "")
    except Exception as e:
        print(f"OCR request failed for {image_path}: {e}")
        return ""

def process_pdf(pdf_path: Path, prompt: str, batch_size: int = 1) -> str:
    """Convert each PDF page to an image, OCR it, and concatenate HTML using optional concurrency."""
    html_fragments = []
    try:
        images = convert_from_path(str(pdf_path), fmt="png")
    except Exception as e:
        print(f"PDF conversion failed for {pdf_path}: {e}")
        return ""

    # Process pages in parallel respecting batch_size
    def ocr_page(pil_img):
        # Resize the image to a maximum of 800×800 while preserving aspect ratio,
        # then save it as a compressed PNG before sending to OCR.
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
            img = pil_img.convert("RGB")
            max_dim = 800
            width, height = img.size
            if max(width, height) > max_dim:
                scale = max_dim / max(width, height)
                new_size = (int(width * scale), int(height * scale))
                # Choose a resampling filter compatible with Pillow versions.
                if hasattr(Image, "Resampling"):
                    # Pillow ≥9.0.0 provides the Resampling enum.
                    resample_filter = Image.Resampling.LANCZOS
                else:
                    # Fallback for older Pillow versions.
                    # Fallback to BICUBIC if LANCZOS is unavailable.
                    resample_filter = getattr(Image, "LANCZOS", getattr(Image, "BICUBIC", 0))
                img = img.resize(new_size, resample=resample_filter)
            # Save with PNG optimization to reduce file size.
            img.save(tmp.name, format="PNG", optimize=True)
            html = ocr_image(Path(tmp.name), prompt)
            os.unlink(tmp.name)
            return html

    with concurrent.futures.ThreadPoolExecutor(max_workers=batch_size) as executor:
        for html in executor.map(ocr_page, images):
            html_fragments.append(html)

    return "\n".join(html_fragments)

def main() -> None:
    parser = argparse.ArgumentParser(description="Process lab manual OCR with optional batch size.")
    parser.add_argument(
        "--batch-size",
        "-b",
        type=int,
        default=1,
        help="Number of pages to process concurrently (default: 1)",
    )
    args = parser.parse_args()

    if not PDF_PATH.is_file():
        print(f"Lab manual PDF not found at {PDF_PATH}")
        return

    prompt = read_system_prompt()
    html_content = process_pdf(PDF_PATH, prompt, batch_size=args.batch_size)

    if html_content:
        OUTPUT_HTML.write_text(html_content, encoding="utf-8")
        print(f"Lab manual OCR completed. Output saved to {OUTPUT_HTML}")
    else:
        print("OCR failed or produced empty output.")

if __name__ == "__main__":
    main()