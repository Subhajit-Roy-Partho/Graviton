#!/usr/bin/env node
/**
 * Database Initialization Script
 * 
 * This script initializes the SQLite database for Graviton2.
 * Run with: node scripts/init-db.js
 */

// Load environment variables
require('dotenv').config({ path: '.env' });

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_PATH = process.env.DATABASE_PATH || path.join(__dirname, '..', 'graviton2.db');

console.log('🗄️  Graviton2 Database Initialization');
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
      role TEXT CHECK (role IN ('student', 'ta', 'professor')),
      section TEXT,
      group_id INTEGER,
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
