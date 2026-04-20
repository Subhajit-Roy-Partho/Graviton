# Course-Agnostic Grading System

This document explains the new course-agnostic structure using `setup_course.py` and `grade_course.py`.

## Overview

The grading system now supports multiple courses with a flexible folder structure. Each course has its own folder with a `main.yaml` configuration file that defines all inputs, outputs, and grading settings.

## Folder Structure

```
grading-project/
├── setup_course.py                    # Setup script (initialize DB, import CSV)
├── grade_course.py                    # Grading script
├── process_submissions.py       # OCR for student submissions
├── process_lab_manual.py        # OCR for lab manual
├── requirements.txt             # Python dependencies
├── database/
│   └── schema.sql              # Database schema (shared)
├── rubric-q1-objective.txt     # Rubric files (shared)
├── rubric-q2-mass-transfer.txt
├── rubric-q3-prediction.txt
├── grading-system-prompt.txt   # Generic grading prompt (shared)
└── Courses/                    # Course folders
    └── Newton's Laws/          # Example course
        ├── main.yaml           # Course configuration
        ├── submissions/        # Student submission PDFs/images
        ├── PHY 113_Lab_Newtons Laws.pdf
        ├── PostLab _Newton's Laws_ Quiz Student Analysis Report.csv
        ├── physics_lab_grading.db    # Generated database
        ├── pipeline.log              # Generated log file
        └── lab_manual.html           # Generated OCR output
```

## Course Configuration (main.yaml)

Each course folder must contain a `main.yaml` file with the following structure:

```yaml
# Course metadata
course:
  name: "Physics 113 - Newton's Laws"
  lab_name: "Newton's Laws"
  term: "Fall 2024"

# Input files (relative to course folder)
inputs:
  lab_manual: "PHY 113_Lab_Newtons Laws.pdf"
  postlab_csv: "PostLab _Newton's Laws_ Quiz Student Analysis Report.csv"
  submissions_folder: "submissions"

# Output files (generated)
outputs:
  database: "physics_lab_grading.db"
  log_file: "pipeline.log"
  lab_manual_html: "lab_manual.html"

# Database schema (relative to project root)
database:
  schema: "database/schema.sql"

# Grading configuration
grading:
  # Rubric files (relative to project root)
  rubrics:
    q1: "rubric-q1-objective.txt"
    q2: "rubric-q2-mass-transfer.txt"
    q3: "rubric-q3-prediction.txt"

  # Question ID mapping
  question_mapping:
    27129425: 1  # Q1: Lab objective
    27129426: 2  # Q2: Mass transfer
    27129427: 3  # Q3: Predicted acceleration

  # Maximum points per question
  max_points:
    q1: 3
    q2: 3
    q3: 4

  # Generic prompt (relative to project root)
  generic_prompt: "grading-system-prompt.txt"

# Environment settings (can be overridden by .env)
environment:
  ocr:
    endpoint: "http://localhost:1212/v1"
    model: "path/to/model"
    api_key: ""
  grader:
    endpoint: "https://nano-gpt.com/api/v1"
    model: "openai/gpt-oss-120b"
    api_key: ""
    max_tokens: 128000
  aggregator:
    enabled: false
    limit: 0.8
```

## Workflow

### 1. Setup Course

Create a course folder and configure `main.yaml`:

```bash
mkdir -p "Courses/Newton's Laws"
cd "Courses/Newton's Laws"

# Copy your input files here:
# - Lab manual PDF
# - PostLab CSV
# - Create submissions/ folder with student PDFs

# Create or copy main.yaml with proper configuration
```

### 2. Initialize Database and Import Data

```bash
python setup_course.py --input "Courses/Newton's Laws"
```

This will:
- Create the database (`physics_lab_grading.db`)
- Import post-lab CSV data
- Create log file (`pipeline.log`)

### 3. Process Lab Manual (Optional - for lab grading)

```bash
# Note: This still uses the old script, needs updating
python process_lab_manual.py
```

### 4. Process Student Submissions (Optional - for lab grading)

```bash
# Note: This still uses the old script, needs updating
python process_submissions.py
```

### 5. Grade Submissions

