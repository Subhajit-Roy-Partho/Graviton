/**
 * Migration 003: add users.assigned_sections for TA section ownership
 */

const { createClient } = require('@libsql/client');
require('dotenv').config();

async function migrate() {
  console.log('🔄 Migration 003 — users.assigned_sections');
  console.log('==========================================\n');

  const db = createClient({
    url: process.env.TURSO_DATABASE_URL || 'file:local-dev.db',
    authToken: process.env.TURSO_AUTH_TOKEN
  });

  try {
    const tableInfo = await db.execute('PRAGMA table_info(users)');
    const hasAssignedSections = tableInfo.rows.some((row) => row.name === 'assigned_sections');

    if (hasAssignedSections) {
      console.log('✅ assigned_sections column already exists, skipping migration');
    } else {
      console.log('📝 Adding assigned_sections column to users table...');
      await db.execute('ALTER TABLE users ADD COLUMN assigned_sections TEXT CHECK (json_valid(assigned_sections))');
      console.log('✅ Migration completed successfully\n');
    }
  } catch (error) {
    console.error('❌ Migration failed:', error);
    process.exit(1);
  } finally {
    db.close();
  }
}

if (require.main === module) {
  migrate();
}

module.exports = { migrate };
