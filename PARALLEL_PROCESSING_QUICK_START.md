# Parallel Processing Quick Start

## TL;DR

Enable parallel grading to process answers concurrently with both batch and individual modes:

```bash
# Add to .env
PARALLEL_PROCESSING=true
PARALLEL_WORKERS=4

# Works with BOTH modes:
AGGREGATOR=true   # Batch mode (3-5x faster)
# or
AGGREGATOR=false  # Individual mode (2-4x faster)

# Run
python grade_submissions.py --only-postlabs
```

**Result:** 2-5x faster grading for large datasets (depending on mode)

## One-Minute Setup

### Step 1: Create/Update .env
```bash
cat >> .env << EOF
PARALLEL_PROCESSING=true
PARALLEL_WORKERS=4
EOF
```

### Step 2: Run Grading
```bash
python grade_submissions.py --only-postlabs
```

### Step 3: Monitor Output
```
🔄 Using parallel processing with 4 workers
✅ Batch 1 completed: 20/20 results
✅ Batch 2 completed: 20/20 results
...
📊 Parallel Processing Complete: 4 batches succeeded
```

## Configuration

| Setting | Default | Recommendation |
|---------|---------|-----------------|
| `PARALLEL_PROCESSING` | `true` | Keep enabled |
| `PARALLEL_WORKERS` | `4` | Match CPU cores, max 8 |

### Tuning by API Type

**Stable/Fast API (e.g., local):**
```bash
PARALLEL_WORKERS=8
```

**Cloud API (e.g., OpenAI):**
```bash
PARALLEL_WORKERS=4
```

**Rate-limited API:**
```bash
PARALLEL_WORKERS=2
```

**Debugging/Sequential:**
```bash
PARALLEL_PROCESSING=false
```

## Troubleshooting

### "Too Many Requests" Error (429)
```bash
# Reduce workers
PARALLEL_WORKERS=2 python grade_submissions.py --only-postlabs
```

### Slow Grading
```bash
# Check worker count matches CPU cores
PARALLEL_WORKERS=4  # Change to your CPU core count
```

### Seeing Sequential Output?
```bash
# Check configuration
grep PARALLEL .env
# Should show: PARALLEL_PROCESSING=true
```

## Performance Baseline

**1000 student answers (8 batches):**
- Sequential: ~3 minutes
- Parallel (4 workers): ~50-60 seconds
- **Speedup: 3-4x**

## For More Details

See [PARALLEL_PROCESSING_GUIDE.md](PARALLEL_PROCESSING_GUIDE.md)
