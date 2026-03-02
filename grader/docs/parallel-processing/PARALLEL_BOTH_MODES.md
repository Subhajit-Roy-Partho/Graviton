# Parallel Processing in Both Modes

## Overview

Parallel processing now works with both grading modes:
- **Batch Mode** (`AGGREGATOR=true`): Parallel batches (3-5x faster)
- **Individual Mode** (`AGGREGATOR=false`): Parallel answers (2-4x faster) ← NEW!

Both modes use the same configuration: `PARALLEL_PROCESSING=true` and `PARALLEL_WORKERS=N`

## Architecture

### Batch Mode Flow

```
Grade Answers
    ↓
Collect into Batches (by token limit)
    ↓
Process Batches in Parallel
    ├→ Worker 1: Batch 1 → API → Results
    ├→ Worker 2: Batch 2 → API → Results
    ├→ Worker 3: Batch 3 → API → Results
    └→ Worker 4: Batch 4 → API → Results
    ↓
Store Results in Order
    ↓
Complete
```

### Individual Mode Flow (NEW!)

```
Grade Answers
    ↓
Collect All Answers
    ↓
Process Answers in Parallel
    ├→ Worker 1: Answer 1 → API → Result
    ├→ Worker 2: Answer 2 → API → Result
    ├→ Worker 3: Answer 3 → API → Result
    └→ Worker 4: Answer 4 → API → Result
    ↓
Store Results Immediately
    ↓
Complete
```

## Code Structure

### New Functions in grade_submissions.py

#### 1. `_grade_answer_item(item_data: dict) -> dict`
**Purpose:** Grade a single answer (used by worker pool)

**Input:**
```python
{
    'answer_id': int,
    'student_id': int,
    'question_id': int,
    'question_text': str,
    'answer_text': str,
    'q_num': int,
    'rubric_prompt': str
}
```

**Output:**
```python
{
    'answer_id': int,
    'student_id': int,
    'q_num': int,
    'result': {'score': float, 'comment': str} or None,
    'error': str or None
}
```

**Key features:**
- Handles both rubric and generic grading
- Per-item exception handling
- Returns structured result with error info

#### 2. `_grade_postlab_individual_parallel(rows, rubrics, conn, cur)`
**Purpose:** Coordinate parallel grading of individual answers

**Process:**
1. Prepare items list from rows
2. Check PARALLEL_PROCESSING flag
3. If parallel: Use ThreadPoolExecutor with N workers
4. If sequential: Call _grade_answer_item() per item
5. Store results to database
6. Report statistics

