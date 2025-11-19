#!/usr/bin/env python3
"""
grade_submissions.py

Automates grading of lab submissions and post‑lab quiz answers.

Features
--------
* Loads configuration from ``.env``:
    - ``GRADER_ENDPOINT`` – base URL of the LLM grading service
    - ``GRADER_API_KEY``   – bearer token for authentication
    - ``GRADER_MODEL``     – model identifier to use
* Reads the OCR‑processed lab manual (``lab_manual.html``) and extracts a simple
  question reference (the first ``<h2>`` heading) for each lab grading request.
* Sends a grading request to the LLM endpoint using the system prompt from
  ``grading-system-prompt.txt``.
* Persists grades in the SQLite database (``physics_lab_grading.db``) in the
  ``lab_grades`` and ``postlab_grades`` tables.
* Provides a CLI entry‑point that runs both lab and post‑lab grading sequentially.
* Supports optional section filtering via ``--sections`` parameter to grade specific
  sections only.
"""

import os
import re
import sqlite3
import json
import argparse
from pathlib import Path
from typing import Optional, List
from concurrent.futures import ThreadPoolExecutor, as_completed
from threading import Lock
import queue

import requests

# ----------------------------------------------------------------------
# Configuration
# ----------------------------------------------------------------------
PROJECT_ROOT = Path(__file__).resolve().parent
ENV_PATH = PROJECT_ROOT / ".env"
LAB_MANUAL_PATH = PROJECT_ROOT / "lab_manual.html"
GRADING_PROMPT_PATH = PROJECT_ROOT / "grading-system-prompt.txt"
DB_PATH = PROJECT_ROOT / "physics_lab_grading.db"

# Rubric paths for detailed post-lab grading
RUBRIC_Q1_PATH = PROJECT_ROOT / "rubric-q1-objective.txt"
RUBRIC_Q2_PATH = PROJECT_ROOT / "rubric-q2-mass-transfer.txt"
RUBRIC_Q3_PATH = PROJECT_ROOT / "rubric-q3-prediction.txt"

# Question ID mapping (from PostLab CSV)
QUESTION_ID_MAP = {
    27129425: 1,  # Q1: Lab objective
    27129426: 2,  # Q2: Mass transfer
    27129427: 3,  # Q3: Predicted acceleration
}

# Load environment variables (fallback to defaults for local testing)
if ENV_PATH.is_file():
    try:
        from dotenv import load_dotenv

        load_dotenv(dotenv_path=ENV_PATH, override=True)
    except ImportError:
        # ``python-dotenv`` is optional – environment variables can be set manually.
        pass

GRADER_ENDPOINT = os.getenv(
    "GRADER_ENDPOINT", "https://nano-gpt.com/api/v1"
)  # default from task description
GRADER_API_KEY = os.getenv("GRADER_API_KEY", "")
GRADER_MODEL = os.getenv(
    "GRADER_MODEL", "openai/gpt-oss-120b"
)
GRADER_MODEL_MAX_TOKENS = int(os.getenv("GRADER_MODEL_MAX_TOKENS", "128000"))

# Aggregation settings for batch grading
AGGREGATOR = os.getenv("AGGREGATOR", "false").lower() == "true"
AGGREGATOR_LIMIT = float(os.getenv("AGGREGATOR_LIMIT", "0.8"))  # Fraction of max tokens to use

# Parallel processing settings
PARALLEL_PROCESSING = os.getenv("PARALLEL_PROCESSING", "true").lower() == "true"
PARALLEL_WORKERS = int(os.getenv("PARALLEL_WORKERS", "4"))  # Number of concurrent API requests

# ----------------------------------------------------------------------
# Helper utilities
# ----------------------------------------------------------------------


def read_file(path: Path) -> str:
    """Return the full text content of *path*."""
    return path.read_text(encoding="utf-8")


def identify_postlab_question(question_text: str) -> Optional[int]:
    """
    Identify which post-lab question (1, 2, or 3) based on question text.
    Returns question number (1-3) or None if not recognized.
    """
    question_lower = question_text.lower()

    # Q1: Objective of the lab
    if "objective" in question_lower and ("lab" in question_lower or "newton" in question_lower):
        return 1

    # Q2: Why transfer 10-g mass
    if ("10" in question_text or "ten" in question_lower) and \
       ("transfer" in question_lower or "moved" in question_lower) and \
       ("cart" in question_lower or "hanging" in question_lower):
        return 2

    # Q3: Predicted acceleration calculation
    if ("experiment 3" in question_lower or "part 3" in question_lower or "prediction" in question_lower) and \
       ("predict" in question_lower or "calculat" in question_lower) and \
       ("acceleration" in question_lower):
        return 3

    return None


