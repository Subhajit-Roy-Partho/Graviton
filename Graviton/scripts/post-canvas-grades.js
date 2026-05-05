#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const axios = require('axios');
const YAML = require('yaml');
const { createClient } = require('@libsql/client');

require('dotenv').config({ path: path.join(__dirname, '..', '.env.local') });
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

function parseArgs(argv) {
  const args = {
    labId: null,
    submissionId: null,
    dryRun: false,
    limit: null,
    curveToMax: false,
    curveMaxScore: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--lab-id') {
      args.labId = argv[i + 1] || null;
      i++;
    } else if (token === '--submission-id') {
      args.submissionId = argv[i + 1] || null;
      i++;
    } else if (token === '--limit') {
      args.limit = Number(argv[i + 1] || 0) || null;
      i++;
    } else if (token === '--dry-run') {
      args.dryRun = true;
    } else if (token === '--curve-to-max') {
      args.curveToMax = true;
    } else if (token === '--curve-max-score') {
      args.curveMaxScore = Number(argv[i + 1] || 0) || null;
      i++;
    }
  }

  if (argv.includes('--lab-id') && !args.labId) {
    throw new Error('Missing value for --lab-id');
  }
  if (argv.includes('--submission-id') && !args.submissionId) {
    throw new Error('Missing value for --submission-id');
  }
  if (argv.includes('--curve-max-score') && !args.curveMaxScore) {
    throw new Error('Missing or invalid value for --curve-max-score');
  }

  return args;
}

function loadGradingConfig() {
  const assignmentMap = {};
  const maxScoreMap = {};

  if (process.env.CANVAS_ASSIGNMENT_MAP) {
    try {
      const parsed = JSON.parse(process.env.CANVAS_ASSIGNMENT_MAP);
      if (parsed && typeof parsed === 'object') {
        for (const [key, value] of Object.entries(parsed)) {
          const num = Number(value);
          if (Number.isFinite(num) && num > 0) assignmentMap[key] = num;
        }
      }
    } catch (err) {
      console.warn(`⚠️  Failed to parse CANVAS_ASSIGNMENT_MAP: ${err.message}`);
    }
  }

  if (process.env.CANVAS_LAB_MAX_SCORE_MAP) {
    try {
      const parsed = JSON.parse(process.env.CANVAS_LAB_MAX_SCORE_MAP);
      if (parsed && typeof parsed === 'object') {
        for (const [key, value] of Object.entries(parsed)) {
          const num = Number(value);
          if (Number.isFinite(num) && num > 0) maxScoreMap[key] = num;
        }
      }
    } catch (err) {
      console.warn(`⚠️  Failed to parse CANVAS_LAB_MAX_SCORE_MAP: ${err.message}`);
    }
  }

  const lab01Env = Number(process.env.CANVAS_ASSIGNMENT_ID_LAB_01 || 0);
  if (Number.isFinite(lab01Env) && lab01Env > 0) {
    assignmentMap['lab-01'] = lab01Env;
  }

  const rubricsBase = process.env.RUBRICS_PATH || path.join(__dirname, '..', 'rubrics');
  const rubricPath = path.join(rubricsBase, 'MeasurementsOfATable', 'main.yaml');
  if ((!assignmentMap['lab-01'] || !maxScoreMap['lab-01']) && fs.existsSync(rubricPath)) {
    try {
      const raw = fs.readFileSync(rubricPath, 'utf8');
      const parsed = YAML.parse(raw);
      const assignmentId = Number(parsed?.assignment_id || 0);
      if (Number.isFinite(assignmentId) && assignmentId > 0) {
        assignmentMap['lab-01'] = assignmentId;
      }
      const totalPoints = Number(parsed?.grading?.total_points || 0);
      if (Number.isFinite(totalPoints) && totalPoints > 0) {
        maxScoreMap['lab-01'] = totalPoints;
      }
    } catch (err) {
      console.warn(`⚠️  Failed to read lab-01 assignment_id from rubric YAML: ${err.message}`);
    }
  }

  return { assignmentMap, maxScoreMap };
}

