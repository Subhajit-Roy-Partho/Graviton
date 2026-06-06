/**
 * Script to seed initial users into the database
 * Creates test users: students, TA, and test_user
 */

const { createClient } = require('@libsql/client');
require('dotenv').config();

async function seedUsers() {
  console.log('👥 Seeding Users to Database');
  console.log('=============================\n');

  const db = createClient({
    url: process.env.TURSO_DATABASE_URL || 'file:local-dev.db',
    authToken: process.env.TURSO_AUTH_TOKEN
  });

  try {
    const users = [
      { id: 's1', username: 'student1', name: 'Alice Student', role: 'student', section: 'A', group_id: 1, assigned_sections: null },
      { id: 's2', username: 'student2', name: 'Bob Peer', role: 'student', section: 'A', group_id: 1, assigned_sections: null },
      { id: 's3', username: 'student3', name: 'Charlie Other', role: 'student', section: 'B', group_id: 2, assigned_sections: null },
      { id: 't1', username: 'ta1', name: 'Tom TA', role: 'ta', section: null, group_id: null, assigned_sections: JSON.stringify(['A']) },
      { id: 'test', username: 'test_user', name: 'Test User', role: 'student', section: 'Test', group_id: null, assigned_sections: null },
      { id: 'p1', username: 'prof', name: 'Dr. Professor', role: 'professor', section: null, group_id: null, assigned_sections: null }
    ];

    for (const user of users) {
      // Check if user exists
      const existing = await db.execute({
        sql: 'SELECT id FROM users WHERE id = ?',
        args: [user.id]
      });

      if (existing.rows.length > 0) {
        await db.execute({
          sql: `
            UPDATE users
            SET username = ?, name = ?, role = ?, section = ?, group_id = ?, assigned_sections = ?
            WHERE id = ?
          `,
          args: [
            user.username,
            user.name,
            user.role,
            user.section,
            user.group_id,
            user.assigned_sections,
            user.id,
          ]
        });
        console.log(`🔄 Updated user: ${user.username} (${user.role})`);
      } else {
        await db.execute({
          sql: `INSERT INTO users (id, username, name, role, section, group_id, assigned_sections) 
                VALUES (?, ?, ?, ?, ?, ?, ?)`,
          args: [user.id, user.username, user.name, user.role, user.section, user.group_id, user.assigned_sections]
        });
        console.log(`✅ Created user: ${user.username} (${user.role})`);
      }
    }

    console.log('\n✨ User seeding complete!\n');

  } catch (error) {
    console.error('❌ Error seeding users:', error);
    process.exit(1);
  } finally {
    db.close();
  }
}

if (require.main === module) {
  seedUsers();
}

module.exports = { seedUsers };