def call_detailed_grader(rubric_prompt: str, question: str, answer: str) -> Optional[dict]:
    """
    Send grading request with detailed rubric and parse JSON response.
    Returns dict with 'score' and 'comment' or None on failure.
    """
    user_content = f"[Question]: {question}\n[Student's Answer]: {answer}"
    payload = {
        "model": GRADER_MODEL,
        "messages": [
            {"role": "system", "content": rubric_prompt},
            {"role": "user", "content": user_content},
        ],
        "max_tokens": GRADER_MODEL_MAX_TOKENS,
    }

    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {GRADER_API_KEY}",
    }

    try:
        response = requests.post(
            f"{GRADER_ENDPOINT.rstrip('/')}/chat/completions",
            json=payload,
            headers=headers,
            timeout=30,
        )
        response.raise_for_status()
        data = response.json()
        content = (
            data.get("choices", [{}])[0].get("message", {}).get("content", "")
        )

        # Parse JSON response
        # Extract JSON from response (handle cases where LLM adds extra text)
        json_match = re.search(r'\{[^}]+\}', content, re.DOTALL)
        if json_match:
            result = json.loads(json_match.group(0))
            return result
        else:
            print(f"Could not parse JSON from grader response: {content}")
            return None

    except requests.exceptions.HTTPError as e:
        print(f"Detailed grader request failed with HTTP {e.response.status_code}: {e.response.text}")
        return None
    except Exception as e:
        print(f"Detailed grader request failed: {e}")
        return None


