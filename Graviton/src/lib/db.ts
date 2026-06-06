import { createClient } from '@libsql/client';
import dotenv from 'dotenv';

dotenv.config();

const url = process.env.TURSO_DATABASE_URL || 'file:local-dev.db';
const authToken = process.env.TURSO_AUTH_TOKEN;

export const db = createClient({
  url,
  authToken,
});

let ensureCoreSchemaPromise: Promise<void> | null = null;

const CORE_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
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
  `CREATE TABLE IF NOT EXISTS student_analytics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id TEXT NOT NULL,
    lab_id TEXT NOT NULL,
    attempt_number INTEGER DEFAULT 1,
    time_spent_seconds INTEGER DEFAULT 0,
    final_score REAL,
    submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES users(id),
    FOREIGN KEY (lab_id) REFERENCES labs(id)
  )`,
  `CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id TEXT NOT NULL,
    lab_id TEXT,
    attended_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES users(id),
    FOREIGN KEY (lab_id) REFERENCES labs(id)
  )`,
];

const DEMO_USER_SEEDS = [
  ['s1', 'student1', 'Alice Student', 'student', 'A', 1, null],
  ['s2', 'student2', 'Bob Peer', 'student', 'A', 1, null],
  ['s3', 'student3', 'Charlie Other', 'student', 'B', 2, null],
  ['t1', 'ta1', 'Tom TA', 'ta', null, null, JSON.stringify(['A'])],
  ['p1', 'prof', 'Dr. Professor', 'professor', null, null, null],
] as const;

export async function ensureCoreSchema(): Promise<void> {
  if (!ensureCoreSchemaPromise) {
    ensureCoreSchemaPromise = (async () => {
      for (const statement of CORE_SCHEMA_STATEMENTS) {
        await db.execute(statement);
      }

      for (const userArgs of DEMO_USER_SEEDS) {
        await db.execute({
          sql: `
            INSERT OR IGNORE INTO users (id, username, name, role, section, group_id, assigned_sections)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `,
          args: [...userArgs],
        });
      }
    })().catch((error) => {
      ensureCoreSchemaPromise = null;
      throw error;
    });
  }

  await ensureCoreSchemaPromise;
}

/**
 * Helper function to generate UUID (for primary keys)
 */
export function generateUUID(): string {
  return crypto.randomUUID();
}