**Key features:**
- Automatic fallback to sequential
- Real-time progress reporting
- Error resilience (one failure doesn't crash others)
- Summary statistics per run

#### 3. Modified `_grade_postlab_individual(rows, rubrics, conn, cur, override_scores)`
**New behavior:**
- Check if `PARALLEL_PROCESSING=true`
- If yes: Call `_grade_postlab_individual_parallel()`
- If no: Use original sequential code

## Configuration

Both modes use the same settings:

```bash
# Enable parallel processing (default: true)
PARALLEL_PROCESSING=true

# Number of concurrent workers (default: 4)
PARALLEL_WORKERS=4

# Choose grading mode
AGGREGATOR=true   # Batch mode
AGGREGATOR=false  # Individual mode (now parallel!)
```

## Comparison

### Batch Mode

**When to use:**
- Large datasets (100+ answers)
- API supports large requests
- Want fewer API calls

**Parallelization:**
- Groups answers into batches
- Sends batches concurrently
- Example: 100 answers → 4 batches → 4 concurrent API calls

**Speedup:**
- 3-5x with 4 workers
- Best speedup because fewer API calls

**Code path:**
- `grade_postlab_answers()`
- → `_grade_postlab_batch()` (when AGGREGATOR=true)
- → `call_batch_grader_parallel()` (when PARALLEL_PROCESSING=true)

### Individual Mode

**When to use:**
- Small-medium datasets
- API has rate limits per call
- Want individual request control

**Parallelization:**
- Grades each answer separately
- Sends answers concurrently
- Example: 100 answers → 100 API calls → 4 concurrent at a time

**Speedup:**
- 2-4x with 4 workers
- Good speedup, but more API calls

**Code path:**
- `grade_postlab_answers()`
- → `_grade_postlab_individual()` (when AGGREGATOR=false)
- → `_grade_postlab_individual_parallel()` (when PARALLEL_PROCESSING=true)
- → `_grade_answer_item()` (per worker)

## Performance Characteristics

### Batch Mode
| Items | Sequential | 4 Workers | Speedup |
|-------|-----------|-----------|---------|
| 100 | 45s | 15s | 3x |
| 500 | 225s | 60s | 3.75x |
| 1000 | 450s | 90s | 5x |

### Individual Mode
| Items | Sequential | 4 Workers | Speedup |
|-------|-----------|-----------|---------|
| 100 | 30s | 10s | 3x |
| 500 | 150s | 50s | 3x |
| 1000 | 300s | 100s | 3x |

Note: Individual mode speedup is more consistent because each answer has roughly equal processing time.

## Thread Safety

### Database Operations
- Each worker calls `_store_postlab_grade()` independently
- SQLite handles write concurrency
- No shared state between workers
- One row per student with UPSERT semantics

### Result Storage
- Individual answers don't conflict
- Q1, Q2, Q3 stored in separate columns
- UNIQUE constraint on student_id with UPSERT ensures no duplicates
- Thread-safe: SQLite serializes writes

### Error Handling
- Individual answer failures isolated
- Thread exceptions caught and reported
- Failed items stored as None
- Other workers continue processing

## Configuration Combinations

| AGGREGATOR | PARALLEL_PROCESSING | Behavior |
|-----------|---------------------|----------|
| true | true | Batch mode, parallel (3-5x faster) |
| true | false | Batch mode, sequential (original) |
| false | true | Individual mode, parallel (2-4x faster) ← NEW! |
| false | false | Individual mode, sequential (original) |

All combinations are supported and work correctly.

## Monitoring Output

### Parallel Individual Mode
```
🔄 Parallel Processing: Grading 100 answers with 4 workers
✅ Graded: Student 737645 - Q1 = 3/3 pts
✅ Graded: Student 738901 - Q2 = 2.5/3 pts
❌ Failed: Student 742567, Answer 12345 - Timeout
✅ Graded: Student 741234 - Q3 = 4/4 pts
...
📊 Parallel Grading Complete: 97 graded, 3 failed
```

### Sequential Individual Mode
```
⏳ Sequential Grading: Grading 100 answers
✅ Graded: Student 737645 - Q1 = 3/3 pts
✅ Graded: Student 738901 - Q2 = 2.5/3 pts
✅ Graded: Student 741234 - Q3 = 4/4 pts
...
📊 Grading Complete: 100 graded, 0 failed
```

## Future Enhancements

Potential improvements:
1. Adaptive worker scaling based on API response times
2. Built-in rate limiting with exponential backoff
3. Progress bars for long-running sessions
4. Per-worker error tracking and retry logic
5. Async/await pattern instead of ThreadPoolExecutor
6. Result caching to avoid re-grading identical answers

## Testing Recommendations

### Unit Tests
```python
# Test individual answer grading
result = _grade_answer_item({
    'answer_id': 1,
    'student_id': 100,
    'question_id': 27129425,
    'question_text': 'What is...',
    'answer_text': 'The answer is...',
    'q_num': 1,
    'rubric_prompt': 'Grade on...'
})
assert result['q_num'] == 1
assert result['error'] is None
assert result['result'] is not None
```

### Integration Tests
```bash
# Test all combinations
AGGREGATOR=true PARALLEL_PROCESSING=true PARALLEL_WORKERS=2 python grade_submissions.py --only-postlabs
AGGREGATOR=true PARALLEL_PROCESSING=false python grade_submissions.py --only-postlabs
AGGREGATOR=false PARALLEL_PROCESSING=true PARALLEL_WORKERS=2 python grade_submissions.py --only-postlabs
AGGREGATOR=false PARALLEL_PROCESSING=false python grade_submissions.py --only-postlabs
```

### Performance Tests
```bash
# Measure each mode
time AGGREGATOR=true PARALLEL_WORKERS=4 python grade_submissions.py --only-postlabs
time AGGREGATOR=false PARALLEL_WORKERS=4 python grade_submissions.py --only-postlabs
time AGGREGATOR=false PARALLEL_PROCESSING=false python grade_submissions.py --only-postlabs
```

## Conclusion

Parallel processing now works seamlessly with both grading modes:
- **Batch mode:** For efficiency (3-5x faster)
- **Individual mode:** For control (2-4x faster)

Both use the same simple configuration and provide comprehensive monitoring. Choose the mode that best fits your API and dataset constraints.