def call_batch_grader(batch_items: List[dict]) -> List[Optional[dict]]:
    """
    Send multiple grading requests in a single API call.

    Args:
        batch_items: List of dicts with keys: 'rubric_prompt', 'question', 'answer', 'student_id', 'q_num'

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
        "model": GRADER_MODEL,
        "messages": [
            {"role": "system", "content": batch_prompt},
            {"role": "user", "content": user_content},
        ],
        "max_tokens": GRADER_MODEL_MAX_TOKENS,
    }

    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {GRADER_API_KEY}",
    }

    try:
        response = requests.post(
            f"{GRADER_ENDPOINT.rstrip('/')}/chat/completions",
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
        # Look for array pattern [...]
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
            print(f"Could not parse JSON array from batch grader response: {content[:200]}...")
            return [None] * len(batch_items)

    except requests.exceptions.HTTPError as e:
        print(f"Batch grader request failed with HTTP {e.response.status_code}: {e.response.text}")
        return [None] * len(batch_items)
    except Exception as e:
        print(f"Batch grader request failed: {e}")
        return [None] * len(batch_items)


def call_batch_grader_parallel(batch_list: List[List[dict]]) -> List[List[Optional[dict]]]:
    """
    Process multiple batches in parallel using thread pool.

    Args:
        batch_list: List of batches, where each batch is a list of items to grade

    Returns:
        List of results lists, corresponding to each batch in the same order
    """
    if not batch_list:
        return []

    if not PARALLEL_PROCESSING or len(batch_list) == 1:
        # Fall back to sequential processing
        return [call_batch_grader(batch) for batch in batch_list]

    results_list = [None] * len(batch_list)
    results_lock = Lock()

    def process_batch_wrapper(batch_with_index):
        """Wrapper to process a single batch and store result with index."""
        batch_idx, batch = batch_with_index
        batch_results = call_batch_grader(batch)

        with results_lock:
            results_list[batch_idx] = batch_results

        return batch_idx, batch_results

    num_workers = min(PARALLEL_WORKERS, len(batch_list))
    print(f"\n🔄 Parallel Processing: Submitting {len(batch_list)} batches to {num_workers} workers")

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

    print(f"📊 Parallel Processing Complete: {completed} batches succeeded, {failed} failed\n")

    return results_list


def extract_question_reference(manual_html: str) -> str:
    """
    Very simple heuristic: return the text of the first <h2> element.
    If none is found, fall back to a generic placeholder.
    """
    match = re.search(r"<h2[^>]*>(.*?)</h2>", manual_html, re.IGNORECASE | re.DOTALL)
    if match:
        # Strip any remaining HTML tags inside the heading.
        text = re.sub(r"<[^>]+>", "", match.group(1))
        return text.strip()
    return "Lab Question"


def build_grading_payload(
    system_prompt: str, question: str, answer: str, rubric: Optional[str] = None
) -> dict:
    """
    Construct the payload expected by the LLM grading endpoint.
    The endpoint follows the OpenAI chat‑completion schema.
    """
    user_content = f"[Question]: {question}\n[Student's Answer]: {answer}"
    if rubric:
        user_content += f"\n[Rubric]: {rubric}"

    return {
        "model": GRADER_MODEL,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_content},
        ],
        "max_tokens": GRADER_MODEL_MAX_TOKENS,
    }


def call_grader(payload: dict) -> Optional[int]:
    """
    Send *payload* to the grading service and return the numeric score (1‑5).
    Returns ``None`` on failure or if the response cannot be parsed.
    """
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {GRADER_API_KEY}",
    }
    try:
        response = requests.post(
            f"{GRADER_ENDPOINT.rstrip('/')}/chat/completions",
            json=payload,
            headers=headers,
            timeout=30,
        )
        response.raise_for_status()
        data = response.json()
        # Expected location of the model's answer:
        content = (
            data.get("choices", [{}])[0].get("message", {}).get("content", "")
        )
        # The prompt guarantees a single digit.
        score_str = re.search(r"\b([1-5])\b", content)
        if score_str:
            return int(score_str.group(1))
    except Exception as e:
        print(f"Grader request failed: {e}")
    return None


# ----------------------------------------------------------------------
# Lab grading
# ----------------------------------------------------------------------


def grade_lab_submissions(sections: Optional[List[int]] = None, override_scores: bool = False) -> None:
    """Grade each lab submission and store the result in ``lab_grades``.

    Args:
        sections: Optional list of section IDs to filter grading. If None, grades all sections.
        override_scores: If True, re-grade already graded submissions. If False, only grade ungraded ones.
    """
    # Load static resources once.
    if not LAB_MANUAL_PATH.is_file():
        print(f"Lab manual not found at {LAB_MANUAL_PATH}")
        print("Skipping lab grading. To enable lab grading, run: python3 process_lab_manual.py")
        return

    manual_html = read_file(LAB_MANUAL_PATH)
    question_ref = extract_question_reference(manual_html)
    system_prompt = read_file(GRADING_PROMPT_PATH)

    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    # Fetch submissions based on override_scores flag
    if override_scores:
        # Grade all submissions (including already graded ones)
        if sections:
            placeholders = ",".join("?" * len(sections))
            query = f"""
                SELECT s.id, s.student_id, s.html_content
                FROM submissions s
                JOIN students st ON s.student_id = st.id
                WHERE st.section_id IN ({placeholders})
            """
            cur.execute(query, sections)
        else:
            cur.execute(
                """
                SELECT s.id, s.student_id, s.html_content
                FROM submissions s
                """
            )
    else:
        # Only grade submissions that have not yet been graded
        if sections:
            placeholders = ",".join("?" * len(sections))
            query = f"""
                SELECT s.id, s.student_id, s.html_content
                FROM submissions s
                JOIN students st ON s.student_id = st.id
                LEFT JOIN lab_grades g ON s.student_id = g.student_id
                WHERE g.id IS NULL AND st.section_id IN ({placeholders})
            """
            cur.execute(query, sections)
        else:
            cur.execute(
                """
                SELECT s.id, s.student_id, s.html_content
                FROM submissions s
                LEFT JOIN lab_grades g ON s.student_id = g.student_id
                WHERE g.id IS NULL
                """
            )
    rows = cur.fetchall()

    for sub_id, student_id, html_answer in rows:
        payload = build_grading_payload(
            system_prompt=system_prompt,
            question=question_ref,
            answer=html_answer,
        )
        score = call_grader(payload)
        if score is None:
            print(
                f"Skipping submission {sub_id} (student {student_id}) – no valid score."
            )
            continue

        # If override mode, delete existing grade first
        if override_scores:
            cur.execute(
                """
                DELETE FROM lab_grades WHERE student_id = ?
                """,
                (student_id,)
            )

        cur.execute(
            """
            INSERT INTO lab_grades (student_id, question_reference, score, grader_notes)
            VALUES (?, ?, ?, NULL)
            """,
            (student_id, question_ref, score),
        )
        conn.commit()
        print(
            f"Lab graded: student_id={student_id}, score={score}, question='{question_ref[:30]}...'"
        )

    conn.close()


# ----------------------------------------------------------------------
# Post‑lab grading
# ----------------------------------------------------------------------


def grade_postlab_answers(sections: Optional[List[int]] = None, override_scores: bool = False) -> None:
    """Grade each post‑lab answer using detailed rubrics and store results in ``postlab_grades``.

    Stores one row per student with q1_score, q2_score, and q3_score populated as answers are graded.

    Args:
        sections: Optional list of section IDs to filter grading. If None, grades all sections.
        override_scores: If True, re-grade already graded answers. If False, only grade ungraded ones.
    """
    # Load rubrics
    rubrics = {
        1: read_file(RUBRIC_Q1_PATH),
        2: read_file(RUBRIC_Q2_PATH),
        3: read_file(RUBRIC_Q3_PATH),
    }

    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    # Fetch answers based on override_scores flag
    if override_scores:
        # Grade all answers (including already graded ones)
        if sections:
            placeholders = ",".join("?" * len(sections))
            query = f"""
                SELECT a.id, a.student_id, a.question_id, q.question_text, a.answer_text
                FROM postlab_answers a
                JOIN postlab_questions q ON a.question_id = q.id
                JOIN students st ON a.student_id = st.id
                WHERE st.section_id IN ({placeholders})
            """
            cur.execute(query, sections)
        else:
            cur.execute(
                """
                SELECT a.id, a.student_id, a.question_id, q.question_text, a.answer_text
                FROM postlab_answers a
                JOIN postlab_questions q ON a.question_id = q.id
                """
            )
    else:
        # Grade answers for questions not yet graded for each student
        # A student might have Q1 and Q2 graded but not Q3, so we check per-question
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
                    AND (
                        (a.question_id = 27129425 AND g.q1_score IS NOT NULL) OR
                        (a.question_id = 27129426 AND g.q2_score IS NOT NULL) OR
                        (a.question_id = 27129427 AND g.q3_score IS NOT NULL)
                    )
                )
                AND st.section_id IN ({placeholders})
            """
            cur.execute(query, sections)
        else:
            cur.execute(
                """
                SELECT a.id, a.student_id, a.question_id, q.question_text, a.answer_text
                FROM postlab_answers a
                JOIN postlab_questions q ON a.question_id = q.id
                WHERE NOT EXISTS (
                    SELECT 1 FROM postlab_grades g
                    WHERE g.student_id = a.student_id
                    AND (
                        (a.question_id = 27129425 AND g.q1_score IS NOT NULL) OR
                        (a.question_id = 27129426 AND g.q2_score IS NOT NULL) OR
                        (a.question_id = 27129427 AND g.q3_score IS NOT NULL)
                    )
                )
                """
            )
    rows = cur.fetchall()

    if AGGREGATOR:
        # Batch grading mode
        print(f"Using batch grading mode (AGGREGATOR=true, limit={AGGREGATOR_LIMIT})")
        _grade_postlab_batch(rows, rubrics, conn, cur)
    else:
        # Individual grading mode (original behavior)
        print("Using individual grading mode (AGGREGATOR=false)")
        _grade_postlab_individual(rows, rubrics, conn, cur, override_scores)

    conn.close()