```bash
# Grade everything
python grade_course.py --input "Courses/Newton's Laws"

# Grade only post-labs
python grade_course.py --input "Courses/Newton's Laws" --only-postlabs

# Grade specific sections
python grade_course.py --input "Courses/Newton's Laws" --sections 1123 2234

# Re-grade existing grades
python grade_course.py --input "Courses/Newton's Laws" --override-scores

# Combine options
python grade_course.py --input "Courses/Newton's Laws" --only-postlabs --sections 1123
```

## Command Reference

### setup_course.py

```bash
python setup_course.py --input "Courses/Newton's Laws"
```

**Options:**
- `--input`: (Required) Path to course folder containing main.yaml

**What it does:**
1. Reads configuration from `main.yaml`
2. Initializes SQLite database with schema
3. Imports post-lab CSV data
4. Creates students and questions tables

### grade_course.py

```bash
python grade_course.py --input "Courses/Newton's Laws" [OPTIONS]
```

**Options:**
- `--input`: (Required) Path to course folder containing main.yaml
- `--sections`: Grade only specific section IDs (e.g., `--sections 1123 2234`)
- `--only-labs`: Grade only lab submissions, skip post-labs
- `--only-postlabs`: Grade only post-lab quizzes, skip labs
- `--override-scores`: Re-grade already graded submissions

**What it does:**
1. Reads configuration from `main.yaml`
2. Loads rubrics for post-lab questions
3. Grades lab submissions and/or post-lab answers
4. Stores scores and comments in database

## Multiple Courses

You can have multiple courses in separate folders:

```
Courses/
├── Newton's Laws/
│   ├── main.yaml
│   └── ...
├── Thermodynamics/
│   ├── main.yaml
│   └── ...
└── Electricity and Magnetism/
    ├── main.yaml
    └── ...
```

Grade different courses independently:

```bash
python grade_course.py --input "Courses/Newton's Laws" --only-postlabs
python grade_course.py --input "Courses/Thermodynamics" --only-postlabs
```

## Environment Variables

You can create a `.env` file in each course folder to override settings:

```env
# Courses/Newton's Laws/.env
GRADER_ENDPOINT=https://nano-gpt.com/api/v1
GRADER_API_KEY=your_api_key_here
GRADER_MODEL=openai/gpt-oss-120b
GRADER_MODEL_MAX_TOKENS=128000
AGGREGATOR=false
AGGREGATOR_LIMIT=0.8
```

## Database Schema

The database contains the following tables:

- **students**: Student information (id, name, section, section_id)
- **submissions**: Lab submission OCR data
- **postlab_questions**: Post-lab quiz questions
- **postlab_answers**: Student answers to post-lab questions
- **lab_grades**: Grades for lab submissions (1-5 scale)
- **postlab_grades**: Grades for post-lab quizzes (one row per student with q1_score, q2_score, q3_score, comments)

## Troubleshooting

### "Configuration file not found"
- Ensure `main.yaml` exists in the course folder
- Check the path provided to `--input`

### "Schema file not found"
- Ensure `database/schema.sql` exists in the project root
- Check the `database.schema` path in `main.yaml`

### "Rubric not found"
- Ensure rubric files exist in the project root
- Check the `grading.rubrics` paths in `main.yaml`

### API Errors
- Verify your API key is set correctly
- Check the grader endpoint URL
- Ensure you have network connectivity

## Migration from Old System

To migrate from the old system:

1. Create a course folder: `mkdir -p "Courses/Newton's Laws"`
2. Move your files:
   ```bash
   mv "PHY 113_Lab_Newtons Laws.pdf" "Courses/Newton's Laws/"
   mv "PostLab _Newton's Laws_ Quiz Student Analysis Report.csv" "Courses/Newton's Laws/"
   mv submissions/ "Courses/Newton's Laws/"
   ```
3. Create `main.yaml` in the course folder (see example above)
4. Run setup: `python setup_course.py --input "Courses/Newton's Laws"`
5. Run grading: `python grade_course.py --input "Courses/Newton's Laws"`

The old scripts (`run_course_pipeline.py`, `grade_submissions.py`) still work but are not course-agnostic.
