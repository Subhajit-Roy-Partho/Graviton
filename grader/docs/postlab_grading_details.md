# Detailed Post-Lab Grading System

This document explains the detailed grading system for the three post-lab questions.

## Overview

The grading system uses specific rubrics for each of the three post-lab questions, providing detailed scores and comments based on the lab manual requirements.

## Post-Lab Questions

### Q1: Lab Objective (3 points)
**Question:** "What was the objective of the lab Newton's Laws?"

**Grading Breakdown:**
- **2 points:** Core objective - mentions validating/exploring/testing Newton's Laws
- **1 point:** Additional relevant details (Atwood's machine, specific laws, motion/force concepts)

**Rubric File:** `rubric-q1-objective.txt`

---

### Q2: Mass Transfer (3 points)
**Question:** "In Experiment 2: Newton's second Law, why was a 10-g mass transferred from the cart to the hanging weight for each of the subsequent runs?"

**Grading Breakdown:**
- **3 points:** Correctly states purpose was to keep total system mass constant
- **2-2.5 points:** Shows understanding but less precise phrasing
- **1-1.5 points:** Partial understanding
- **0 points:** No understanding

**Key Concept:** The mass transfer keeps the total system mass (M+m) constant while varying the applied force.

**Rubric File:** `rubric-q2-mass-transfer.txt`

---

### Q3: Predicted Acceleration (4 points)
**Question:** "In Experiment 3, how was the predicted acceleration calculated? Did the predicted and measured acceleration values agree with each other?"

**Grading Breakdown:**
- **2 points:** Formula (a = F/m or acceleration = Force/total mass)
- **1 point:** Additional details (numerical values, experimental techniques, calculations)
- **1 point:** Discussion of agreement between predicted and measured values

**Rubric File:** `rubric-q3-prediction.txt`

---

## Database Schema

The `postlab_grades` table has been updated with the following columns:

```sql
CREATE TABLE postlab_grades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    score INTEGER CHECK (score BETWEEN 1 AND 5),  -- Normalized 1-5 scale

    -- Q1 detailed grading
    q1_score REAL CHECK (q1_score BETWEEN 0 AND 3),
    q1_comment TEXT,

    -- Q2 detailed grading
    q2_score REAL CHECK (q2_score BETWEEN 0 AND 3),
    q2_comment TEXT,

    -- Q3 detailed grading
    q3_score REAL CHECK (q3_score BETWEEN 0 AND 4),
    q3_comment TEXT,

    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
    FOREIGN KEY (question_id) REFERENCES postlab_questions(id) ON DELETE CASCADE
);
```

## Migration

If you have an existing database, run the migration script to add the new columns:

```bash
python migrate_postlab_grades.py
```

## How It Works

### 1. Question Identification
The system maps question IDs from the PostLab CSV to question numbers:

- **Q1 (ID 27129425):** Lab objective
- **Q2 (ID 27129426):** Mass transfer reasoning
- **Q3 (ID 27129427):** Predicted acceleration calculation

This mapping is defined in `grade_submissions.py`:
```python
QUESTION_ID_MAP = {
    27129425: 1,  # Q1: Lab objective
    27129426: 2,  # Q2: Mass transfer
    27129427: 3,  # Q3: Predicted acceleration
}
```

### 2. Rubric-Based Grading
For each identified question:
1. Loads the appropriate rubric from the rubric file
2. Sends the rubric and student answer to the LLM grader
3. Receives a JSON response with `{"score": X, "comment": "..."}`
4. Stores the detailed score and comment in the appropriate columns

### 3. Score Normalization
The detailed scores are also converted to a 1-5 scale for the main `score` field:
- Q1 & Q2: `normalized_score = round((score / 3) * 5)`
- Q3: `normalized_score = round((score / 4) * 5)`

### 4. Fallback Grading
If a question is not recognized, the system falls back to generic grading using `grading-system-prompt.txt`.

## Usage

### Grade All Sections
```bash
python grade_submissions.py --only-postlabs
```

### Grade Specific Sections
```bash
python grade_submissions.py --only-postlabs --sections 1123 2234
```

### Batch Processing & Result Tracking

When grading large numbers of answers, the system groups them into batches for efficiency. If a batch grading request returns fewer results than expected, the system now provides detailed tracking to identify which answers were successfully graded.

### Understanding Batch Tracking Output

When the grader returns incomplete results, you'll see output like:

```
⚠️  WARNING: Expected 79 results but got 70
──────────────────────────────────────────────────────────────
✅ SUCCESSFULLY RETURNED RESULTS (70):
   Position 1: Student 737645 - Q1 ✓ With valid data
   Position 2: Student 738901 - Q2 ✓ With valid data
   ...
   Position 70: Student 741234 - Q3 ✓ With valid data

❌ MISSING RESULTS (9):
   Position 71: Student 742567 - Q1 ← NOT IN RESPONSE
   Position 72: Student 743890 - Q2 ← NOT IN RESPONSE
   ...
   Position 79: Student 750123 - Q3 ← NOT IN RESPONSE
──────────────────────────────────────────────────────────────
```

### What This Tells You

1. **Successfully Returned Results**: Lists all answers that received grading results
   - Position indicates the order in the batch
   - Student ID and Question number help identify the student
   - "With valid data" indicates the result contains score/comment info

2. **Missing Results**: Lists answers that were expected but not returned
   - These students still need grading
   - The position helps you correlate with your original data

### Batch Summary

After each batch is processed, you'll see:
```
📊 Batch Summary: 70 graded, 9 failed

✅ GRADED (position 1): Student 737645 - Q1 = 3/3 pts
✅ GRADED (position 2): Student 738901 - Q2 = 2.5/3 pts
...
❌ FAILED (position 71): Answer 12345 - Student 742567, Q1 – No result returned from grader
```

### What Causes Missing Results?

Common reasons for missing results in batch responses:

1. **API Response Timeout**: The grading service didn't respond in time for all items
2. **Incomplete JSON Array**: The LLM returned malformed JSON missing some results
3. **Service Limits**: The batch was too large or contained problematic content
4. **Rate Limiting**: The grading service throttled responses

### Handling Missing Results

If you encounter missing results:

1. **Check the Student IDs**: Note which students are missing from the output
2. **Retry the Grading**: Run the grading script again—it will skip already-graded students and re-process failed ones
3. **Review System Logs**: Check the grading service logs for errors
4. **Split Batches**: If certain batches consistently fail, the system may need to use smaller batch sizes (controlled by `AGGREGATOR_LIMIT` in `.env`)

## Output Example

```
Grading all sections
Starting post‑lab grading...
📋 Processing batch of 79 answers...

⚠️  WARNING: Expected 79 results but got 70
──────────────────────────────────────────────────────────────
✅ SUCCESSFULLY RETURNED RESULTS (70):
   Position 1: Student 737645 - Q1 ✓ With valid data
   Position 2: Student 738901 - Q2 ✓ With valid data
   ...

✅ GRADED (position 1): Student 737645 - Q1 = 3/3 pts
✅ GRADED (position 2): Student 738901 - Q2 = 2.5/3 pts
...
❌ FAILED (position 71): Answer 12345 - Student 742567, Q1 – No result returned from grader

📊 Batch Summary: 70 graded, 9 failed

Post‑lab grading completed.
```

## Querying Detailed Grades

### Get all Q1 grades
```sql
SELECT student_id, q1_score, q1_comment
FROM postlab_grades
WHERE q1_score IS NOT NULL;
```

### Get students who lost points on Q2
```sql
SELECT s.name, g.q2_score, g.q2_comment
FROM postlab_grades g
JOIN students s ON g.student_id = s.id
WHERE g.q2_score IS NOT NULL AND g.q2_score < 3;
```

### Get average scores by question
```sql
SELECT
    AVG(q1_score) as avg_q1,
    AVG(q2_score) as avg_q2,
    AVG(q3_score) as avg_q3
FROM postlab_grades;
```

## Rubric Customization

To modify grading criteria, edit the rubric files:
- `rubric-q1-objective.txt`
- `rubric-q2-mass-transfer.txt`
- `rubric-q3-prediction.txt`

The LLM will follow the instructions in these files when grading student responses.

## Files Added/Modified

### New Files
- `rubric-q1-objective.txt` - Q1 grading rubric
- `rubric-q2-mass-transfer.txt` - Q2 grading rubric
- `rubric-q3-prediction.txt` - Q3 grading rubric
- `migrate_postlab_grades.py` - Database migration script
- `DETAILED_GRADING_README.md` - This documentation

### Modified Files
- `database/schema.sql` - Added q1/q2/q3 columns to postlab_grades table
- `grade_submissions.py` - Implemented detailed grading logic
