#!/usr/bin/env python3
"""Compatibility wrapper for download_canvas_submissions.py."""

from __future__ import annotations

import runpy
import sys
from pathlib import Path


if __name__ == "__main__":
    target = Path(__file__).with_name("download_canvas_submissions.py")
    sys.argv[0] = str(target)
    runpy.run_path(str(target), run_name="__main__")
