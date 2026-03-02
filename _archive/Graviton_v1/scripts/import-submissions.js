/**
 * Import lab submissions from JSON files to Turso database
 * Maps students by NAME since Canvas IDs don't match between datasets
 */

const { createClient } = require('@libsql/client');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

async function importSubmissions() {
  console.log('📥 Importing Lab Submissions to Database');
  console.log('==========================================\n');

  const db = createClient({
    url: process.env.TURSO_DATABASE_URL,
    authToken: process.env.TURSO_AUTH_TOKEN
  });

  const rubricsBase = process.env.RUBRICS_PATH || path.join(__dirname, '..', 'rubrics');
  const jsonDir = path.join(rubricsBase, 'MeasurementOfTable', 'json_output');
  
  try {
    // Get all JSON files
    const files = fs.readdirSync(jsonDir).filter(f => f.endsWith('.json'));
    console.log(`Found ${files.length} submission files\n`);

    let imported = 0;
    let skipped = 0;
    let errors = 0;

    for (const file of files) {
      const filePath = path.join(jsonDir, file);
      const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      
      const studentName = data.student?.name || 'Unknown';
      const studentCanvasId = data._metadata?.canvasUserId || file.replace('.json', '');
      const labId = data.labId || 'lab-01';
      const status = data.status || 'submitted'; // Change draft to submitted
      const answers = JSON.stringify(data.answers || {});
      
      console.log(`Processing: ${file}`);
      console.log(`  Student: ${studentName} (Canvas file ID: ${studentCanvasId})`);
      
      try {
        // Try to find user by exact name match first
        let userResult = await db.execute({
          sql: 'SELECT id, username, name, canvas_user_id FROM users WHERE name = ?',
          args: [studentName]
        });

        // If not found, try by canvas_user_id
        if (userResult.rows.length === 0) {
          userResult = await db.execute({
            sql: 'SELECT id, username, name, canvas_user_id FROM users WHERE canvas_user_id = ?',
            args: [studentCanvasId]
          });
        }

        if (userResult.rows.length === 0) {
          console.log(`  ⚠️  User not found: ${studentName}`);
          skipped++;
          continue;
        }

        const user = userResult.rows[0];
        const studentId = user.id;
        
        console.log(`  → Matched to: ${user.username} (${user.name})`);

        // Check if submission already exists
        const existingResult = await db.execute({
          sql: 'SELECT id FROM submissions WHERE lab_id = ? AND student_id = ?',
          args: [labId, studentId]
        });

        if (existingResult.rows.length > 0) {
          // Update existing submission
          await db.execute({
            sql: `UPDATE submissions 
                  SET answers = ?, status = ?, updated_at = CURRENT_TIMESTAMP 
                  WHERE lab_id = ? AND student_id = ?`,
            args: [answers, status, labId, studentId]
          });
          console.log(`  ✅ Updated submission\n`);
        } else {
          // Create new submission
          await db.execute({
            sql: `INSERT INTO submissions (id, lab_id, student_id, answers, status, created_at, updated_at)
                  VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
            args: [`sub_${labId}_${studentId}`, labId, studentId, answers, status]
          });
          console.log(`  ✅ Created submission\n`);
        }
        
        imported++;
      } catch (err) {
        console.error(`  ❌ Error processing ${file}:`, err.message);
        errors++;
      }
    }

    console.log('\n=====================================');
    console.log(`✅ Imported: ${imported}`);
    console.log(`⚠️  Skipped: ${skipped}`);
    console.log(`❌ Errors: ${errors}`);
    console.log('=====================================\n');

    // Verify submissions
    const allSubs = await db.execute('SELECT COUNT(*) as count FROM submissions');
    console.log(`📝 Total submissions in database: ${allSubs.rows[0].count}\n`);

  } catch (error) {
    console.error('❌ Fatal error:', error);
    process.exit(1);
  } finally {
    db.close();
  }
}

if (require.main === module) {
  importSubmissions();
}

module.exports = { importSubmissions };
