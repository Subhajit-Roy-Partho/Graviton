/**
 * Reset users in database - keep only test users and delete Canvas-synced users
 */

const { createClient } = require('@libsql/client');
require('dotenv').config();

const KEEP_USERS = ['s1', 's2', 's3', 't1', 'test', 'p1'];

async function resetUsers() {
  console.log('🔄 Resetting Users in Database');
  console.log('================================\n');

  const db = createClient({
    url: process.env.TURSO_DATABASE_URL,
    authToken: process.env.TURSO_AUTH_TOKEN
  });

  try {
    // Get current user count
    const beforeCount = await db.execute('SELECT COUNT(*) as count FROM users');
    console.log(`Before: ${beforeCount.rows[0].count} users\n`);

    // Delete all users EXCEPT the ones we want to keep
    const placeholders = KEEP_USERS.map(() => '?').join(',');
    await db.execute({
      sql: `DELETE FROM users WHERE id NOT IN (${placeholders})`,
      args: KEEP_USERS
    });

    console.log('✅ Deleted all Canvas-synced users\n');

    // Get updated count
    const afterCount = await db.execute('SELECT COUNT(*) as count FROM users');
    console.log(`After: ${afterCount.rows[0].count} users\n`);

    // Show remaining users
    const remaining = await db.execute('SELECT id, username, name, role FROM users ORDER BY id');
    console.log('Remaining users:');
    remaining.rows.forEach(u => {
      console.log(`  ${u.id}: ${u.username} (${u.name}) - ${u.role}`);
    });

    console.log('\n✨ User reset complete!\n');

  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  } finally {
    db.close();
  }
}

if (require.main === module) {
  resetUsers();
}

module.exports = { resetUsers };