function resolveAssignmentId(labId, assignmentMap) {
  const fromMap = Number(assignmentMap[labId] || 0);
  if (Number.isFinite(fromMap) && fromMap > 0) return fromMap;
  return null;
}

async function getTargets(db, args) {
  const where = [
    "s.status = 'graded'",
    'COALESCE(s.total_score, 0) > 0',
  ];
  const sqlArgs = [];

  if (args.labId) {
    where.push('s.lab_id = ?');
    sqlArgs.push(args.labId);
  }

  if (args.submissionId) {
    where.push('s.id = ?');
    sqlArgs.push(args.submissionId);
  }

  let sql = `
    SELECT
      s.id,
      s.lab_id,
      s.student_id,
      s.status,
      s.total_score,
      s.feedback,
      s.updated_at,
      u.canvas_user_id
    FROM submissions s
    LEFT JOIN users u ON u.id = s.student_id
    WHERE ${where.join(' AND ')}
    ORDER BY s.updated_at ASC, s.id ASC
  `;

  if (args.limit && Number.isFinite(args.limit) && args.limit > 0) {
    sql += ' LIMIT ?';
    sqlArgs.push(args.limit);
  }

  const result = await db.execute({ sql, args: sqlArgs });
  return result.rows;
}

async function getSectionRows(db, submissionId) {
  const result = await db.execute({
    sql: `
      SELECT section_id, score, total_score, comment_text
      FROM submission_sections
      WHERE submission_id = ?
      ORDER BY section_id ASC
    `,
    args: [submissionId],
  });
  return result.rows;
}

function buildComment(submission, sectionRows) {
  const lines = [];

  if (submission.feedback && String(submission.feedback).trim()) {
    lines.push(`Overall feedback: ${String(submission.feedback).trim()}`);
  }

  const sectionLines = sectionRows
    .filter((row) => row.comment_text && String(row.comment_text).trim())
    .map((row) => {
      const score = Number(row.score || 0);
      const total = Number(row.total_score || 0);
      return `${row.section_id}: ${score}/${total} - ${String(row.comment_text).trim()}`;
    });

  if (sectionLines.length > 0) {
    lines.push('Section comments:');
    lines.push(...sectionLines);
  }

  if (lines.length === 0) {
    lines.push('Auto-graded in Graviton.');
  }

  const full = lines.join('\n');
  // Keep Canvas comment payload size conservative.
  return full.length > 4000 ? `${full.slice(0, 3980)}...` : full;
}

function buildCurvedScores(targets, args, maxScoreMap) {
  const curvedBySubmissionId = new Map();
  const labs = new Map();

  for (const row of targets) {
    const labId = String(row.lab_id);
    const score = Number(row.total_score || 0);
    if (!labs.has(labId)) labs.set(labId, []);
    labs.get(labId).push({ submissionId: String(row.id), score });
  }

  for (const [labId, entries] of labs.entries()) {
    const highest = entries.reduce((max, e) => (e.score > max ? e.score : max), 0);
    const labMax = args.curveMaxScore || Number(maxScoreMap[labId] || 0) || highest;
    const diff = Math.max(0, labMax - highest);

    console.log(`Curve ${labId}: highest=${highest}, max=${labMax}, add=${diff}`);

    for (const entry of entries) {
      const curved = Math.min(labMax, Math.max(0, entry.score + diff));
      curvedBySubmissionId.set(entry.submissionId, Math.round(curved * 100) / 100);
    }
  }

  return curvedBySubmissionId;
}

