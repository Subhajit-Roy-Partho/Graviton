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
    group_id NUMBER,
    oci_id VARCHAR2(255) UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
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
    attempt_count NUMBER DEFAULT 0,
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
INSERT INTO users (id, username, name, role, section, group_id) VALUES ('s1', 'student1', 'Alice Student', 'student', 'A', 1);
INSERT INTO users (id, username, name, role, section, group_id) VALUES ('s2', 'student2', 'Bob Peer', 'student', 'A', 1);
INSERT INTO users (id, username, name, role, section, group_id) VALUES ('s3', 'student3', 'Charlie Other', 'student', 'B', 2);
INSERT INTO users (id, username, name, role) VALUES ('t1', 'ta1', 'Tom TA', 'ta');
INSERT INTO users (id, username, name, role) VALUES ('p1', 'prof', 'Dr. Professor', 'professor');

-- Sample Lab: Lab 2 Linear Motion (from store.ts)
INSERT INTO labs (id, title, structure) VALUES (
    'lab-02',
    'Lab 2: Linear Motion',
    '{
      "sections": [
        {
          "id": "sec-objective",
          "title": "Objective",
          "description": "Define the purpose and scope of the experiment.",
          "fields": [
            { "id": "obj_concepts", "label": "What physics concepts/theory/laws were investigated in this lab? What physical quantities were measured?", "type": "textarea", "required": true }
          ]
        },
        {
          "id": "sec-exp1",
          "title": "Experiment 1: Constant Velocity",
          "description": "Data and Analysis for Constant Velocity Motion",
          "fields": [
            { 
              "id": "exp1_table1", 
              "label": "Table 1: Motion Data", 
              "type": "table",
              "tableConfig": {
                "columns": ["Slope of x(t)", "y-intercept of x(t)", "Mean Value of v(t)"],
                "rows": ["Towards the Sensor", "Away from Sensor"],
                "rowHeader": "Direction of Motion"
              }
            },
            { "id": "exp1_analysis_slope", "label": "Show that the value of the slope from the x(t) graph correlates with the mean velocity from the v(t) graph.", "type": "textarea" },
            { "id": "exp1_eq_motion_towards", "label": "Write the equation of motion x(t) algebraically and numerically (Towards Sensor).", "type": "textarea" },
            { "id": "exp1_eq_motion_away", "label": "Write the equation of motion x(t) algebraically and numerically (Away from Sensor).", "type": "textarea" }
          ]
        },
        {
          "id": "sec-exp2",
          "title": "Experiment 2: Constant Acceleration",
          "description": "Data and Analysis for Constant Acceleration",
          "fields": [
            { 
              "id": "exp2_table2", 
              "label": "Table 2: Position vs Time x(t)", 
              "type": "table", 
              "tableConfig": {
                "columns": ["A ± ΔA", "B ± ΔB", "C ± ΔC"],
                "rows": ["Towards the Sensor", "Away from Sensor"],
                "rowHeader": "Direction of Motion"
              }
            },
            { 
              "id": "exp2_table3", 
              "label": "Table 3: Velocity vs Time v(t)", 
              "type": "table",
              "tableConfig": {
                 "columns": ["Slope of v(t)", "y-intercept of v(t)"],
                 "rows": ["Towards the Sensor", "Away from Sensor"],
                 "rowHeader": "Direction of Motion"
              }
            },
            { "id": "exp2_analysis_A", "label": "Show that the coefficient of fit \"A\" is equal to half the acceleration (a = 2A).", "type": "textarea" }
          ]
        },
        {
          "id": "sec-exp3",
          "title": "Experiment 3: Free Fall",
          "description": "Data and Analysis for Free Fall Motion",
          "fields": [
            { 
              "id": "exp3_table_trials", 
              "label": "Table 4: Free Fall Trials", 
              "type": "table",
              "tableConfig": {
                 "columns": ["Trial #", "Slope of v(t)"],
                 "rows": ["1", "2", "3", "4", "5"]
              }
            },
            { "id": "exp3_g_mean", "label": "Mean Value of \"g\"", "type": "number", "suffix": "m/s²" },
            { "id": "exp3_g_std_dev", "label": "Standard Deviation of \"g\"", "type": "number", "suffix": "m/s²" },
            { "id": "exp3_eq_motion_freefall", "label": "Write the equation of motion for free fall (algebraically and numerically).", "type": "textarea" },
            { "id": "exp3_eq_velocity_freefall", "label": "Write the equation for v(t) (algebraically and numerically).", "type": "textarea" },
            { "id": "exp3_g_uncertainty_calc", "label": "Calculate the uncertainty in your value for \"g\" (Δg).", "type": "textarea" },
            { "id": "exp3_g_percent_diff", "label": "What is the percent discrepancy between your value for \"g\" and its accepted value?", "type": "number", "suffix": "%" }
          ]
        },
        {
          "id": "sec-results",
          "title": "Results",
          "description": "Summary of findings.",
          "fields": [
            { "id": "results_classify", "label": "Classify the types of motion as either constant velocity or constant acceleration.", "type": "textarea" },
            { 
              "id": "results_summary_table", 
              "label": "Report all equations of motion for experiments 1-3", 
              "type": "table",
              "tableConfig": {
                "columns": ["Type of Motion", "x(t)", "v(t)"],
                "rows": ["Experiment 1", "Experiment 2", "Experiment 3"]
              }
            },
            { 
              "id": "results_final_g_table", 
              "label": "Reporting the value of \"g\" and its uncertainty", 
              "type": "table",
              "tableConfig": {
                "columns": ["g ± Δg", "% discrepancy"],
                "rows": ["Gravitational Acceleration (m/s²)"]
              }
            }
          ]
        }
      ]
    }'
);

COMMIT;
