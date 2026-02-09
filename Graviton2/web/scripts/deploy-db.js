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
  console.log(`🗄️  Graviton2 Turso Database Deployment`);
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
        role TEXT CHECK (role IN ('student', 'ta', 'professor')),
        section TEXT,
        group_id INTEGER,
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
    
    console.log('  ✓ Verified/Created indexes');

    console.log('\n✨ Database deployment complete!\n');

  } catch (error) {
    console.error('\n❌ Error deploying database:', error);
    process.exit(1);
  }
}

main();
