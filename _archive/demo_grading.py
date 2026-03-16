#!/usr/bin/env python3
"""
╔══════════════════════════════════════════════════════════════════╗
║         GRAVITON2  GRADING  PIPELINE  —  INTERACTIVE  DEMO     ║
╠══════════════════════════════════════════════════════════════════╣
║  This script simulates the ENTIRE grading pipeline locally      ║
║  with ZERO external dependencies (no DB, no LLM, no Canvas).   ║
║                                                                  ║
║  It shows you exactly what happens at every step, using the     ║
║  real rubric YAML and realistic mock student answers.           ║
╚══════════════════════════════════════════════════════════════════╝

Usage:
    python demo_grading.py
"""

import json
import textwrap
import time
import random
import os
import sys

try:
    import yaml
except ImportError:
    yaml = None

# ─────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────

BOLD   = "\033[1m"
DIM    = "\033[2m"
GREEN  = "\033[92m"
YELLOW = "\033[93m"
CYAN   = "\033[96m"
RED    = "\033[91m"
RESET  = "\033[0m"

def banner(title: str):
    width = 64
    print()
    print(f"{CYAN}{'═' * width}{RESET}")
    print(f"{CYAN}  {BOLD}{title}{RESET}")
    print(f"{CYAN}{'═' * width}{RESET}")
    print()

def step(n: int, title: str):
    print(f"\n  {GREEN}{BOLD}┌─ Step {n}: {title}{RESET}")
    print(f"  {GREEN}│{RESET}")

def info(text: str, indent=4):
    for line in text.strip().splitlines():
        print(f"  {GREEN}│{RESET}{' ' * indent}{line}")

def done(msg: str = "Done"):
    print(f"  {GREEN}│{RESET}")
    print(f"  {GREEN}└─ ✅ {msg}{RESET}\n")

def pause(msg="Press Enter to continue to the next step..."):
    if "--no-pause" in sys.argv:
        print()
        return
    input(f"\n  {DIM}⏎  {msg}{RESET}")

# ─────────────────────────────────────────────────────────────────
# Load the REAL rubric YAML
# ─────────────────────────────────────────────────────────────────

RUBRIC_PATH = os.path.join(
    os.path.dirname(__file__),
    "Graviton2", "Submission", "MeasurementOfTable", "main.yaml"
)

def load_rubric():
    if yaml and os.path.exists(RUBRIC_PATH):
        with open(RUBRIC_PATH) as f:
            parsed = yaml.safe_load(f)
        rubric_dict = parsed["grading"]["rubric"]
        total = parsed["grading"]["total_points"]
        return total, rubric_dict
    else:
        # Fallback: hardcoded full rubric so the demo still matches the
        # Measurement of Table grading flow when PyYAML is unavailable.
        return 24, {
            "theory_concepts": {
                "title": "Theory and Concepts",
                "points": 2,
                "keys": ["obj_concepts"],
                "description": "1 pt for lab goal, 1 pt for statistical idea.",
            },
            "wooden_measurements": {
                "title": "Wooden Stick Measurements",
                "points": 3,
                "keys": ["data_wooden_0_0","data_wooden_1_0","data_wooden_0_1",
                         "data_wooden_1_1","data_wooden_0_2","data_wooden_1_2"],
                "description": "1 pt completion, 1 pt reasonableness, 1 pt units.",
            },
            "uncertainty_wooden": {
                "title": "Uncertainty Calculation (Wooden Stick)",
                "points": 2,
                "keys": ["calc_uncertainty_wooden"],
                "description": "1 pt correct formula, 1 pt calculation logic.",
            },
            "std_dev_distribution": {
                "title": "Standard Deviation & Normal Distribution",
                "points": 4,
                "keys": ["calc_percent_sigma", "data_std_dist_0_0", "data_std_dist_0_1",
                         "data_std_dist_1_0", "data_std_dist_1_1"],
                "description": "2 pts for 1-sigma, 2 pts for 2-sigma interpretation/calculation.",
            },
            "area_estimation": {
                "title": "Area Estimation (Wooden Stick)",
                "points": 1,
                "keys": ["area_est"],
                "description": "1 pt for applying Area = Length * Width using wooden-stick mean values.",
            },
            "meter_measurements": {
                "title": "Meter Stick Measurements",
                "points": 2,
                "keys": ["data_meter_0_0", "data_meter_1_0", "data_meter_0_1", "data_meter_1_1"],
                "description": "1 pt for measured dimensions, 1 pt for plausible instrument uncertainty.",
            },
            "area_calculation": {
                "title": "Area Calculation (Meter Stick)",
                "points": 1,
                "keys": ["area_calc"],
                "description": "1 pt for correct Area = Length * Width method with meter-stick values.",
            },
            "error_propagation": {
                "title": "Error Propagation",
                "points": 3,
                "keys": ["calc_error_prop"],
                "description": "1 pt formula, 1 pt substitution/setup, 1 pt reasonable final result.",
            },
            "discrepancy_uncertainty": {
                "title": "Discrepancy & Relative Uncertainty",
                "points": 2,
                "keys": ["percent_discrepancy", "relative_uncertainty"],
                "description": "1 pt for percent discrepancy, 1 pt for relative uncertainty.",
            },
            "conclusion": {
                "title": "Conclusion",
                "points": 4,
                "keys": ["conclusion"],
                "description": "1 pt normal dist, 1 pt comparison, 1 pt overlap, 1 pt errors.",
            },
        }

