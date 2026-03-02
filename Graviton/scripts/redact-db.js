const { createClient } = require('@libsql/client');
require('dotenv').config({ path: '.env.local' });
require('dotenv').config({ path: '.env' });

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!url) {
  console.error('❌ TURSO_DATABASE_URL is not defined.');
  process.exit(1);
}

const db = createClient({
  url,
  authToken,
});

async function redactPii() {
  console.log('🔒 Redacting PII from Database...');
  
  try {
    // 1. Get all users
    const result = await db.execute('SELECT id, canvas_user_id, name FROM users');
    const users = result.rows;

    console.log(`Found ${users.length} users to process.`);

    for (const user of users) {
      if (!user.canvas_user_id) continue;

      const redactedName = `Student ${user.canvas_user_id}`;
      const redactedEmail = `${user.canvas_user_id}@anon.graviton`;

      // Check if already redacted
      if (user.name === redactedName) continue;

      console.log(`  - Redacting user ${user.id} (${user.name || 'No Name'})`);
      
      await db.execute({
        sql: `UPDATE users SET name = ?, username = ? WHERE id = ?`,
        args: [redactedName, redactedEmail, user.id]
      });
    }

    console.log('\n✨ Database successfully anonymized.');
    
  } catch (error) {
    console.error('❌ Error during redaction:', error);
    process.exit(1);
  }
}

redactPii();
