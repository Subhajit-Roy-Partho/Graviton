#!/usr/bin/env node
/**
 * Watches the database for newly submitted (ungraded) submissions and grades
 * them automatically using the LLM grading pipeline.
 *
 * Usage:
 *   node scripts/watch-and-grade.js [options]
 *
 * Options:
 *   --lab <id>       Only watch submissions for this lab (omit to watch all labs)
 *   --interval <n>   Poll every n seconds in watch mode (default: 30, min: 5)
 *   --once           Run one grading cycle and exit (good for cron jobs)
 *   --dry-run        Call LLM but do not write results to the database
 *
 * Examples:
 *   # Grade everything that arrived while you were offline, then exit
 *   node scripts/watch-and-grade.js --once
 *
 *   # Continuously watch lab-01 every 60 seconds
 *   node scripts/watch-and-grade.js --lab lab-01 --interval 60
 *
 *   # Dry-run: see what would be graded without touching the DB
 *   node scripts/watch-and-grade.js --once --dry-run
 */

const path = require('path');
const { createClient } = require('@libsql/client');
require('dotenv').config({ path: path.join(__dirname, '..', '.env.local') });
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const {
  RUBRIC_DIR_BY_LAB,
  loadRubric,
  ensureTables,
  gradeOneSubmission,
  buildLlmConfig,
} = require('./grade-lab');

function parseArgs(argv) {
  const args = { labId: null, intervalSec: 30, once: false, dryRun: false };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--lab') {
      args.labId = argv[++i] || null;
    } else if (token === '--interval') {
      args.intervalSec = Math.max(5, Number(argv[++i]) || 30);
    } else if (token === '--once') {
      args.once = true;
    } else if (token === '--dry-run') {
      args.dryRun = true;
    }
  }

  if (args.labId && !RUBRIC_DIR_BY_LAB[args.labId]) {
    throw new Error(
      `Unknown lab "${args.labId}".\nSupported: ${Object.keys(RUBRIC_DIR_BY_LAB).join(', ')}`
    );
  }

  return args;
}

async function findUngradedSubmissions(db, labId) {
  let sql = `
    SELECT s.id, s.lab_id, s.student_id, s.answers,
           u.name AS student_name, u.section AS student_section
    FROM submissions s
    LEFT JOIN users u ON s.student_id = u.id
    WHERE s.status = 'submitted'
  `;
  const args = [];
  if (labId) {
    sql += ' AND s.lab_id = ?';
    args.push(labId);
  }
  sql += ' ORDER BY s.created_at ASC';

  return (await db.execute({ sql, args })).rows;
}

async function runCycle(db, llmConfig, labId, dryRun) {
  const rows = await findUngradedSubmissions(db, labId);

  if (rows.length === 0) {
    console.log(`[${new Date().toISOString()}] No ungraded submissions.`);
    return 0;
  }

  console.log(`[${new Date().toISOString()}] Found ${rows.length} ungraded submission(s).`);

  // Group by lab_id so we load each rubric once per cycle
  const byLab = {};
  for (const row of rows) {
    (byLab[row.lab_id] ||= []).push(row);
  }

  let totalGraded = 0;

  for (const [lid, submissions] of Object.entries(byLab)) {
    const rubricDir = RUBRIC_DIR_BY_LAB[lid];
    if (!rubricDir) {
      console.warn(`  ⚠  No rubric mapping for ${lid} — skipping ${submissions.length} submission(s)`);
      continue;
    }

    let rubric;
    try {
      rubric = loadRubric(rubricDir);
    } catch (err) {
      console.warn(`  ⚠  Failed to load rubric for ${lid}: ${err.message}`);
      continue;
    }

    for (const row of submissions) {
      const label = row.student_name
        ? `${row.student_name} (${row.student_id})`
        : row.student_id;
      try {
        const report = await gradeOneSubmission(db, row, rubric, llmConfig, dryRun);
        console.log(
          `  ✓ ${lid} / ${row.id} — ${label}: ${report.totalScore}/${report.maxScore} [${report.runStatus}]`
        );
        totalGraded++;
      } catch (err) {
        console.error(`  ✗ Failed to grade ${row.id} (${label}): ${err.message}`);
      }
    }
  }

  return totalGraded;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const dbUrl = process.env.TURSO_DATABASE_URL;
  if (!dbUrl) throw new Error('TURSO_DATABASE_URL is required');

  const llmConfig = buildLlmConfig();
  const db = createClient({ url: dbUrl, authToken: process.env.TURSO_AUTH_TOKEN });

  try {
    await ensureTables(db);

    const labLabel = args.labId || 'all labs';

    if (args.dryRun) {
      console.log('*** DRY RUN — nothing will be written to the database ***\n');
    }

    if (args.once) {
      console.log(`Grading ungraded submissions for ${labLabel} (single pass)...`);
      const n = await runCycle(db, llmConfig, args.labId, args.dryRun);
      console.log(`\nDone. Graded ${n} submission(s).`);
      return;
    }

    console.log(`Watching for new submissions in ${labLabel} every ${args.intervalSec}s.`);
    console.log(`LLM: ${llmConfig.model} @ ${llmConfig.baseUrl}`);
    console.log('Press Ctrl+C to stop.\n');

    // Run immediately on start, then on each interval tick
    await runCycle(db, llmConfig, args.labId, args.dryRun);

    const timer = setInterval(async () => {
      try {
        await runCycle(db, llmConfig, args.labId, args.dryRun);
      } catch (err) {
        console.error(`Cycle error: ${err.message}`);
      }
    }, args.intervalSec * 1000);

    const shutdown = () => {
      clearInterval(timer);
      db.close();
      console.log('\nStopped.');
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (err) {
    db.close();
    throw err;
  }
}

main().catch((err) => {
  console.error('watch-and-grade failed:', err.message || err);
  process.exit(1);
});
