-- Physics Lab Grading System Database Schema
-- SQLite 3.x compatible

-- -------------------------------------------------
-- Table: students
-- -------------------------------------------------
CREATE TABLE IF NOT EXISTS students (
 id INTEGER PRIMARY KEY,           -- Student ID from PostLab CSV
    name TEXT NOT NULL,               -- Student's full name
    section INTEGER NOT NULL,
    section_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_students_name ON students(name);
CREATE INDEX IF NOT EXISTS idx_students_section ON students(section);

-- -------------------------------------------------
-- Table: submissions
-- -------------------------------------------------
CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    file_path TEXT NOT NULL,          -- Original file path in submissions directory
    html_content TEXT,                -- OCR‑converted HTML content
    submitted_date DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_submissions_student_id ON submissions(student_id);
CREATE INDEX IF NOT EXISTS idx_submissions_file_path ON submissions(file_path);

-- -------------------------------------------------
-- Table: postlab_questions
-- -------------------------------------------------
CREATE TABLE IF NOT EXISTS postlab_questions (
    id INTEGER PRIMARY KEY,            -- Question ID from CSV header (e.g., 27129425)
    question_text TEXT NOT NULL,      -- Full question text
    question_number INTEGER,          -- Question number (1, 2, 3, etc.)
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- -------------------------------------------------
-- Table: postlab_answers
-- -------------------------------------------------
CREATE TABLE IF NOT EXISTS postlab_answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    answer_text TEXT,                 -- Student's answer
    attempt INTEGER NOT NULL,         -- Attempt number
    submitted_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
    FOREIGN KEY (question_id) REFERENCES postlab_questions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_postlab_answers_student_id ON postlab_answers(student_id);
CREATE INDEX IF NOT EXISTS idx_postlab_answers_question_id ON postlab_answers(question_id);

-- -------------------------------------------------
-- Table: lab_grades
-- -------------------------------------------------
CREATE TABLE IF NOT EXISTS lab_grades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    question_reference TEXT NOT NULL,   -- Reference to the specific lab question (e.g., "Q1")
    score INTEGER CHECK (score BETWEEN 1 AND 5),
    grader_notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_lab_grades_student_id ON lab_grades(student_id);

-- -------------------------------------------------
-- Table: postlab_grades
-- -------------------------------------------------
CREATE TABLE IF NOT EXISTS postlab_grades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL UNIQUE,  -- One row per student
    -- Detailed grading for Q1 (3 points total)
    q1_score REAL CHECK (q1_score BETWEEN 0 AND 3),
    q1_comment TEXT,
    -- Detailed grading for Q2 (3 points total)
    q2_score REAL CHECK (q2_score BETWEEN 0 AND 3),
    q2_comment TEXT,
    -- Detailed grading for Q3 (4 points total)
    q3_score REAL CHECK (q3_score BETWEEN 0 AND 4),
    q3_comment TEXT,
    -- Total score (sum of q1_score + q2_score + q3_score, out of 10 points)
    total_score REAL CHECK (total_score BETWEEN 0 AND 10),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_postlab_grades_student_id ON postlab_grades(student_id);