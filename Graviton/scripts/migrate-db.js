/**
 * Script to apply database migration - adds password_hash column to users table
 */

const { createClient } = require('@libsql/client');
require('dotenv').config();

async function migrate() {
  console.log('🔄 Applying database migration...');
  console.log('================================\n');

  const db = createClient({
    url: process.env.TURSO_DATABASE_URL || 'file:local-dev.db',
    authToken: process.env.TURSO_AUTH_TOKEN
  });

  try {
    // Check if column already exists
    const tableInfo = await db.execute("PRAGMA table_info(users)");
    const hasPasswordHash = tableInfo.rows.some((row) => row.name === 'password_hash');

    if (hasPasswordHash) {
      console.log('✅ password_hash column already exists, skipping migration');
    } else {
      console.log('📝 Adding password_hash column to users table...');
      await db.execute('ALTER TABLE users ADD COLUMN password_hash TEXT');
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
