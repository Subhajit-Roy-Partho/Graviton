/**
 * Migration 002: Add student_analytics, attendance tables and missing indexes
 *
 * Safe to run multiple times — uses IF NOT EXISTS and PRAGMA checks throughout.
 * Never drops or truncates existing data.
 */

const { createClient } = require('@libsql/client');
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.local') });

// ─── env validation ───────────────────────────────────────────────────────────

function checkEnv() {
  const issues = [];

  const required = ['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'NEXTAUTH_SECRET'];
  for (const key of required) {
    if (!process.env[key]) issues.push(`  ✗ ${key} is missing`);
  }

  const llmVars = ['LLM_BASE_URL', 'LLM_API_KEY', 'LLM_MODEL'];
  const llmMissing = llmVars.filter(k => !process.env[k]);
  if (llmMissing.length > 0) {
    issues.push(`  ⚠  LLM grading vars not set (scripts/grade-lab-*.js won't work): ${llmMissing.join(', ')}`);
  }

  const placeholders = ['CANVAS_OAUTH_CLIENT_ID', 'CANVAS_OAUTH_CLIENT_SECRET'];
  for (const key of placeholders) {
    const val = process.env[key] || '';
    if (!val || val.includes('your_') || val.includes('_here')) {
      issues.push(`  ⚠  ${key} still has placeholder value — Canvas OAuth won't work`);
    }
  }

  if (issues.length > 0) {
    console.log('\n⚠  ENV CHECK — issues found:');
    issues.forEach(i => console.log(i));
    console.log('');
  } else {
    console.log('✅ ENV CHECK — all required variables are set\n');
  }
}

// ─── helpers ─────────────────────────────────────────────────────────────────

async function tableExists(db, tableName) {
  const result = await db.execute({
    sql: "SELECT name FROM sqlite_master WHERE type='table' AND name=?",
    args: [tableName],
  });
  return result.rows.length > 0;
}

async function indexExists(db, indexName) {
  const result = await db.execute({
    sql: "SELECT name FROM sqlite_master WHERE type='index' AND name=?",
    args: [indexName],
  });
  return result.rows.length > 0;
}

// ─── migration steps ─────────────────────────────────────────────────────────

async function migrateStudentAnalytics(db) {
  if (await tableExists(db, 'student_analytics')) {
    console.log('  ✓ student_analytics — already exists, skipping');
    return;
  }
  console.log('  + Creating student_analytics table...');
  await db.execute(`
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
    )
  `);
  console.log('  ✓ student_analytics created');
}

async function migrateAttendance(db) {
  if (await tableExists(db, 'attendance')) {
    console.log('  ✓ attendance — already exists, skipping');
    return;
  }
  console.log('  + Creating attendance table...');
  await db.execute(`
    CREATE TABLE attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id TEXT NOT NULL,
      lab_id TEXT,
      attended_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (student_id) REFERENCES users(id),
      FOREIGN KEY (lab_id) REFERENCES labs(id)
    )
  `);
  console.log('  ✓ attendance created');
}

async function migrateIndexes(db) {
  const indexes = [
    { name: 'idx_analytics_student', sql: 'CREATE INDEX idx_analytics_student ON student_analytics(student_id)' },
    { name: 'idx_analytics_lab',     sql: 'CREATE INDEX idx_analytics_lab ON student_analytics(lab_id)' },
    { name: 'idx_attendance_student', sql: 'CREATE INDEX idx_attendance_student ON attendance(student_id)' },
  ];

  for (const idx of indexes) {
    if (await indexExists(db, idx.name)) {
      console.log(`  ✓ ${idx.name} — already exists, skipping`);
    } else {
      console.log(`  + Creating index ${idx.name}...`);
      await db.execute(idx.sql);
      console.log(`  ✓ ${idx.name} created`);
    }
  }
}

// ─── main ─────────────────────────────────────────────────────────────────────

async function migrate() {
  console.log('🔄 Migration 002 — student_analytics, attendance, indexes');
  console.log('==========================================================\n');

  checkEnv();

  const db = createClient({
    url: process.env.TURSO_DATABASE_URL || 'file:local-dev.db',
    authToken: process.env.TURSO_AUTH_TOKEN,
  });

  try {
    console.log('📋 Applying migrations...\n');

    await migrateStudentAnalytics(db);
    await migrateAttendance(db);
    await migrateIndexes(db);

    console.log('\n✅ Migration 002 complete — no existing data was modified.');
  } catch (error) {
    console.error('\n❌ Migration failed:', error);
    process.exit(1);
  } finally {
    db.close();
  }
}

if (require.main === module) {
  migrate();
}

module.exports = { migrate };