# ─────────────────────────────────────────────────────────────────
# Mock student answers (what the DB would store)
# ─────────────────────────────────────────────────────────────────

MOCK_STUDENT_ANSWERS = {
    # Theory & Concepts
    "obj_concepts": (
        "The goal of this lab is to understand measurement uncertainty "
        "and significant figures. We use repeated trials and compute the "
        "mean and standard deviation to quantify precision."
    ),
    # Wooden Stick Measurements (6 cells: L1,W1, L2,W2, L3,W3)
    "data_wooden_0_0": "72.5",    # Length trial 1
    "data_wooden_1_0": "48.2",    # Width trial 1
    "data_wooden_0_1": "73.0",    # Length trial 2
    "data_wooden_1_1": "47.9",    # Width trial 2
    "data_wooden_0_2": "72.8",    # Length trial 3
    "data_wooden_1_2": "48.4",    # Width trial 3
    # Uncertainty
    "calc_uncertainty_wooden": (
        "sigma = 0.25 cm, N = 3, sigma_mean = 0.25 / sqrt(3) = 0.144 cm"
    ),
    # Std Dev & Distribution
    "calc_percent_sigma": "68%",
    "data_std_dist_0_0": "2",
    "data_std_dist_0_1": "66.7%",
    "data_std_dist_1_0": "3",
    "data_std_dist_1_1": "100%",
    # Area Estimation
    "area_est": "72.77 * 48.17 = 3505 cm^2",
    # Meter Stick Measurements
    "data_meter_0_0": "72.65",    # Length
    "data_meter_1_0": "48.10",    # Width
    "data_meter_0_1": "0.05",     # Uncertainty Length
    "data_meter_1_1": "0.05",     # Uncertainty Width
    # Area Calculation
    "area_calc": "72.65 * 48.10 = 3494.5 cm^2",
    # Error Propagation
    "calc_error_prop": (
        "dA/A = sqrt((0.05/72.65)^2 + (0.05/48.10)^2) = 0.00119, "
        "dA = 3494.5 * 0.00119 = 4.16 cm^2"
    ),
    # Discrepancy & Uncertainty
    "percent_discrepancy": "|(3505 - 3494.5)| / 3494.5 * 100 = 0.30%",
    "relative_uncertainty": "4.16 / 3494.5 * 100 = 0.12%",
    # Conclusion
    "conclusion": (
        "Our data does appear to be roughly normally distributed based on "
        "the sigma counts. The wooden stick estimates are close to the meter "
        "stick values, and the percent discrepancy of 0.3% is within the "
        "relative uncertainty range. The main sources of error are parallax "
        "when reading the wooden stick and human estimation of sub-divisions."
    ),
}

