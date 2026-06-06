#!/usr/bin/env node
/**
 * Database Initialization Script
 * 
 * This script initializes the SQLite database for Graviton.
 * Run with: node scripts/init-db.js
 */

// Load environment variables
require('dotenv').config({ path: '.env' });

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_PATH = process.env.DATABASE_PATH || path.join(__dirname, '..', 'graviton2.db');

console.log('🗄️  Graviton Database Initialization');
console.log('=====================================\n');
console.log(`Database path: ${DB_PATH}\n`);

// Check if database already exists
if (fs.existsSync(DB_PATH)) {
  console.log('⚠️  Database file already exists!');
  console.log('   To recreate the database, delete the existing file first:\n');
  console.log(`   rm ${DB_PATH}\n`);
  process.exit(1);
}

try {
  const db = new Database(DB_PATH);
  
  // Enable WAL mode for better concurrent access
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  
  console.log('✅ Database connection established\n');
  console.log('📋 Creating schema...\n');
  
  // Create users table
  db.exec(`
    CREATE TABLE users (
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
    );
  `);
  console.log('  ✓ Created users table');
  
  // Create labs table
  db.exec(`
    CREATE TABLE labs (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      structure TEXT CHECK (json_valid(structure)),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);
  console.log('  ✓ Created labs table');
  
  // Create submissions table
  db.exec(`
    CREATE TABLE submissions (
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
    );
  `);
  console.log('  ✓ Created submissions table');
  
  // Create submission_sections table
  db.exec(`
    CREATE TABLE submission_sections (
      id TEXT PRIMARY KEY,
      submission_id TEXT NOT NULL,
      section_id TEXT NOT NULL,
      score REAL,
      total_score REAL,
      comment_text TEXT,
      FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
    );
  `);
  console.log('  ✓ Created submission_sections table');

  db.exec(`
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
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
    );
  `);
  console.log('  ✓ Created grading_runs table');
  
  // Create student_analytics table
  db.exec(`
    CREATE TABLE student_analytics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id TEXT NOT NULL,
      lab_id TEXT NOT NULL,
      attempt_number INTEGER DEFAULT 1,
      time_spent_seconds INTEGER DEFAULT 0,
      final_score REAL,
      submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (student_id) REFERENCES users(id),
      FOREIGN KEY (lab_id) REFERENCES labs(id)
    );
  `);
  console.log('  ✓ Created student_analytics table');
  
  // Create attendance table
  db.exec(`
    CREATE TABLE attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id TEXT NOT NULL,
      lab_id TEXT,
      attended_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (student_id) REFERENCES users(id),
      FOREIGN KEY (lab_id) REFERENCES labs(id)
    );
  `);
  console.log('  ✓ Created attendance table');

  db.exec(`
    CREATE TABLE course_configs (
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
    );

    CREATE TABLE worksheet_versions (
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
    );

    CREATE TABLE rubric_versions (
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
    );

    CREATE TABLE syllabus_documents (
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
    );

    CREATE TABLE admin_assets (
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
    );

    CREATE TABLE admin_change_sets (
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
    );

    CREATE TABLE admin_change_entries (
      id TEXT PRIMARY KEY,
      change_set_id TEXT NOT NULL,
      path TEXT NOT NULL,
      before_json TEXT,
      after_json TEXT
    );

    CREATE TABLE admin_audit_log (
      id TEXT PRIMARY KEY,
      course_config_id TEXT,
      actor_id TEXT,
      actor_name TEXT,
      actor_role TEXT,
      event_type TEXT NOT NULL,
      details_json TEXT CHECK (json_valid(details_json)),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);
  console.log('  ✓ Created admin authoring tables');
  
  // Create indexes
  console.log('\n📊 Creating indexes...\n');
  
  db.exec(`
    CREATE INDEX idx_submissions_student ON submissions(student_id);
    CREATE INDEX idx_submissions_lab ON submissions(lab_id);
    CREATE INDEX idx_sub_sections_submission ON submission_sections(submission_id);
    CREATE INDEX idx_grading_runs_submission ON grading_runs(submission_id);
    CREATE INDEX idx_grading_runs_lab ON grading_runs(lab_id);
    CREATE INDEX idx_analytics_student ON student_analytics(student_id);
    CREATE INDEX idx_analytics_lab ON student_analytics(lab_id);
    CREATE INDEX idx_attendance_student ON attendance(student_id);
    CREATE INDEX idx_course_configs_lab_id ON course_configs(lab_id);
    CREATE INDEX idx_worksheet_versions_course ON worksheet_versions(course_config_id, status);
    CREATE INDEX idx_rubric_versions_course ON rubric_versions(course_config_id, status);
    CREATE INDEX idx_admin_change_sets_course ON admin_change_sets(course_config_id, created_at);
  `);
  console.log('  ✓ Created indexes');
  
  // Insert sample data (optional)
  console.log('\n📝 Inserting sample data...\n');
  
  const sampleLab = {
    id: 'lab-sample',
    title: 'Sample Lab: Linear Motion',
    structure: JSON.stringify({
      sections: [
        {
          id: 'sec-intro',
          title: 'Introduction',
          description: 'Lab introduction',
          fields: [
            {
              id: 'intro_text',
              label: 'What did you learn?',
              type: 'textarea',
              required: true
            }
          ]
        }
      ]
    })
  };
  
  db.prepare('INSERT INTO labs (id, title, structure) VALUES (?, ?, ?)').run(
    sampleLab.id,
    sampleLab.title,
    sampleLab.structure
  );
  console.log('  ✓ Inserted sample lab');
  
  db.close();
  
  console.log('\n✨ Database initialization complete!\n');
  console.log('Next steps:');
  console.log('  1. Configure your .env file with Canvas credentials');
  console.log('  2. Run: npm install');
  console.log('  3. Run: npm run dev');
  console.log('  4. Visit: http://localhost:3000\n');
  
} catch (error) {
  console.error('\n❌ Error initializing database:', error);
  process.exit(1);
}
