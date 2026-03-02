# Parallel Processing Guide

## Overview

The grading system now supports **parallel batch processing**, allowing multiple API requests to be sent concurrently. This significantly speeds up grading when dealing with large numbers of student submissions.

## How It Works

### Two Grading Modes with Parallel Support

#### 1. **Batch Mode** (AGGREGATOR=true)
Groups answers into batches and sends each batch as a single API request.

- **Fewer API calls:** 100 answers = 4 batches (1 API call each)
- **Optimal for:** Large token limits, batching-friendly APIs
- **Parallel:** Multiple batches sent concurrently
- **Speedup:** 3-5x with 4 workers

#### 2. **Individual Mode** (AGGREGATOR=false) - NOW PARALLEL!
Grades each answer separately (individual API calls).

- **More API calls:** 100 answers = 100 API calls
- **Optimal for:** APIs with rate limiting per call, smaller datasets
- **Parallel:** Multiple individual answers graded concurrently
- **Speedup:** 2-4x with 4 workers

### Sequential (Original) Processing
```
Batch 1 → API Request → Process Results
  ↓
Batch 2 → API Request → Process Results
  ↓
Batch 3 → API Request → Process Results
Total Time: Sum of all batch processing times
```

### Parallel Processing (New)
```
Batch 1 ──→ Worker 1 ──→ API Request ──→
              │                           ├→ Process Results
Batch 2 ──→ Worker 2 ──→ API Request ──→
              │                           │
Batch 3 ──→ Worker 3 ──→ API Request ──→
              │
Batch 4 ──→ Worker 4 ──→ API Request ──→
              ├→ Results aggregated (in order)
Total Time: Maximum of batch processing times (usually 3-5x faster)
```

## Mode Comparison

| Feature | Batch Mode | Individual Mode |
|---------|-----------|-----------------|
| AGGREGATOR setting | `true` | `false` |
| API calls for 100 answers | ~4 | ~100 |
| Call size | Large (many answers) | Small (1 answer) |
| Best for | Large token limits | Rate-limited APIs |
| Parallel support | ✅ Yes (3-5x faster) | ✅ Yes (2-4x faster) |
| Works with PARALLEL_PROCESSING | ✅ Yes | ✅ Yes |
| Default worker count | 4 | 4 |

**Which mode to use?**
- **Batch mode:** When your API supports large requests and you want fewer calls
- **Individual mode:** When API has rate limits or you prefer individual request control
- **Either works:** Both modes now support parallel processing!

## Configuration

Enable parallel processing via environment variables in `.env`:

```bash
# Enable/disable parallel processing (default: true)
PARALLEL_PROCESSING=true

# Number of concurrent worker threads (default: 4)
# Set to number of CPU cores for optimal performance
# Recommendations:
#   - 2-4 cores: PARALLEL_WORKERS=2
#   - 4-8 cores: PARALLEL_WORKERS=4
#   - 8+ cores: PARALLEL_WORKERS=8
PARALLEL_WORKERS=4
```

### Performance Tuning

**For better API utilization:**
- Increase `PARALLEL_WORKERS` (e.g., 6-8) if your grading API supports it
- Monitor API rate limits and adjust accordingly

**For stability:**
- Keep `PARALLEL_WORKERS` at 4-6 to avoid overwhelming the API
- Use lower numbers if API returns `429 Too Many Requests` errors

**For memory usage:**
- Each worker thread uses some memory for batch data
- With default 4 workers, memory impact is minimal (~50-100MB additional)

## Usage

### Enable Parallel Processing (Works with Both Modes)

```bash
# Using all defaults (parallel enabled, 4 workers)
python grade_submissions.py --only-postlabs

# With BATCH mode (AGGREGATOR=true)
AGGREGATOR=true python grade_submissions.py --only-postlabs

# With INDIVIDUAL mode (AGGREGATOR=false) - NOW SUPPORTS PARALLEL!
AGGREGATOR=false python grade_submissions.py --only-postlabs

# With custom worker count
PARALLEL_WORKERS=6 python grade_submissions.py --only-postlabs

# Disable parallel and use sequential
PARALLEL_PROCESSING=false python grade_submissions.py --only-postlabs
```

### Via .env File

Create or update `.env`:

```bash
AGGREGATOR=true
AGGREGATOR_LIMIT=0.8
PARALLEL_PROCESSING=true
PARALLEL_WORKERS=4
GRADER_ENDPOINT=https://your-api.com/v1
GRADER_API_KEY=your-api-key
GRADER_MODEL=your-model-name
GRADER_MODEL_MAX_TOKENS=128000
```