# ─────────────────────────────────────────────────────────────────
# Simulated LLM grading (mimics what grade-lab1.js does)
# ─────────────────────────────────────────────────────────────────

# Pre-baked "LLM responses" so the demo is deterministic
MOCK_LLM_RESPONSES = {
    "theory_concepts":        {"score": 2,   "comment": ""},
    "wooden_measurements":    {"score": 3,   "comment": ""},
    "uncertainty_wooden":     {"score": 2,   "comment": ""},
    "std_dev_distribution":   {"score": 3,   "comment": "1-sigma count is correct but 2-sigma explanation is incomplete."},
    "area_estimation":        {"score": 1,   "comment": ""},
    "meter_measurements":     {"score": 2,   "comment": ""},
    "area_calculation":       {"score": 1,   "comment": ""},
    "error_propagation":      {"score": 2.5, "comment": "Correct formula and setup; minor rounding in final answer."},
    "discrepancy_uncertainty": {"score": 2,  "comment": ""},
    "conclusion":             {"score": 3,   "comment": "Good comparison but did not explicitly state whether uncertainty intervals overlap."},
}


def simulate_llm_call(prompt: str, section_id: str) -> dict:
    """Simulates the LLM API call with a fake typing delay."""
    # Show a spinner to represent the API call
    chars = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"
    delay = random.uniform(0.3, 0.8)
    iterations = int(delay / 0.05)
    for i in range(iterations):
        print(f"\r  {GREEN}│{RESET}      {YELLOW}{chars[i % len(chars)]} Calling LLM...{RESET}", end="", flush=True)
        time.sleep(0.05)
    print(f"\r  {GREEN}│{RESET}      ✓ LLM responded       ")

    return MOCK_LLM_RESPONSES.get(section_id, {"score": 0, "comment": "Section not found"})


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# MAIN DEMO
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def main():
    banner("GRAVITON2 GRADING PIPELINE — INTERACTIVE DEMO")

    print(textwrap.dedent(f"""\
        {DIM}This demo walks you through the exact same steps that happen
        in production, but using mock data so you can see it locally.

        There are 5 steps:{RESET}

          1. Student submits worksheet answers  →  saved to DB
          2. Rubric YAML is loaded              →  defines grading contract
          3. For each section, an LLM prompt     →  is built & sent
          4. Scores are collected & stored       →  in the database
          5. Grades posted to Canvas             →  student sees result
    """))

    pause("Press Enter to start the demo...")

    # ─────────── STEP 1: Submission ───────────
    step(1, "Student submits their worksheet")
    info("A student fills out the interactive worksheet in the browser.")
    info("When they click Submit, the browser sends a POST request:")
    info("")
    info(f"  {BOLD}POST /api/grade/submission/lab-01/student-alice{RESET}")
    info("")
    info("The request body is the answers JSON blob:")
    info("")

    # Show a compact slice of the answers
    preview_keys = ["obj_concepts", "data_wooden_0_0", "data_wooden_1_0",
                    "calc_uncertainty_wooden", "conclusion"]
    preview = {}
    for k in preview_keys:
        val = MOCK_STUDENT_ANSWERS[k]
        preview[k] = val[:60] + "…" if len(val) > 60 else val
    info(json.dumps(preview, indent=2))

    info("")
    info(f"The server validates auth, checks attempt limits, and writes")
    info(f"this into the {BOLD}submissions{RESET} table with status='submitted'.")
    done("Submission saved to database")

    pause()

    # ─────────── STEP 2: Load Rubric ───────────
    step(2, "Load the rubric from YAML")

    total_points, rubric = load_rubric()
    section_list = []
    for sid, sec in rubric.items():
        section_list.append({
            "sectionId": sid,
            "title": sec["title"],
            "points": sec["points"],
            "keys": sec.get("keys", []),
            "description": sec.get("description", ""),
        })

    info(f"Loaded from: Submission/MeasurementOfTable/main.yaml")
    info(f"Total points: {BOLD}{total_points}{RESET}")
    info(f"Sections:     {BOLD}{len(section_list)}{RESET}")
    info("")

    header = f"  {'Section':<35} {'Points':>6}   Keys"
    info(f"{BOLD}{header}{RESET}")
    info(f"  {'─' * 70}")
    for s in section_list:
        keys_preview = ", ".join(s["keys"][:3])
        if len(s["keys"]) > 3:
            keys_preview += f" (+{len(s['keys'])-3} more)"
        info(f"  {s['title']:<35} {s['points']:>6}   {keys_preview}")

    info("")
    info("Each section's 'keys' map directly to fields in the student's")
    info("answers JSON. The 'description' becomes the LLM rubric prompt.")
    done("Rubric loaded")

    pause()

    # ─────────── STEP 3 & 4: Grade each section ───────────
    step(3, "Grade each section via LLM")
    info("For each rubric section, we:")
    info("  a) Pull the student's answer values for that section's keys")
    info("  b) Build a prompt with the rubric + student response")
    info("  c) Send the prompt to the LLM")
    info("  d) Parse the JSON response → { score, comment }")
    info("")

    results = []

    for i, section in enumerate(section_list):
        sid = section["sectionId"]
        title = section["title"]
        pts = section["points"]
        keys = section["keys"]

        print(f"  {GREEN}│{RESET}")
        print(f"  {GREEN}│{RESET}  {BOLD}── Section {i+1}/{len(section_list)}: {title} ({pts} pts) ──{RESET}")

        # a) Pull answers
        student_values = {}
        for k in keys:
            val = MOCK_STUDENT_ANSWERS.get(k, "[MISSING]")
            student_values[k] = val

        print(f"  {GREEN}│{RESET}    Student answers for this section:")
        for k, v in student_values.items():
            display = v[:55] + "…" if len(str(v)) > 55 else v
            print(f"  {GREEN}│{RESET}      • {k}: {DIM}{display}{RESET}")

        # b) Build prompt (show abbreviated version)
        print(f"  {GREEN}│{RESET}")
        print(f"  {GREEN}│{RESET}    {DIM}Prompt sent to LLM:{RESET}")
        desc_preview = section["description"].strip().split("\n")[0][:70]
        print(f"  {GREEN}│{RESET}    {DIM}┌──────────────────────────────────────────────────{RESET}")
        print(f"  {GREEN}│{RESET}    {DIM}│ Section: {title}{RESET}")
        print(f"  {GREEN}│{RESET}    {DIM}│ Total Points: {pts}{RESET}")
        print(f"  {GREEN}│{RESET}    {DIM}│ Rubric: {desc_preview}…{RESET}")
        print(f"  {GREEN}│{RESET}    {DIM}│ Student Response: [{len(keys)} keyed field(s)]{RESET}")
        print(f"  {GREEN}│{RESET}    {DIM}│ Output: Return JSON {{ score, comment }}{RESET}")
        print(f"  {GREEN}│{RESET}    {DIM}└──────────────────────────────────────────────────{RESET}")

        # c) Call LLM (simulated)
        llm_result = simulate_llm_call("...", sid)

        # d) Show result
        score = llm_result["score"]
        comment = llm_result["comment"]
        if score >= pts:
            badge = f"{GREEN}★ Full marks{RESET}"
        elif score > 0:
            badge = f"{YELLOW}▸ Partial{RESET}"
        else:
            badge = f"{RED}✗ Zero{RESET}"

        print(f"  {GREEN}│{RESET}    → Score: {BOLD}{score}/{pts}{RESET}  {badge}")
        if comment:
            print(f"  {GREEN}│{RESET}    → Comment: {DIM}{comment}{RESET}")
        else:
            print(f"  {GREEN}│{RESET}    → Comment: {DIM}(none — full marks){RESET}")

        results.append({
            "sectionId": sid,
            "title": title,
            "maxPoints": pts,
            "score": score,
            "comment": comment,
        })

    print(f"  {GREEN}│{RESET}")
    done("All sections graded")

    pause()

    # ─────────── STEP 4: Store results ───────────
    step(4, "Store scores in database")

    total_score = round(sum(r["score"] for r in results), 2)
    max_score = sum(r["maxPoints"] for r in results)

    info("Write per-section results to submission_sections table:")
    info("")
    info(f"{'Section':<35} {'Score':>8} {'Max':>5} Comment")
    info(f"{'─' * 75}")
    for r in results:
        c = r["comment"][:35] + "…" if len(r["comment"]) > 35 else r["comment"]
        c = c or "—"
        info(f"{r['title']:<35} {r['score']:>8} {r['maxPoints']:>5} {DIM}{c}{RESET}")

    info(f"{'─' * 75}")
    info(f"{'TOTAL':<35} {BOLD}{total_score:>8}{RESET} {max_score:>5}")

    info("")
    info("Then update the submissions row:")
    info(f"  UPDATE submissions SET")
    info(f"    total_score = {total_score},")
    info(f"    status = 'graded',")
    info(f"    feedback = '<aggregated deduction comments>'")
    info(f"  WHERE id = 'sub-alice-lab01';")
    info("")
    info("And insert an audit record into grading_runs:")
    info(f"  INSERT INTO grading_runs (status='success', total_score={total_score}, max_score={max_score}, ...)")

    done("Database updated")

    pause()

    # ─────────── STEP 5: Post to Canvas ───────────
    step(5, "Post grade to Canvas")

    feedback_lines = [
        f"• {r['title']}: {r['comment']}"
        for r in results if r["comment"]
    ]
    feedback_text = "\n".join(feedback_lines) if feedback_lines else "(no deductions)"

    info("The post-grades-to-canvas.js script reads graded rows and calls:")
    info("")
    info(f"  {BOLD}PUT /api/v1/courses/250811/assignments/7113334/submissions/<canvas_user_id>{RESET}")
    info("")
    info(f"  Body:")
    info(f"    submission[posted_grade] = {total_score}")
    info(f"    comment[text_comment] =")
    for line in feedback_lines:
        info(f"      {DIM}{line}{RESET}")
    info("")
    info("The student now sees their grade and feedback on Canvas!")

    done("Grade posted to Canvas")

    # ─────────── Summary ───────────
    banner("DEMO COMPLETE — SUMMARY")

    pct = round(total_score / max_score * 100, 1)
    print(textwrap.dedent(f"""\
        {BOLD}Student:{RESET}  Alice Student
        {BOLD}Lab:{RESET}      Measurement of Table (lab-01)
        {BOLD}Score:{RESET}    {total_score} / {max_score}  ({pct}%)

        {BOLD}What happened:{RESET}
          1. Alice submitted her worksheet → saved to {CYAN}submissions{RESET} table
          2. Rubric loaded from {CYAN}main.yaml{RESET} ({len(section_list)} sections, {max_score} pts)
          3. Each section graded by LLM → {CYAN}submission_sections{RESET} table
          4. Total score + feedback stored → {CYAN}submissions{RESET} row updated
          5. Score + comment posted → {CYAN}Canvas LMS{RESET}

        {BOLD}That's it!{RESET} The 3 scripts that do this in production are:
          • {CYAN}setup1.py{RESET}          — initialize DB + import data
          • {CYAN}grade-lab1.js{RESET}      — run LLM grading (step 3 above)
          • {CYAN}post-grades-to-canvas.js{RESET} — push to Canvas (step 5 above)
    """))


if __name__ == "__main__":
    main()
