# Physics Grading System

An automated grading system for physics labs and assignments, designed to leverage LLMs and Vision APIs for providing detailed, rubric-based feedback to students.

## Prerequisites

- **Python 3.9+**
- **Poppler Utils**: Required for PDF processing (`pdfinfo`, `pdftotext`, `pdfimages`).
    - macOS: `brew install poppler`
    - Ubuntu: `sudo apt-get install poppler-utils`
- **Canvas API Token**: For posting grades.
- **LLM/OCR API Keys**: For grading and text extraction.

### Installation

```bash
pip install -r requirements.txt
```

### Configuration (.env)

Create a `.env` file in the project root to store sensitive credentials. You can also have course-specific `.env` files.

```ini
# Canvas Configuration
CANVAS_API_TOKEN=your_canvas_token_here
CANVAS_BASE_URL=https://canvas.asu.edu

# Grader (LLM) Configuration
GRADER_ENDPOINT=https://api.openai.com/v1
GRADER_API_KEY=your_openai_key
GRADER_MODEL=gpt-4o

# OCR Configuration
OCR_ENDPOINT=...
OCR_API_KEY=...
```

---

## Standard Grading Workflow (Course 1)

This workflow is used for standard courses where lab grading relies on OCR/LLM analysis of submissions and post-lab quizzes are imported from CSVs.

### 1. Setup (`setup1.py`)

Initializes the course database and imports student data and post-lab quiz answers from a CSV file.

**Usage:**

```bash
python setup1.py --input "Course/NewtonLaws"
```

**Key Functions:**
- **Database Init**: Creates `grades.db` using `database/schema.sql` and dynamic schema generation for post-lab questions defined in `main.yaml`.
- **CSV Import**: parsers the post-lab CSV, extracting student info, questions, and answers into the database.

### 2. Grading (`grade2.py`)

The core grading script. It handles both visual lab reports and text-based post-lab quizzes.

**Usage:**

```bash
# Grade both lab submissions and post-lab quizzes
python grade2.py --input "Course/NewtonLaws"

# Grade specific sections only
python grade2.py --input "Course/NewtonLaws" --sections 12345 67890

# Dry run mode (doesn't save to DB)
python grade2.py --input "Course/NewtonLaws" --dry-run
```

**Key Functions:**
- **Lab Grading**:
    - OCRs image/PDF submissions.
    - Uses `generic_prompt` to grade the submission against the question reference extracted from the lab manual.
- **Post-Lab Grading**:
    - Fetches text answers from the database.
    - Uses a detailed rubric prompt to grade each answer.
    - Provides specific comments/feedback for deductions.
- **Batched Processing**: capable of sending batch requests for efficiency.

### 3. Posting Grades (`post3.py`)

Posts the final calculated grades and detailed feedback comments to Canvas.

**Usage:**

```bash
# Post grades for all graded students (skips if already graded on Canvas)
python post3.py --input "Course/NewtonLaws"

# Force overwrite existing grades
python post3.py --input "Course/NewtonLaws" --overwrite

# Dry run (preview without posting)
python post3.py --input "Course/NewtonLaws" --dry-run
```

**Key Functions:**
- **Grade Check**: Checks Canvas to see if a student already has a grade (including 0). Skips them unless `--overwrite` is used.
- **Feedback Construction**: Aggregates scores and comments from all questions into a single formatted feedback message for the student.

---

## Advanced Grading Workflow (Course 2)

`Course2` introduces a more sophisticated pipeline designed for multi-section assignments (like full lab reports) submitted as PDFs. It features intelligent segmentation and section-specific rubrics.

### Overview

1.  **Rubric Definition**: Rubrics are structured in `main.yaml` with specific sections (e.g., "Introduction", "Data Analysis") and subsections.
2.  **Smart Segmentation**: The system parses the student's PDF, splitting it into sections based on headers that match the rubric.
3.  **Image Mapping**: Images are extracted from the PDF and automatically linked to the correct section based on page numbers.

### 1. Setup (`Course2/setup.py`)

Prepares the environment, database, and processes the raw PDF submissions.

**Usage:**

```bash
# Run from project root
python Course2/setup.py
```

*(Note: Currently defaults to `Course2/Ass1` directory structure)*

**Key Functions:**
- **Database Init**: Initializes `course2.db` with tables for submissions, sections, images, and evaluations.
- **Rubric Loading**: Loads grading rubrics from `main.yaml` into the database.
- **PDF Processing**:
    - **Text Extraction**: Extracts text page-by-page.
    - **Section Parsing**: Uses regex to identify section headers (defined in rubric) and segments the text accordingly.
    - **Image Extraction**: Uses `pdfimages` to extract images and links them to the corresponding section.

### 2. Grading (`Course2/grader.py`)

Grades the processed sections using a Vision-enabled LLM.

**Usage:**

```bash
python Course2/grader.py --ass Ass1
```

**Key Functions:**
- **Section-Specific Grading**: Fetches a single section's content (text + images) and its specific rubric.
- **Vision grading**: Sends images alongside text to the LLM for context-aware grading (e.g., checking graphs or diagrams).
- **Structured Output**: Expects and parses a JSON response from the LLM containing scores and comments for each subsection.
- **Detailed Storage**: Stores the granular breakdown of scores and comments in the `evaluations` table.

Prompt

Can you create me an next js application primarily to generate a platform where students are able complete physics lab worksheet and also answer questions and submit it. I want to use orcle compute for backend service but for now keep everything in the browser's local memory. Also create a dashboard where they will be able to observe their scores. 

For this application I want to have 3 kind of users- students, who will be able to access only their section. TA who will be assigned a specific set of students and will be able to re-grade or make other changes, and the professor who will have full control. 

I am planing to have the grading done by LLM but that would be in the backend.

Make the website modernestic and stylist. Name the website project graviton. Write everything in a new folder Graviton.


#### new

In the worksheet prevent pasting, coping may be allowed and also opening developer tab and injecting any code into it, to maintain academic integrity 
