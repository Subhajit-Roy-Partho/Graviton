#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { createClient } = require('@libsql/client');

async function main() {
  const dbUrl = process.env.TURSO_DATABASE_URL || 'file:demo/graviton-demo.db';
  const payloadPath = path.join(__dirname, 'measurement-table-demo-submission.json');
  const payload = JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
  const db = createClient({ url: dbUrl, authToken: process.env.TURSO_AUTH_TOKEN });

  const execs = [
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role TEXT CHECK (role IN ('student', 'ta', 'professor')),
      section TEXT,
      group_id INTEGER,
      assigned_sections TEXT CHECK (json_valid(assigned_sections)),
      canvas_user_id TEXT UNIQUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS labs (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      structure TEXT CHECK (json_valid(structure)),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS submissions (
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
    )`,
    `CREATE TABLE IF NOT EXISTS submission_sections (
      id TEXT PRIMARY KEY,
      submission_id TEXT NOT NULL,
      section_id TEXT NOT NULL,
      score REAL,
      total_score REAL,
      comment_text TEXT,
      FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS grading_runs (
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
    )`,
    `CREATE INDEX IF NOT EXISTS idx_submissions_student ON submissions(student_id)`,
    `CREATE INDEX IF NOT EXISTS idx_submissions_lab ON submissions(lab_id)`,
    `CREATE INDEX IF NOT EXISTS idx_sub_sections_submission ON submission_sections(submission_id)`,
    `CREATE INDEX IF NOT EXISTS idx_grading_runs_submission ON grading_runs(submission_id)`,
    `CREATE INDEX IF NOT EXISTS idx_grading_runs_lab ON grading_runs(lab_id)`,
  ];

  try {
    for (const sql of execs) {
      await db.execute(sql);
    }

    await db.execute({
      sql: `INSERT OR REPLACE INTO users (id, username, name, role, section, group_id, assigned_sections)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: ['s1', 'student1', 'Alice Student', 'student', 'A', 1, null],
    });

    await db.execute({
      sql: `INSERT OR REPLACE INTO labs (id, title, structure)
            VALUES (?, ?, ?)`,
      args: [
        'lab-01',
        'Lab 1: Measurements of a Table',
        JSON.stringify({ sections: [{ id: 'demo', title: 'Measurements of a Table Demo' }] }),
      ],
    });

    await db.execute({
      sql: `INSERT OR REPLACE INTO submissions (
              id, lab_id, student_id, section, answers, status, total_score, feedback,
              attempt_count, canvas_file_id, canvas_folder_id, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'submitted', NULL, NULL, ?, NULL, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      args: [
        'demo-lab01-s1',
        payload.labId,
        payload.studentId,
        payload.section,
        JSON.stringify(payload.answers),
        1,
      ],
    });

    await db.execute({
      sql: 'DELETE FROM submission_sections WHERE submission_id = ?',
      args: ['demo-lab01-s1'],
    });

    await db.execute({
      sql: 'DELETE FROM grading_runs WHERE submission_id = ?',
      args: ['demo-lab01-s1'],
    });

    const verify = await db.execute({
      sql: `SELECT id, lab_id, student_id, status, attempt_count
            FROM submissions
            WHERE id = ?`,
      args: ['demo-lab01-s1'],
    });

    console.log(`Demo DB ready at ${dbUrl}`);
    console.log('Inserted submission row:');
    console.log(JSON.stringify(verify.rows[0], null, 2));
  } finally {
    db.close();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