def _grade_answer_item(item_data: dict) -> dict:
    """
    Grade a single answer item (used for parallel processing).

    Args:
        item_data: Dict with keys: answer_id, student_id, question_id, question_text, answer_text, q_num, rubric_prompt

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

        if rubric_prompt:
            # Use detailed rubric grading
            result = call_detailed_grader(
                rubric_prompt=rubric_prompt,
                question=question_text,
                answer=answer_text
            )
        else:
            # Use generic grading
            system_prompt = read_file(GRADING_PROMPT_PATH)
            result = call_detailed_grader(
                rubric_prompt=system_prompt,
                question=question_text,
                answer=answer_text
            )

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


def _grade_postlab_individual_parallel(rows, rubrics, conn, cur):
    """Grade post-lab answers in parallel using thread pool."""

    # Prepare all items for parallel processing
    items_to_grade = []
    for answer_id, student_id, question_id, question_text, answer_text in rows:
        q_num = QUESTION_ID_MAP.get(question_id)
        rubric_prompt = rubrics.get(q_num) if q_num else None

        items_to_grade.append({
            'answer_id': answer_id,
            'student_id': student_id,
            'question_id': question_id,
            'question_text': question_text,
            'answer_text': answer_text,
            'q_num': q_num,
            'rubric_prompt': rubric_prompt
        })

    if not items_to_grade:
        return

    # Determine if we should use parallel
    use_parallel = PARALLEL_PROCESSING and len(items_to_grade) > 1
    num_workers = min(PARALLEL_WORKERS, len(items_to_grade))

    if use_parallel:
        print(f"\n🔄 Parallel Processing: Grading {len(items_to_grade)} answers with {num_workers} workers")

        with ThreadPoolExecutor(max_workers=num_workers) as executor:
            futures = {executor.submit(_grade_answer_item, item): item for item in items_to_grade}

            graded_count = 0
            failed_count = 0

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
                detailed_score = result_data['result'].get("score", 0)
                comment = result_data['result'].get("comment", "")
                max_points = 3 if q_num in [1, 2] else 4

                _store_postlab_grade(cur, conn, student_id, q_num, detailed_score, comment)
                print(f"✅ Graded: Student {student_id} - Q{q_num} = {detailed_score}/{max_points} pts")
                graded_count += 1

        print(f"\n📊 Parallel Grading Complete: {graded_count} graded, {failed_count} failed\n")

    else:
        # Sequential fallback
        print(f"\n⏳ Sequential Grading: Grading {len(items_to_grade)} answers")
        graded_count = 0
        failed_count = 0

        for item in items_to_grade:
            result_data = _grade_answer_item(item)

            if result_data['error']:
                failed_count += 1
                print(f"❌ Failed: Student {result_data['student_id']}, Answer {result_data['answer_id']} - {result_data['error']}")
                continue

            if result_data['result'] is None:
                failed_count += 1
                print(f"❌ Failed: Student {result_data['student_id']}, Q{result_data['q_num']} - No result returned")
                continue

            student_id = result_data['student_id']
            q_num = result_data['q_num']
            detailed_score = result_data['result'].get("score", 0)
            comment = result_data['result'].get("comment", "")
            max_points = 3 if q_num in [1, 2] else 4

            _store_postlab_grade(cur, conn, student_id, q_num, detailed_score, comment)
            print(f"✅ Graded: Student {student_id} - Q{q_num} = {detailed_score}/{max_points} pts")
            graded_count += 1

        print(f"\n📊 Grading Complete: {graded_count} graded, {failed_count} failed\n")


def _grade_postlab_individual(rows, rubrics, conn, cur, override_scores):
    """Grade post-lab answers one by one (original behavior)."""
    # Use parallel if enabled, otherwise sequential
    if PARALLEL_PROCESSING:
        _grade_postlab_individual_parallel(rows, rubrics, conn, cur)
        return

    for answer_id, student_id, question_id, question_text, answer_text in rows:
        # Map question_id to question number (Q1, Q2, or Q3)
        q_num = QUESTION_ID_MAP.get(question_id)

        if q_num and q_num in rubrics:
            # Use detailed rubric grading
            result = call_detailed_grader(
                rubric_prompt=rubrics[q_num],
                question=question_text,
                answer=answer_text
            )

            if result is None:
                print(
                    f"Skipping post‑lab answer {answer_id} (student {student_id}, Q{q_num}) – grading failed."
                )
                continue

            detailed_score = result.get("score", 0)
            comment = result.get("comment", "")

            # Max points for each question
            max_points = 3 if q_num in [1, 2] else 4

            # Use UPSERT to update or insert one row per student
            # Calculate total_score as sum of all question scores
            if q_num == 1:
                cur.execute(
                    """
                    INSERT INTO postlab_grades (student_id, q1_score, q1_comment, total_score, updated_at)
                    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
                    ON CONFLICT(student_id) DO UPDATE SET
                        q1_score = excluded.q1_score,
                        q1_comment = excluded.q1_comment,
                        total_score = COALESCE(excluded.q1_score, 0) + COALESCE(postlab_grades.q2_score, 0) + COALESCE(postlab_grades.q3_score, 0),
                        updated_at = CURRENT_TIMESTAMP
                    """,
                    (student_id, detailed_score, comment, detailed_score),
                )
            elif q_num == 2:
                cur.execute(
                    """
                    INSERT INTO postlab_grades (student_id, q2_score, q2_comment, total_score, updated_at)
                    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
                    ON CONFLICT(student_id) DO UPDATE SET
                        q2_score = excluded.q2_score,
                        q2_comment = excluded.q2_comment,
                        total_score = COALESCE(postlab_grades.q1_score, 0) + COALESCE(excluded.q2_score, 0) + COALESCE(postlab_grades.q3_score, 0),
                        updated_at = CURRENT_TIMESTAMP
                    """,
                    (student_id, detailed_score, comment, detailed_score),
                )
            elif q_num == 3:
                cur.execute(
                    """
                    INSERT INTO postlab_grades (student_id, q3_score, q3_comment, total_score, updated_at)
                    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
                    ON CONFLICT(student_id) DO UPDATE SET
                        q3_score = excluded.q3_score,
                        q3_comment = excluded.q3_comment,
                        total_score = COALESCE(postlab_grades.q1_score, 0) + COALESCE(postlab_grades.q2_score, 0) + COALESCE(excluded.q3_score, 0),
                        updated_at = CURRENT_TIMESTAMP
                    """,
                    (student_id, detailed_score, comment, detailed_score),
                )

            conn.commit()
            print(
                f"Post‑lab Q{q_num} graded: student_id={student_id}, score={detailed_score}/{max_points}, comment='{comment[:50]}...'"
            )

        else:
            # Fallback to generic grading for unrecognized question IDs
            print(
                f"Warning: Question ID {question_id} not in mapping (expected 27129425, 27129426, or 27129427). Using generic rubric for student {student_id}"
            )
            system_prompt = read_file(GRADING_PROMPT_PATH)
            payload = build_grading_payload(
                system_prompt=system_prompt,
                question=question_text,
                answer=answer_text,
            )
            score = call_grader(payload)
            if score is None:
                print(f"Skipping post‑lab answer {answer_id} (student {student_id}) – no valid score.")
                continue

            # If override mode, delete existing grade first
            if override_scores:
                cur.execute(
                    """
                    DELETE FROM postlab_grades
                    WHERE student_id = ? AND question_id = ?
                    """,
                    (student_id, question_id)
                )

            cur.execute(
                """
                INSERT INTO postlab_grades (student_id, question_id, score)
                VALUES (?, ?, ?)
                """,
                (student_id, question_id, score),
            )
            conn.commit()
            print(
                f"Post‑lab graded (generic): student_id={student_id}, question_id={question_id}, score={score}"
            )



def _store_postlab_grade(cur, conn, student_id, q_num, detailed_score, comment):
    """Helper to store post-lab grade in database."""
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
            (detailed_score, comment, student_id),
        )
    elif q_num == 2:
        cur.execute(
            """
            UPDATE postlab_grades
            SET q2_score = ?, q2_comment = ?, updated_at = CURRENT_TIMESTAMP
            WHERE student_id = ?
            """,
            (detailed_score, comment, student_id),
        )
    elif q_num == 3:
        cur.execute(
            """
            UPDATE postlab_grades
            SET q3_score = ?, q3_comment = ?, updated_at = CURRENT_TIMESTAMP
            WHERE student_id = ?
            """,
            (detailed_score, comment, student_id),
        )

    # Calculate and update total_score as sum of all question scores
    cur.execute(
        """
        UPDATE postlab_grades
        SET total_score = COALESCE(q1_score, 0) + COALESCE(q2_score, 0) + COALESCE(q3_score, 0),
            updated_at = CURRENT_TIMESTAMP
        WHERE student_id = ?
        """,
        (student_id,)
    )
    conn.commit()


def _grade_postlab_batch(rows, rubrics, conn, cur):
    """Grade post-lab answers in batches for efficiency with optional parallel processing."""
    # Estimate tokens per item (rough approximation: 4 chars = 1 token)
    max_batch_tokens = int(GRADER_MODEL_MAX_TOKENS * AGGREGATOR_LIMIT)

    # Collect all batches first for parallel processing
    all_batches = []
    all_batch_metadata = []

    batch = []
    batch_metadata = []
    current_batch_size = 0

    # First pass: collect all batches
    for answer_id, student_id, question_id, question_text, answer_text in rows:
        q_num = QUESTION_ID_MAP.get(question_id)

        if q_num and q_num in rubrics:
            # Estimate size of this item
            item_text = rubrics[q_num] + question_text + answer_text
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
                'rubric_prompt': rubrics[q_num],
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

        else:
            # Process current batch before handling unrecognized question
            if batch:
                all_batches.append(batch)
                all_batch_metadata.append(batch_metadata)
                batch = []
                batch_metadata = []
                current_batch_size = 0

            # Handle unrecognized question with generic grading
            print(f"Warning: Question ID {question_id} not in mapping. Using generic rubric for student {student_id}")
            system_prompt = read_file(GRADING_PROMPT_PATH)

            result = call_detailed_grader(system_prompt, question_text, answer_text)
            if result:
                # For unrecognized questions, map to appropriate question number if possible
                fallback_q_num = identify_postlab_question(question_text)
                if fallback_q_num:
                    _store_postlab_grade(cur, conn, student_id, fallback_q_num, result.get("score", 0), result.get("comment", ""))

    # Don't forget the last batch
    if batch:
        all_batches.append(batch)
        all_batch_metadata.append(batch_metadata)

    # Process all batches (sequentially or in parallel)
    if not all_batches:
        return

    print(f"\n📦 Total batches to process: {len(all_batches)}")
    if PARALLEL_PROCESSING and len(all_batches) > 1:
        print(f"🔄 Using parallel processing with {PARALLEL_WORKERS} workers")
        batch_results_list = call_batch_grader_parallel(all_batches)
    else:
        print("⏳ Using sequential batch processing")
        batch_results_list = [call_batch_grader(batch) for batch in all_batches]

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

            detailed_score = result.get("score", 0)
            comment = result.get("comment", "")

            # Map detailed score to 1-5 scale
            max_points = 3 if q_num in [1, 2] else 4
            normalized_score = round((detailed_score / max_points) * 5)
            normalized_score = max(1, min(5, normalized_score))

            _store_postlab_grade(cur, conn, student_id, q_num, detailed_score, comment)

            print(f"✅ GRADED (batch {batch_idx+1}, position {result_idx+1}): Student {student_id} - Q{q_num} = {detailed_score}/{max_points} pts")
            successful += 1

        print(f"📊 Batch {batch_idx+1} Summary: {successful} graded, {failed} failed")


# ----------------------------------------------------------------------
# CLI entry point
# ----------------------------------------------------------------------


def main() -> None:
    """Run the full grading pipeline."""
    parser = argparse.ArgumentParser(
        description="Grade lab submissions and post-lab quiz answers.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # Grade both labs and post-labs for all sections
  python grade_submissions.py

  # Grade only specific sections
  python grade_submissions.py --sections 1123 2234 3345

  # Grade only lab submissions
  python grade_submissions.py --only-labs

  # Grade only post-lab quizzes
  python grade_submissions.py --only-postlabs

  # Grade only labs for specific sections
  python grade_submissions.py --only-labs --sections 1123 2234

  # Re-grade already graded submissions (override existing grades)
  python grade_submissions.py --override-scores
        """
    )
    parser.add_argument(
        "--sections",
        type=int,
        nargs="*",
        default=None,
        help="Section IDs to grade. If not provided, grades all sections. Example: --sections 1123 2234"
    )
    parser.add_argument(
        "--only-labs",
        action="store_true",
        help="Grade only lab submissions (skip post-lab quizzes)"
    )
    parser.add_argument(
        "--only-postlabs",
        action="store_true",
        help="Grade only post-lab quizzes (skip lab submissions)"
    )
    parser.add_argument(
        "--override-scores",
        action="store_true",
        help="Re-grade already graded submissions (by default, only ungraded submissions are graded)"
    )

    args = parser.parse_args()

    sections = args.sections if args.sections else None
    override_scores = args.override_scores

    # Determine what to grade
    grade_labs = not args.only_postlabs  # Grade labs unless only postlabs requested
    grade_postlabs = not args.only_labs  # Grade postlabs unless only labs requested

    if sections:
        print(f"Grading only sections: {sections}")
    else:
        print("Grading all sections")

    if override_scores:
        print("Override mode: Re-grading already graded submissions")

    if grade_labs:
        print("Starting lab grading...")
        grade_lab_submissions(sections=sections, override_scores=override_scores)
        print("Lab grading completed.\n")
    else:
        print("Skipping lab grading (--only-postlabs specified).\n")

    if grade_postlabs:
        print("Starting post‑lab grading...")
        grade_postlab_answers(sections=sections, override_scores=override_scores)
        print("Post‑lab grading completed.")
    else:
        print("Skipping post‑lab grading (--only-labs specified).")


if __name__ == "__main__":
    main()