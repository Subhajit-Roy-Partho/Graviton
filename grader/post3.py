#!/usr/bin/env python3
"""Compatibility wrapper for post_course_grades.py."""

from __future__ import annotations

import runpy
import sys
from pathlib import Path


if __name__ == "__main__":
    target = Path(__file__).with_name("post_course_grades.py")
    sys.argv[0] = str(target)
    runpy.run_path(str(target), run_name="__main__")
