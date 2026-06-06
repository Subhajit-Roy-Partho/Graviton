const { createClient } = require('@libsql/client');
require('dotenv').config({ path: '.env.local' }); // Try .env.local first
require('dotenv').config({ path: '.env' });       // Fallback to .env

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!url) {
  console.error('❌ TURSO_DATABASE_URL is not defined in environment variables.');
  process.exit(1);
}

const db = createClient({
  url,
  authToken,
});

async function main() {
  console.log(`🗄️  Graviton Turso Database Deployment`);
  console.log(`=====================================\n`);
  console.log(`Target Database: ${url}\n`);

  try {
    console.log('📋 Creating schema (IF NOT EXISTS)...\n');

    // Create users table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT,
        role TEXT CHECK (role IN ('student', 'ta', 'professor')),
        section TEXT,
        group_id INTEGER,
        assigned_sections TEXT CHECK (json_valid(assigned_sections)),
        canvas_user_id TEXT UNIQUE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('  ✓ Verified/Created users table');
    
    // Create labs table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS labs (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        structure TEXT CHECK (json_valid(structure)),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('  ✓ Verified/Created labs table');
    
    // Create submissions table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS submissions (
        id TEXT PRIMARY KEY,
        lab_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        section TEXT,
        answers TEXT CHECK (json_valid(answers)),
        status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'graded')),
        total_score REAL,
        feedback TEXT,
        attempt_count INTEGER DEFAULT 0,
        canvas_file_id TEXT,
        canvas_folder_id TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (lab_id) REFERENCES labs(id),
        FOREIGN KEY (student_id) REFERENCES users(id),
        UNIQUE (lab_id, student_id)
      )
    `);
    console.log('  ✓ Verified/Created submissions table');
    
    // Create submission_sections table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS submission_sections (
        id TEXT PRIMARY KEY,
        submission_id TEXT NOT NULL,
        section_id TEXT NOT NULL,
        score REAL,
        total_score REAL,
        comment_text TEXT,
        FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
      )
    `);
    console.log('  ✓ Verified/Created submission_sections table');

    await db.execute(`
      CREATE TABLE IF NOT EXISTS grading_runs (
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
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
      )
    `);
    console.log('  ✓ Verified/Created grading_runs table');
    
    // Create student_analytics table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS student_analytics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id TEXT NOT NULL,
        lab_id TEXT NOT NULL,
        attempt_number INTEGER DEFAULT 1,
        time_spent_seconds INTEGER DEFAULT 0,
        final_score REAL,
        submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES users(id),
        FOREIGN KEY (lab_id) REFERENCES labs(id)
      )
    `);
    console.log('  ✓ Verified/Created student_analytics table');
    
    // Create attendance table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS attendance (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id TEXT NOT NULL,
        lab_id TEXT,
        attended_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES users(id),
        FOREIGN KEY (lab_id) REFERENCES labs(id)
      )
    `);
    console.log('  ✓ Verified/Created attendance table');

    await db.execute(`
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
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        published_at DATETIME
      )
    `);
    await db.execute(`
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
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        published_at DATETIME
      )
    `);
    await db.execute(`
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
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        published_at DATETIME
      )
    `);
    await db.execute(`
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
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        activated_at DATETIME
      )
    `);
    await db.execute(`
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
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await db.execute(`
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
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await db.execute(`
      CREATE TABLE IF NOT EXISTS admin_change_entries (
        id TEXT PRIMARY KEY,
        change_set_id TEXT NOT NULL,
        path TEXT NOT NULL,
        before_json TEXT,
        after_json TEXT
      )
    `);
    await db.execute(`
      CREATE TABLE IF NOT EXISTS admin_audit_log (
        id TEXT PRIMARY KEY,
        course_config_id TEXT,
        actor_id TEXT,
        actor_name TEXT,
        actor_role TEXT,
        event_type TEXT NOT NULL,
        details_json TEXT CHECK (json_valid(details_json)),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('  ✓ Verified/Created admin authoring tables');
    
    // Create indexes
    console.log('\n📊 Creating indexes...\n');
    
    await db.execute('CREATE INDEX IF NOT EXISTS idx_submissions_student ON submissions(student_id)');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_submissions_lab ON submissions(lab_id)');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_sub_sections_submission ON submission_sections(submission_id)');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_grading_runs_submission ON grading_runs(submission_id)');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_grading_runs_lab ON grading_runs(lab_id)');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_analytics_student ON student_analytics(student_id)');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_analytics_lab ON student_analytics(lab_id)');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_attendance_student ON attendance(student_id)');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_course_configs_lab_id ON course_configs(lab_id)');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_worksheet_versions_course ON worksheet_versions(course_config_id, status)');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_rubric_versions_course ON rubric_versions(course_config_id, status)');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_admin_change_sets_course ON admin_change_sets(course_config_id, created_at)');
    
    console.log('  ✓ Verified/Created indexes');

    console.log('\n✨ Database deployment complete!\n');

  } catch (error) {
    console.error('\n❌ Error deploying database:', error);
    process.exit(1);
  }
}

main();