async function postGradeToCanvas({
  canvasBaseUrl,
  canvasCourseId,
  canvasToken,
  assignmentId,
  canvasUserId,
  score,
  comment,
  dryRun,
}) {
  const endpoint = `${canvasBaseUrl}/api/v1/courses/${canvasCourseId}/assignments/${assignmentId}/submissions/${canvasUserId}`;
  const payload = new URLSearchParams();
  payload.set('submission[posted_grade]', String(score));
  payload.set('comment[text_comment]', comment);

  if (dryRun) {
    return { dryRun: true, endpoint, payload: Object.fromEntries(payload.entries()) };
  }

  const response = await axios.put(endpoint, payload.toString(), {
    headers: {
      Authorization: `Bearer ${canvasToken}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    timeout: 30000,
  });

  return { dryRun: false, status: response.status };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const canvasBaseUrl = (process.env.CANVAS_BASE_URL || '').replace(/\/+$/, '');
  const canvasToken = process.env.CANVAS_API_TOKEN || '';
  const canvasCourseId = process.env.CANVAS_COURSE_ID || '';

  if (!canvasBaseUrl || !canvasToken || !canvasCourseId) {
    throw new Error('Missing Canvas configuration. Required: CANVAS_BASE_URL, CANVAS_API_TOKEN, CANVAS_COURSE_ID');
  }

  const db = createClient({
    url: process.env.TURSO_DATABASE_URL || 'file:local-dev.db',
    authToken: process.env.TURSO_AUTH_TOKEN,
  });

  const { assignmentMap, maxScoreMap } = loadGradingConfig();

  let posted = 0;
  let skipped = 0;
  let failed = 0;

  try {
    const targets = await getTargets(db, args);
    if (!targets || targets.length === 0) {
      console.log('No graded submissions with total_score > 0 found.');
      return;
    }

    console.log(`Found ${targets.length} eligible submission(s).`);
    console.log(`Mode: ${args.dryRun ? 'DRY RUN' : 'LIVE POST'}`);

    const curvedScores = args.curveToMax ? buildCurvedScores(targets, args, maxScoreMap) : null;

    for (const row of targets) {
      const assignmentId = resolveAssignmentId(row.lab_id, assignmentMap);
      const baseScore = Number(row.total_score || 0);
      const score = curvedScores ? Number(curvedScores.get(String(row.id)) ?? baseScore) : baseScore;
      const canvasUserId = row.canvas_user_id ? String(row.canvas_user_id) : '';

      if (!assignmentId) {
        console.log(`- SKIP ${row.id}: no Canvas assignment mapping for ${row.lab_id}`);
        skipped++;
        continue;
      }
      if (!canvasUserId) {
        console.log(`- SKIP ${row.id}: user ${row.student_id} has no canvas_user_id`);
        skipped++;
        continue;
      }

      const sectionRows = await getSectionRows(db, row.id);
      const comment = buildComment(row, sectionRows);

      try {
        const result = await postGradeToCanvas({
          canvasBaseUrl,
          canvasCourseId,
          canvasToken,
          assignmentId,
          canvasUserId,
          score,
          comment,
          dryRun: args.dryRun,
        });

        if (result.dryRun) {
          console.log(`- DRY ${row.id}: assignment=${assignmentId} user=${canvasUserId} score=${score}${curvedScores ? ` (base=${baseScore})` : ''}`);
        } else {
          console.log(`- POSTED ${row.id}: assignment=${assignmentId} user=${canvasUserId} score=${score}${curvedScores ? ` (base=${baseScore})` : ''}`);
        }
        posted++;
      } catch (err) {
        const message = err?.response?.data ? JSON.stringify(err.response.data) : (err.message || String(err));
        console.error(`- FAIL ${row.id}: ${message}`);
        failed++;
      }
    }
  } finally {
    db.close();
  }

  console.log('\n=== Canvas Grade Post Summary ===');
  console.log(`Posted: ${posted}`);
  console.log(`Skipped: ${skipped}`);
  console.log(`Failed: ${failed}`);
}

main().catch((err) => {
  console.error('Posting grades failed:', err.message || err);
  process.exit(1);
});