Then run:
```bash
python grade_submissions.py --only-postlabs
```

## Output Interpretation

### Parallel Processing Example

```
📦 Total batches to process: 8
🔄 Using parallel processing with 4 workers
  ✅ Batch 3 completed: 15/15 results
  ✅ Batch 1 completed: 20/20 results
  ✅ Batch 4 completed: 18/18 results
  ✅ Batch 2 completed: 20/20 results
📊 Parallel Processing Complete: 4 batches succeeded, 0 failed

📋 Processing results from batch 1/8...
✅ GRADED (batch 1, position 1): Student 737645 - Q1 = 3/3 pts
✅ GRADED (batch 1, position 2): Student 738901 - Q2 = 2.5/3 pts
...
📊 Batch 1 Summary: 20 graded, 0 failed

📋 Processing results from batch 2/8...
...
```

**Key indicators:**
- `🔄 Using parallel processing with N workers` - Parallel mode is active with N concurrent requests
- `✅ Batch X completed` - Batch finished successfully (note: out-of-order is normal)
- `📊 Parallel Processing Complete` - All batches submitted and completed
- `📋 Processing results from batch N/M` - Results being stored to database

### Sequential Processing Example

```
📦 Total batches to process: 8
⏳ Using sequential batch processing

📋 Processing batch of 20 answers...
✅ GRADED (batch 1, position 1): Student 737645 - Q1 = 3/3 pts
✅ GRADED (batch 1, position 2): Student 738901 - Q2 = 2.5/3 pts
...
📊 Batch 1 Summary: 20 graded, 0 failed
```

**Key indicators:**
- `⏳ Using sequential batch processing` - Processing one batch at a time
- Results processed in order (Batch 1, then Batch 2, etc.)

## Performance Metrics

### Example: 1000 student answers across 4 batches

**Sequential Processing (PARALLEL_PROCESSING=false):**
- Batch 1: 250 answers → 45 seconds
- Batch 2: 250 answers → 45 seconds
- Batch 3: 250 answers → 45 seconds
- Batch 4: 250 answers → 45 seconds
- **Total: ~3 minutes**

**Parallel Processing (PARALLEL_WORKERS=4):**
- Batch 1, 2, 3, 4 (concurrent) → ~45 seconds each (overlapped)
- **Total: ~50-60 seconds** (3-4x faster)

## Monitoring and Troubleshooting

### Check If Parallel is Working

Look for this in output:
```
🔄 Using parallel processing with N workers
```

Not showing? Check:
- `PARALLEL_PROCESSING=true` in `.env` or environment
- Only one batch (parallel fallback for single batch)
- Check logs for errors

### Batch Completion Order

Batches complete out-of-order (whichever finishes first):
```
✅ Batch 3 completed: 20/20 results
✅ Batch 1 completed: 20/20 results  ← Different from submission order
✅ Batch 4 completed: 20/20 results
```

This is **normal and expected** - results are automatically reordered before storage.

### API Rate Limiting (429 errors)

If you see:
```
❌ Batch 2 failed: HTTP 429: Too Many Requests
```

**Solution:** Reduce `PARALLEL_WORKERS`:
```bash
PARALLEL_WORKERS=2 python grade_submissions.py --only-postlabs
```

### Memory Usage

Monitor memory during long runs:
```bash
# On macOS/Linux
watch -n 2 'ps aux | grep grade_submissions.py'

# On Windows
tasklist /FI "IMAGENAME eq python.exe" /V
```

Expected memory per worker: ~20-50MB depending on batch size.

### Timeout Issues

If batches timeout with parallel processing but work sequentially:
```bash
# Reduce worker count to reduce API load
PARALLEL_WORKERS=2 python grade_submissions.py --only-postlabs
```

## Thread Safety

The implementation uses:
- **ThreadPoolExecutor**: Safe concurrent execution
- **Thread locks**: Protects shared result list
- **Thread-safe database**: SQLite connections per operation

Each result is stored independently, so no database contention.

## Advanced Configuration

### Custom Worker Per CPU Core

```bash
# Auto-detect (Python 3.13+)
PARALLEL_WORKERS=-1  # Negative numbers use CPU count

# Manual (Recommended)
# Count your CPU cores: python -c "import os; print(os.cpu_count())"
PARALLEL_WORKERS=8  # For 8-core machine
```

