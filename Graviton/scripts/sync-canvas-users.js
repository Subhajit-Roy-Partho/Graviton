/**
 * Script to sync users from Canvas LMS to local database
 * Fetches all enrolled users from Canvas course and creates user accounts
 */

const axios = require('axios');
const { createClient } = require('@libsql/client');
require('dotenv').config();

const CANVAS_API_TOKEN = process.env.CANVAS_API_TOKEN;
const CANVAS_BASE_URL = process.env.CANVAS_BASE_URL;
const CANVAS_COURSE_ID = process.env.CANVAS_COURSE_ID;

if (!CANVAS_API_TOKEN || !CANVAS_BASE_URL || !CANVAS_COURSE_ID) {
  console.error('❌ Missing Canvas configuration in .env file');
  console.error('   Required: CANVAS_API_TOKEN, CANVAS_BASE_URL, CANVAS_COURSE_ID');
  process.exit(1);
}

const db = createClient({
  url: process.env.TURSO_DATABASE_URL || 'file:local-dev.db',
  authToken: process.env.TURSO_AUTH_TOKEN
});

/**
 * Fetch all enrollments from Canvas course
 */
async function fetchCanvasEnrollments() {
  const url = `${CANVAS_BASE_URL}/api/v1/courses/${CANVAS_COURSE_ID}/enrollments`;
  const enrollments = [];
  let page = 1;
  let hasMore = true;

  console.log('📚 Fetching enrollments from Canvas...\n');

  while (hasMore) {
    try {
      const response = await axios.get(url, {
        headers: {
          'Authorization': `Bearer ${CANVAS_API_TOKEN}`
        },
        params: {
          per_page: 100,
          page: page,
          include: ['user']
        }
      });

      enrollments.push(...response.data);
      
      // Check if there are more pages
      const linkHeader = response.headers.link;
      hasMore = linkHeader && linkHeader.includes('rel="next"');
      page++;

      console.log(`  Fetched page ${page - 1} (${response.data.length} enrollments)`);

    } catch (error) {
      console.error('❌ Error fetching Canvas enrollments:', error.message);
      if (error.response) {
        console.error('   Status:', error.response.status);
        console.error('   Details:', error.response.data);
      }
      throw error;
    }
  }

  return enrollments;
}

/**
 * Map Canvas role to our role system
 */
function mapCanvasRole(canvasRole) {
  const roleMap = {
    'StudentEnrollment': 'student',
    'TaEnrollment': 'ta',
    'TeacherEnrollment': 'professor',
    'DesignerEnrollment': 'professor',
    'ObserverEnrollment': 'student' // Observers treated as students
  };
  return roleMap[canvasRole] || 'student';
}

/**
 * Sync enrollments to database
 */
async function syncUsersToDatabase(enrollments) {
  console.log(`\n👥 Syncing ${enrollments.length} enrollments to database...\n`);

  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  for (const enrollment of enrollments) {
    const user = enrollment.user;
    const canvasUserId = user.id.toString();
    const username = user.login_id || `canvas_${canvasUserId}`;
    const name = user.name || user.short_name || `User ${canvasUserId}`;
    const role = mapCanvasRole(enrollment.type);
    const section = enrollment.course_section_id ? enrollment.course_section_id.toString() : null;

    try {
      // Check if user exists
      const existingUser = await db.execute({
        sql: 'SELECT id, username, role FROM users WHERE canvas_user_id = ?',
        args: [canvasUserId]
      });

      if (existingUser.rows.length > 0) {
        // Update existing user
        await db.execute({
          sql: `UPDATE users 
                SET username = ?, name = ?, role = ?, section = ?, updated_at = CURRENT_TIMESTAMP
                WHERE canvas_user_id = ?`,
          args: [username, name, role, section, canvasUserId]
        });
        console.log(`  ✓ Updated: ${username} (${role})`);
        updatedCount++;
      } else {
        // Create new user
        const userId = `canvas_${canvasUserId}`;
        await db.execute({
          sql: `INSERT INTO users (id, username, name, role, section, canvas_user_id)
                VALUES (?, ?, ?, ?, ?, ?)`,
          args: [userId, username, name, role, section, canvasUserId]
        });
        console.log(`  ✓ Added: ${username} (${role})`);
        addedCount++;
      }
    } catch (error) {
      console.error(`  ✗ Failed to sync ${username}:`, error.message);
      skippedCount++;
    }
  }

  console.log('\n📊 Sync Summary:');
  console.log(`   Added: ${addedCount}`);
  console.log(`   Updated: ${updatedCount}`);
  console.log(`   Skipped: ${skippedCount}`);
  console.log(`   Total: ${enrollments.length}\n`);
}

/**
 * Main function
 */
async function main() {
  console.log('🔄 Canvas User Sync');
  console.log('===================\n');
  console.log(`Course: ${CANVAS_BASE_URL}/courses/${CANVAS_COURSE_ID}\n`);

  try {
    const enrollments = await fetchCanvasEnrollments();
    
    if (enrollments.length === 0) {
      console.log('⚠️  No enrollments found in Canvas course');
      return;
    }

    await syncUsersToDatabase(enrollments);

    console.log('✨ Canvas user sync complete!\n');
    console.log('💡 Next steps:');
    console.log('   1. Run: node scripts/generate-passwords.js');
    console.log('   2. Distribute passwords from passwords.csv\n');

  } catch (error) {
    console.error('\n❌ Sync failed:', error.message);
    process.exit(1);
  } finally {
    db.close();
  }
}

if (require.main === module) {
  main();
}

module.exports = { fetchCanvasEnrollments, syncUsersToDatabase };
