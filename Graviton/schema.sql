-- Database Schema for graviton project (SQLite/Turso)

-- ===================================================================================
-- 1. CLEANUP (Optional - for development/reset)
-- ===================================================================================
-- DROP TABLE IF EXISTS submission_sections;
-- DROP TABLE IF EXISTS submissions;
-- DROP TABLE IF EXISTS labs;
-- DROP TABLE IF EXISTS users;

-- ===================================================================================
-- 2. TABLE DEFINITIONS
-- ===================================================================================

-- USERS Table
CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT,
    role TEXT CHECK (
        role IN ('student', 'ta', 'professor')
    ),
    section TEXT,
    group_id INTEGER,
    assigned_sections TEXT CHECK (json_valid(assigned_sections)),
    canvas_user_id TEXT UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- LABS Table (Assignments)
-- Stores the structure of labs as a JSON blob for flexibility
CREATE TABLE labs (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    structure TEXT CHECK (json_valid(structure)),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- SUBMISSIONS Table
-- Captures the student's submission state
CREATE TABLE submissions (
    id TEXT PRIMARY KEY,
    lab_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    section TEXT,
    answers TEXT CHECK (json_valid(answers)),
    status TEXT DEFAULT 'draft' CHECK (
        status IN (
            'draft',
            'submitted',
            'graded'
        )
    ),
    total_score REAL,
    feedback TEXT,
    attempt_count INTEGER DEFAULT 0,
    canvas_file_id TEXT,
    canvas_folder_id TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_submission_lab FOREIGN KEY (lab_id) REFERENCES labs (id),
    CONSTRAINT fk_submission_user FOREIGN KEY (student_id) REFERENCES users (id),
    CONSTRAINT uq_submission_student_lab UNIQUE (lab_id, student_id)
);

-- SUBMISSION_SECTIONS Table
-- Stores granular grading data for each section of a submission.
-- This allows LLMs to grade section-by-section and store comments.
CREATE TABLE submission_sections (
    id TEXT PRIMARY KEY,
    submission_id TEXT NOT NULL,
    section_id TEXT NOT NULL,
    score REAL,
    total_score REAL,
    comment_text TEXT,
    CONSTRAINT fk_sub_section_submission FOREIGN KEY (submission_id) REFERENCES submissions (id) ON DELETE CASCADE
);

-- GRADING_RUNS Table
-- Stores metadata for each automated grading execution.
CREATE TABLE grading_runs (
    id TEXT PRIMARY KEY,
    submission_id TEXT NOT NULL,
    lab_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    rubric_version TEXT,
    llm_model TEXT,
    llm_base_url TEXT,
    status TEXT CHECK (status IN ('success', 'partial', 'failed')),
    total_score REAL,
    max_score REAL,
    error_text TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_grading_run_submission FOREIGN KEY (submission_id) REFERENCES submissions (id) ON DELETE CASCADE
);

-- ===================================================================================
-- 2B. ADMIN AUTHORING TABLES
-- ===================================================================================

CREATE TABLE IF NOT EXISTS course_configs (
    id TEXT PRIMARY KEY,
    lab_id TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    rubric_dir TEXT,
    active_syllabus_version_id TEXT,
    current_published_worksheet_version_id TEXT,
    current_draft_worksheet_version_id TEXT,
    current_published_rubric_version_id TEXT,
    current_draft_rubric_version_id TEXT,
    created_by TEXT,
    updated_by TEXT,
    published_by TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    published_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS worksheet_versions (
    id TEXT PRIMARY KEY,
    course_config_id TEXT NOT NULL,
    version_number INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
    title TEXT NOT NULL,
    structure_json TEXT NOT NULL CHECK (json_valid(structure_json)),
    created_by TEXT,
    updated_by TEXT,
    published_by TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    published_at TIMESTAMP,
    FOREIGN KEY (course_config_id) REFERENCES course_configs(id)
);

CREATE TABLE IF NOT EXISTS rubric_versions (
    id TEXT PRIMARY KEY,
    course_config_id TEXT NOT NULL,
    worksheet_version_id TEXT,
    version_number INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
    total_points REAL DEFAULT 0,
    rubric_json TEXT NOT NULL CHECK (json_valid(rubric_json)),
    llm_description TEXT,
    created_by TEXT,
    updated_by TEXT,
    published_by TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    published_at TIMESTAMP,
    FOREIGN KEY (course_config_id) REFERENCES course_configs(id),
    FOREIGN KEY (worksheet_version_id) REFERENCES worksheet_versions(id)
);

CREATE TABLE IF NOT EXISTS syllabus_documents (
    id TEXT PRIMARY KEY,
    course_config_id TEXT NOT NULL,
    version_number INTEGER NOT NULL,
    file_name TEXT NOT NULL,
    mime_type TEXT,
    status TEXT NOT NULL CHECK (status IN ('draft', 'active', 'archived')),
    canvas_file_id TEXT,
    canvas_folder_id TEXT,
    storage_url TEXT,
    created_by TEXT,
    activated_by TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    activated_at TIMESTAMP,
    FOREIGN KEY (course_config_id) REFERENCES course_configs(id)
);

CREATE TABLE IF NOT EXISTS admin_assets (
    id TEXT PRIMARY KEY,
    course_config_id TEXT NOT NULL,
    rubric_version_id TEXT,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    file_name TEXT NOT NULL,
    mime_type TEXT,
    canvas_file_id TEXT,
    canvas_folder_id TEXT,
    storage_url TEXT,
    metadata_json TEXT CHECK (json_valid(metadata_json)),
    created_by TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (course_config_id) REFERENCES course_configs(id),
    FOREIGN KEY (rubric_version_id) REFERENCES rubric_versions(id)
);

CREATE TABLE IF NOT EXISTS admin_change_sets (
    id TEXT PRIMARY KEY,
    course_config_id TEXT NOT NULL,
    actor_id TEXT,
    actor_name TEXT,
    actor_role TEXT,
    action_type TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    summary TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (course_config_id) REFERENCES course_configs(id)
);

CREATE TABLE IF NOT EXISTS admin_change_entries (
    id TEXT PRIMARY KEY,
    change_set_id TEXT NOT NULL,
    path TEXT NOT NULL,
    before_json TEXT,
    after_json TEXT,
    FOREIGN KEY (change_set_id) REFERENCES admin_change_sets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS admin_audit_log (
    id TEXT PRIMARY KEY,
    course_config_id TEXT,
    actor_id TEXT,
    actor_name TEXT,
    actor_role TEXT,
    event_type TEXT NOT NULL,
    details_json TEXT CHECK (json_valid(details_json)),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (course_config_id) REFERENCES course_configs(id)
);

-- ===================================================================================
-- 3. PERMISSIONS & ROLES (Not needed for SQLite/Turso)
-- ===================================================================================
-- SQLite doesn't use the same user/role model as Oracle.
-- Access is controlled by the application connection.

-- ===================================================================================
-- 4. SAMPLE DATA
-- ===================================================================================

-- Mock Users (from store.ts)
INSERT INTO
    users (
        id,
        username,
        name,
        role,
        section,
        group_id,
        assigned_sections
    )
VALUES (
        's1',
        'student1',
        'Alice Student',
        'student',
        'A',
        1,
        NULL
    );

INSERT INTO
    users (
        id,
        username,
        name,
        role,
        section,
        group_id,
        assigned_sections
    )
VALUES (
        's2',
        'student2',
        'Bob Peer',
        'student',
        'A',
        1,
        NULL
    );

INSERT INTO
    users (
        id,
        username,
        name,
        role,
        section,
        group_id,
        assigned_sections
    )
VALUES (
        's3',
        'student3',
        'Charlie Other',
        'student',
        'B',
        2,
        NULL
    );

INSERT INTO
    users (id, username, name, role, assigned_sections)
VALUES ('t1', 'ta1', 'Tom TA', 'ta', '["A"]');

INSERT INTO
    users (id, username, name, role, assigned_sections)
VALUES (
        'p1',
        'prof',
        'Dr. Professor',
        'professor',
        NULL
    );

-- Sample Lab: Lab 2 Linear Motion (from store.ts)
INSERT INTO
    labs (id, title, structure)
VALUES (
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