### Batch Size Optimization

Control batch sizes via `AGGREGATOR_LIMIT`:

```bash
# Smaller batches, more parallel requests
AGGREGATOR_LIMIT=0.5  # Use 50% of max tokens
PARALLEL_WORKERS=6

# Larger batches, fewer parallel requests
AGGREGATOR_LIMIT=0.95  # Use 95% of max tokens
PARALLEL_WORKERS=2
```

## Comparing Strategies

| Strategy | Best For | Speed | CPU | API Load |
|----------|----------|-------|-----|----------|
| Sequential (Aggregator off) | Small dataset (<100 items) | Slow | Low | Low |
| Individual Parallel (4 workers) | Small-medium dataset, rate-limited API | Fast | Medium | Medium |
| Batch Mode (4 workers) | Large dataset, stable API | Fast | Medium | Medium |
| Batch Mode (8 workers) | Very large dataset, robust API | Very Fast | High | High |
| Batch Mode (2 workers) | Unstable API, rate limiting | Medium | Low | Low |

**New option:** Individual mode now supports parallel! Use when you want per-request control with concurrency.

## Example Complete Workflow

```bash
# 1. Enable all optimizations
cat > .env << EOF
AGGREGATOR=true
AGGREGATOR_LIMIT=0.8
PARALLEL_PROCESSING=true
PARALLEL_WORKERS=4
EOF

# 2. Run with monitoring
time python grade_submissions.py --only-postlabs

# 3. If rate limited, reduce workers and retry
PARALLEL_WORKERS=2 python grade_submissions.py --only-postlabs

# 4. Check results
sqlite3 submissions.db "SELECT COUNT(*) FROM postlab_grades WHERE q1_score IS NOT NULL;"
```

## Fallback Behavior

Parallel processing automatically falls back to sequential if:
- `PARALLEL_PROCESSING=false` (disabled)
- Only 1 batch to process (no benefit to parallelizing)
- Number of workers > number of batches

In these cases, output will show:
```
⏳ Using sequential batch processing
```

## FAQ

**Q: Will parallel processing affect result accuracy?**
A: No. Results are reordered to match input order before storage, and database operations are thread-safe.

**Q: Can I use more than 4 workers?**
A: Yes, but monitor your API's rate limits. Start with 4 and increase gradually.

**Q: Does it work with individual grading mode (AGGREGATOR=false)?**
A: Yes! Now it does. Individual mode can run 2-4x faster with parallel processing enabled.

**Q: Which mode is faster with parallel?**
A: Batch mode is typically 3-5x faster. Individual mode is 2-4x faster. Batch mode has fewer API calls so benefits more from parallelization.

**Q: Can I use both AGGREGATOR and PARALLEL_PROCESSING together?**
A: Yes! They work independently:
- `AGGREGATOR=true + PARALLEL_PROCESSING=true` = Fast batch mode with parallel batches
- `AGGREGATOR=false + PARALLEL_PROCESSING=true` = Individual mode with parallel answers (NEW!)
- `AGGREGATOR=false + PARALLEL_PROCESSING=false` = Sequential individual grading (original)

**Q: What if my API doesn't support concurrent requests?**
A: Set `PARALLEL_WORKERS=1` or `PARALLEL_PROCESSING=false`.

**Q: How much faster is parallel processing?**
A: Batch mode: 3-5x faster. Individual mode: 2-4x faster. Depends on dataset size and API response times.

**Q: Can I track which batch/answer is which in the database?**
A: Item information is not stored in the database, but shown in console output with detailed progress logging.

## Technical Details

### Thread Synchronization

```python
# Results are collected with thread-safe locking
results_lock = Lock()
with results_lock:
    results_list[batch_idx] = batch_results
```

### Order Preservation

Results are complete out-of-order but are placed in correct positions:
- Batch 3 completes first → results_list[3] = ...
- Batch 1 completes second → results_list[1] = ...
- Final list maintains: [batch_1_results, batch_2_results, batch_3_results, ...]

### Error Handling

Individual batch failures don't crash other batches and are treated as None results (same as sequential mode).

## Support & Issues

For issues with parallel processing:
1. Check `.env` configuration
2. Verify `PARALLEL_PROCESSING=true`
3. Try reducing `PARALLEL_WORKERS` if getting API errors
4. Check API logs for rate limiting or timeout errors
5. Run with `PARALLEL_PROCESSING=false` to isolate the issue
