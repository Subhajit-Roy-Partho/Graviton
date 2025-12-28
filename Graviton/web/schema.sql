-- Database Schema for Graviton/Web Project (OCI ATP)

-- ===================================================================================
-- 1. CLEANUP (Optional - for development/reset)
-- ===================================================================================
-- DROP TABLE submission_sections CASCADE CONSTRAINTS;
-- DROP TABLE submissions CASCADE CONSTRAINTS;
-- DROP TABLE labs CASCADE CONSTRAINTS;
-- DROP TABLE users CASCADE CONSTRAINTS;
-- DROP ROLE student_app_role;

-- ===================================================================================
-- 2. TABLE DEFINITIONS
-- ===================================================================================

-- USERS Table
CREATE TABLE users (
    id VARCHAR2(50) PRIMARY KEY,
    username VARCHAR2(50) NOT NULL UNIQUE,
    name VARCHAR2(100) NOT NULL,
    role VARCHAR2(20) CHECK (role IN ('student', 'ta', 'professor')),
    section VARCHAR2(20),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- LABS Table (Assignments)
-- Stores the structure of labs as a JSON blob for flexibility
CREATE TABLE labs (
    id VARCHAR2(50) PRIMARY KEY,
    title VARCHAR2(200) NOT NULL,
    structure CLOB CHECK (structure IS JSON),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- SUBMISSIONS Table
-- Captures the student's submission state
CREATE TABLE submissions (
    id VARCHAR2(50) DEFAULT SYS_GUID() PRIMARY KEY,
    lab_id VARCHAR2(50) NOT NULL,
    student_id VARCHAR2(50) NOT NULL,
    section VARCHAR2(20),
    answers CLOB CHECK (answers IS JSON),
    status VARCHAR2(20) DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'graded')),
    total_score NUMBER,
    feedback CLOB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_submission_lab FOREIGN KEY (lab_id) REFERENCES labs(id),
    CONSTRAINT fk_submission_user FOREIGN KEY (student_id) REFERENCES users(id),
    CONSTRAINT uq_submission_student_lab UNIQUE (lab_id, student_id)
);

-- SUBMISSION_SECTIONS Table
-- Stores granular grading data for each section of a submission.
-- This allows LLMs to grade section-by-section and store comments.
CREATE TABLE submission_sections (
    id VARCHAR2(50) DEFAULT SYS_GUID() PRIMARY KEY,
    submission_id VARCHAR2(50) NOT NULL,
    section_id VARCHAR2(50) NOT NULL,
    score NUMBER,
    total_score NUMBER,
    comment_text CLOB,
    CONSTRAINT fk_sub_section_submission FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
);

-- ===================================================================================
-- 3. PERMISSIONS & ROLES
-- ===================================================================================

-- Create a role for the application to allow direct writes
CREATE ROLE student_app_role;

-- Grant permissions to the role
-- Students need to INSERT/UPDATE their own submissions.
-- In a real OCI setup, you'd likely map this role to a database user or use ORDS.
GRANT SELECT, INSERT, UPDATE ON submissions TO student_app_role;
GRANT SELECT, INSERT, UPDATE ON submission_sections TO student_app_role;
GRANT SELECT ON labs TO student_app_role;
GRANT SELECT ON users TO student_app_role;

-- ===================================================================================
-- 4. SAMPLE DATA
-- ===================================================================================

-- Mock Users (from store.ts)
INSERT INTO users (id, username, name, role, section) VALUES ('s1', 'student1', 'Alice Student', 'student', 'A');
INSERT INTO users (id, username, name, role, section) VALUES ('s2', 'student2', 'Bob Peer', 'student', 'A');
INSERT INTO users (id, username, name, role, section) VALUES ('s3', 'student3', 'Charlie Other', 'student', 'B');
INSERT INTO users (id, username, name, role) VALUES ('t1', 'ta1', 'Tom TA', 'ta');
INSERT INTO users (id, username, name, role) VALUES ('p1', 'prof', 'Dr. Professor', 'professor');

-- Sample Lab: Lab 2 Linear Motion (from store.ts)
INSERT INTO labs (id, title, structure) VALUES (
    'lab-02',
    'Lab 2: Linear Motion',
    '{
      "sections": [
        {
          "id": "sec-reaction",
          "title": "Activity 1: Reaction Time",
          "description": "Measure your reaction time using the ruler drop method.",
          "fields": [
            { "id": "reaction_dist", "label": "Drop Distance (d)", "type": "number", "suffix": "m", "required": true },
            { "id": "reaction_time", "label": "Calculated Time (t)", "type": "number", "suffix": "s", "required": true },
            { "id": "reaction_uncert", "label": "Uncertainty (Δt)", "type": "number", "suffix": "s", "required": true }
          ]
        },
        {
          "id": "sec-shared",
          "title": "Group Experimental Data",
          "description": "Enter data collected by your group. This is shared with your section.",
          "isSharedData": true,
          "fields": [
            { "id": "track_angle", "label": "Track Angle", "type": "number", "suffix": "degrees" },
            { "id": "cart_mass", "label": "Cart Mass", "type": "number", "suffix": "kg" },
            { "id": "avg_velocity", "label": "Average Velocity (Trial 1)", "type": "number", "suffix": "m/s" }
          ]
        },
        {
          "id": "sec-analysis",
          "title": "Analysis & Questions",
          "description": "Analyze your data and answer the following questions.",
          "fields": [
            { "id": "g_calc", "label": "Calculated value for g", "type": "number", "suffix": "m/s²" },
            { "id": "g_percent_error", "label": "Percent Discrepancy", "type": "number", "suffix": "%" },
            { "id": "motion_eq", "label": "Write the equation of motion numerically x(t)", "type": "text", "placeholder": "e.g., x(t) = 0.5t^2 + ..." },
            { "id": "conclusion", "label": "Conclusion", "type": "textarea", "placeholder": "Summarize your findings..." }
          ]
        }
      ]
    }'
);

COMMIT;
