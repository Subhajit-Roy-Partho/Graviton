# Physics Lab Grading System Database Design

## Overview
This document outlines the SQLite database schema for the physics lab grading system, designed to support the complete grading pipeline including student information, lab submissions, postlab quiz data, and grading results.

## Database Schema

### Core Tables

#### 1. Students Table
Stores basic student information extracted from the PostLab CSV file.

```sql
CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY,           -- Student ID from PostLab CSV
    name TEXT NOT NULL,               -- Student's full name
    section INTEGER NOT NULL,
    section_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_students_name ON students(name);
CREATE INDEX IF NOT EXISTS idx_students_section ON students(section);
```

#### 2. Submissions Table
Stores lab submission data including OCR-converted HTML content.

```sql
CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    file_path TEXT NOT NULL,          -- Original file path in submissions directory
    html_content TEXT,                   -- OCR-converted HTML content
    submitted_date DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES students(id)
);

CREATE INDEX IF NOT EXISTS idx_submissions_student_id ON submissions(student_id);
CREATE INDEX IF NOT EXISTS idx_submissions_file_path ON submissions(file_path);
```

#### 3. PostLab Questions Table
Stores PostLab question metadata.

```sql
CREATE TABLE IF NOT EXISTS postlab_questions (
    id INTEGER PRIMARY KEY,            -- Question ID from CSV headers (e.g., 27129425)
    question_text TEXT NOT NULL,        -- The actual question text
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

#### 4. PostLab Answers Table
Stores student answers to PostLab questions.

```sql
CREATE TABLE IF NOT EXISTS postlab_answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    answer_text TEXT,                    -- Student's answer text
    attempt INTEGER NOT NULL,            -- Which attempt number
    submitted_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES students(id),
    FOREIGN KEY (question_id) REFERENCES postlab_questions(id)
);

CREATE INDEX IF NOT EXISTS idx_postlab_answers_student_id ON postlab_answers(student_id);
CREATE INDEX IF NOT EXISTS idx_postlab_answers_question_id ON postlab_answers(question_id)
);
```

#### 5. Lab Grades Table
Stores grading results for lab questions.

```sql
CREATE TABLE IF NOT EXISTS lab_grades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    question_reference TEXT NOT NULL,   -- Reference to the specific lab question
    score INTEGER CHECK (score >= 1 AND score <= 5),
    grader_notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES students(id)
);

CREATE INDEX IF NOT EXISTS idx_lab_grades_student_id ON lab_grades(student_id);
```

#### 6. PostLab Grades Table
Stores grading results for PostLab questions.

```sql
CREATE TABLE IF NOT EXISTS postlab_grades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    score INTEGER CHECK (score >= 1 AND score <= 5),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES students(id),
    FOREIGN KEY (question_id) REFERENCES postlab_questions(id)
);

CREATE INDEX IF NOT EXISTS idx_postlab_grades_student_id ON postlab_grades(student_id),
    FOREIGN KEY (question_id) REFERENCES postlab_questions(id)
);

CREATE INDEX IF NOT EXISTS idx_postlab_grades_question_id ON postlab_grades(question_id)
);
```

## Entity Relationship Diagram

```mermaid
erDiagram
    students ||--o{ submissions : "has"
    students ||--o{ postlab_answers : "submits"
    students ||--o{ lab_grades : "receives"
    students ||--o{ postlab_grades : "receives"
    postlab_questions ||--o{ postlab_answers : "answered"
    postlab_questions ||--o{ postlab_grades : "graded"
    postlab_answers }o--|| postlab_questions : "for"
    postlab_grades }o--|| postlab_questions : "for"
    students {
        INTEGER id PK
        TEXT name
        INTEGER section
        INTEGER section_id
        DATETIME created_at
    }

    submissions {
        INTEGER id PK
        INTEGER student_id FK
        TEXT file_path
        TEXT html_content
        DATETIME submitted_date
        DATETIME created_at
    }

    postlab_questions {
        INTEGER id PK
        TEXT question_text
        DATETIME created_at
    }

    postlab_answers {
        INTEGER id PK
        INTEGER student_id FK
        INTEGER question_id FK
        TEXT answer_text
        INTEGER attempt
        DATETIME submitted_at
        DATETIME created_at
    }

    lab_grades {
        INTEGER id PK
        INTEGER student_id FK
        TEXT question_reference
        INTEGER score
        DATETIME created_at
    }
```

## Data Model for Grading Pipeline

### 1. Student Information Flow
- Extract from PostLab CSV: name, id, section, section_id
- Store in students table

### 2. Lab Submission Processing
- Process files from `submissions/` directory
- Convert PDFs/images to HTML via OCR
- Store in submissions table with reference to student

### 3. PostLab Data Integration
- Parse question IDs from CSV headers (e.g., 27129425, 27129426, 27129427)

### 4. Grading Results Storage
- Store individual question grades (1-5 scale)
- Support for grader notes and metadata

### 5. Query Support
The schema supports queries for:
- Individual student performance
- Section-level analytics
- Question-level analysis
- Submission history tracking

## Implementation Files

The following files will be created:

1. [`database/schema.sql`](database/schema.sql:1): Complete SQL table creation scripts
2. [`database/init.sql`](database/init.sql:1): Database initialization script
3. [`physics_lab_grading.db`](physics_lab_grading.db:1): SQLite database file
4. [`database_design.md`](database_design.md:1): This documentation file

## Usage Examples

### Insert Student
```sql
INSERT INTO students (id, name, section, section_id)
VALUES (737645, 'Sierra Huang', 66048, 347980);
```

## Next Steps

1. Create the actual SQLite database file
2. Implement data import scripts
3. Create API endpoints for data access
4. Build grading automation tools
