#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { createClient } = require('@libsql/client');
const YAML = require('yaml');
require('dotenv').config({ path: path.join(__dirname, '..', '.env.local') });
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

function generateUUID() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeBaseUrl(baseUrl) {
  if (!baseUrl) return 'http://localhost:4141/v1';
  const trimmed = baseUrl.replace(/\/+$/, '');
  return trimmed.endsWith('/v1') ? trimmed : `${trimmed}/v1`;
}

function parseArgs(argv) {
  const args = {
    mode: 'first',
    submissionId: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--first') {
      args.mode = 'first';
    } else if (token === '--all-lab1') {
      args.mode = 'all';
    } else if (token === '--submission-id') {
      args.mode = 'single';
      args.submissionId = argv[i + 1] || null;
      i++;
    }
  }

  if (args.mode === 'single' && !args.submissionId) {
    throw new Error('Missing value for --submission-id');
  }

  return args;
}

function loadRubric() {
  const rubricsBase = process.env.RUBRICS_PATH || path.join(__dirname, '..', 'rubrics');
  const rubricPath = path.join(rubricsBase, 'MeasurementOfTable', 'main.yaml');
  const raw = fs.readFileSync(rubricPath, 'utf8');
  const parsed = YAML.parse(raw);

  if (!parsed?.grading?.rubric) {
    throw new Error('Invalid rubric YAML: grading.rubric is missing');
  }

  const entries = Object.entries(parsed.grading.rubric).map(([sectionId, section]) => ({
    sectionId,
    title: section.title || sectionId,
    points: Number(section.points || 0),
    keys: Array.isArray(section.keys) ? section.keys : [],
    description: section.description || '',
  }));

  const totalPoints = Number(parsed.grading.total_points || entries.reduce((sum, e) => sum + e.points, 0));

  return {
    rubricPath,
    totalPoints,
    entries,
  };
}

async function ensureTables(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS grading_runs (
      id TEXT PRIMARY KEY,
      submission_id TEXT NOT NULL,
      lab_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      rubric_version TEXT,
      llm_model TEXT,
      llm_base_url TEXT,
      status TEXT CHECK (status IN ('success', 'partial', 'failed')),
      total_score REAL,
      max_score REAL,
      error_text TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.execute('CREATE INDEX IF NOT EXISTS idx_grading_runs_submission ON grading_runs(submission_id)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_grading_runs_lab ON grading_runs(lab_id)');
}

function buildSectionPrompt(section, sectionAnswers) {
  const studentResponseLines = section.keys.map((key) => {
    const raw = sectionAnswers[key];
    const value = raw === undefined || raw === null || String(raw).trim() === '' ? '[MISSING]' : String(raw);
    return `- ${key}: ${value}`;
  });

  return `You are grading student answers for a physics post-lab section.\n\nSection: ${section.title}\nTotal Points: ${section.points}\n\nGrading Rubric:\n${section.description}\n\nStudent Response (keyed fields):\n${studentResponseLines.join('\n')}\n\nOutput Format:\nReturn a JSON object with this exact structure:\n{\n  \"score\": <number from 0 to ${section.points}>,\n  \"comment\": \"<explanation of deductions if score < ${section.points}, or empty string '' if score = ${section.points}>\"\n}\n\nIMPORTANT:\n- Score must be numeric and within 0..${section.points}\n- Only provide a non-empty comment if points are deducted\n- Return ONLY the JSON object, no markdown, no extra text.`;
}

function tryParseJsonObject(text) {
  if (!text || typeof text !== 'string') return null;
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function normalizeGrade(section, parsed) {
  let score = Number(parsed?.score);
  if (!Number.isFinite(score)) {
    score = 0;
  }
  if (score < 0) score = 0;
  if (score > section.points) score = section.points;
  score = Math.round(score * 100) / 100;

  let comment = typeof parsed?.comment === 'string' ? parsed.comment.trim() : '';
  if (score >= section.points) {
    comment = '';
  } else if (!comment) {
    comment = `Points deducted for ${section.title}: rubric requirements not fully met.`;
  }

  return { score, comment };
}

async function callGrader({ baseUrl, apiKey, model, temperature, timeoutMs, prompt }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  const headers = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature,
        messages: [
          { role: 'user', content: prompt },
        ],
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`LLM request failed (${response.status}): ${body.slice(0, 400)}`);
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('LLM response did not include message content');
    }
    return content;
  } finally {
    clearTimeout(timeout);
  }
}

async function gradeOneSubmission(db, submissionRow, rubric, llmConfig) {
  const answersRaw = submissionRow.answers;
  const answers = typeof answersRaw === 'string' ? JSON.parse(answersRaw || '{}') : (answersRaw || {});

  const sectionResults = [];
  const errorLog = [];

  for (const section of rubric.entries) {
    const sectionAnswers = {};
    for (const key of section.keys) {
      sectionAnswers[key] = answers[key];
    }

    const prompt = buildSectionPrompt(section, sectionAnswers);

    try {
      const content = await callGrader({ ...llmConfig, prompt });
      let parsed = tryParseJsonObject(content);

      if (!parsed) {
        const repairPrompt = `Convert the following to valid JSON only with keys score and comment. Input:\n${content}`;
        const repaired = await callGrader({ ...llmConfig, prompt: repairPrompt });
        parsed = tryParseJsonObject(repaired);
      }

      const normalized = normalizeGrade(section, parsed);
      sectionResults.push({
        sectionId: section.sectionId,
        title: section.title,
        maxPoints: section.points,
        score: normalized.score,
        comment: normalized.comment,
      });
    } catch (err) {
      errorLog.push(`[${section.sectionId}] ${(err && err.message) || String(err)}`);
      sectionResults.push({
        sectionId: section.sectionId,
        title: section.title,
        maxPoints: section.points,
        score: 0,
        comment: `Auto-grading failed for this section: ${(err && err.message) || String(err)}`,
      });
    }
  }

  const totalScore = Math.round(sectionResults.reduce((sum, s) => sum + s.score, 0) * 100) / 100;
  const maxScore = rubric.totalPoints;

  const feedbackLines = sectionResults
    .filter((s) => s.comment && s.comment.trim() !== '')
    .map((s) => `${s.title}: ${s.comment}`);

  const overallFeedback = feedbackLines.join('\n');
  const runId = generateUUID();

  await db.execute({
    sql: 'DELETE FROM submission_sections WHERE submission_id = ?',
    args: [submissionRow.id],
  });

  for (const s of sectionResults) {
    await db.execute({
      sql: `
        INSERT INTO submission_sections (id, submission_id, section_id, score, total_score, comment_text)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      args: [generateUUID(), submissionRow.id, s.sectionId, s.score, s.maxPoints, s.comment],
    });
  }

  await db.execute({
    sql: `
      UPDATE submissions
      SET total_score = ?,
          feedback = ?,
          status = 'graded',
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    args: [totalScore, overallFeedback, submissionRow.id],
  });

  const runStatus = errorLog.length === 0 ? 'success' : (errorLog.length < sectionResults.length ? 'partial' : 'failed');

  await db.execute({
    sql: `
      INSERT INTO grading_runs (
        id, submission_id, lab_id, student_id, rubric_version, llm_model, llm_base_url,
        status, total_score, max_score, error_text
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      runId,
      submissionRow.id,
      submissionRow.lab_id,
      submissionRow.student_id,
      'Submission/MeasurementOfTable/main.yaml',
      llmConfig.model,
      llmConfig.baseUrl,
      runStatus,
      totalScore,
      maxScore,
      errorLog.join('\n') || null,
    ],
  });

  return {
    runId,
    submissionId: submissionRow.id,
    labId: submissionRow.lab_id,
    studentId: submissionRow.student_id,
    totalScore,
    maxScore,
    runStatus,
    sectionResults,
    errors: errorLog,
  };
}

async function getTargetSubmissions(db, args) {
  if (args.mode === 'single') {
    const result = await db.execute({
      sql: 'SELECT id, lab_id, student_id, answers FROM submissions WHERE id = ?',
      args: [args.submissionId],
    });
    return result.rows;
  }

  if (args.mode === 'all') {
    const result = await db.execute({
      sql: `
        SELECT id, lab_id, student_id, answers
        FROM submissions
        WHERE lab_id = 'lab-01'
        ORDER BY created_at ASC, id ASC
      `,
    });
    return result.rows;
  }

  const result = await db.execute(`
    SELECT id, lab_id, student_id, answers
    FROM submissions
    WHERE lab_id = 'lab-01'
    ORDER BY created_at ASC, id ASC
    LIMIT 1
  `);
  return result.rows;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const dbUrl = process.env.TURSO_DATABASE_URL;
  const dbToken = process.env.TURSO_AUTH_TOKEN;

  if (!dbUrl) {
    throw new Error('TURSO_DATABASE_URL is required');
  }

  const llmConfig = {
    baseUrl: normalizeBaseUrl(process.env.LLM_BASE_URL || 'http://localhost:4141/v1'),
    apiKey: process.env.LLM_API_KEY || '',
    model: process.env.LLM_MODEL || 'gpt-5-mini',
    timeoutMs: Number(process.env.LLM_TIMEOUT_MS || 45000),
    temperature: Number(process.env.LLM_TEMPERATURE || 0),
  };

  const rubric = loadRubric();
  const db = createClient({ url: dbUrl, authToken: dbToken });

  try {
    await ensureTables(db);

    const targets = await getTargetSubmissions(db, args);
    if (!targets || targets.length === 0) {
      throw new Error('No matching submissions found to grade');
    }

    console.log(`Found ${targets.length} submission(s) to grade.`);
    console.log(`Using LLM: ${llmConfig.model} @ ${llmConfig.baseUrl}`);

    const reports = [];
    for (const row of targets) {
      console.log(`\nGrading submission: ${row.id} (student=${row.student_id})`);
      const report = await gradeOneSubmission(db, row, rubric, llmConfig);
      reports.push(report);
      console.log(`  Total: ${report.totalScore}/${report.maxScore} status=${report.runStatus} runId=${report.runId}`);
    }

    console.log('\n=== Grading Summary ===');
    for (const r of reports) {
      console.log(`Submission ${r.submissionId}: ${r.totalScore}/${r.maxScore}`);
      for (const section of r.sectionResults) {
        const suffix = section.comment ? ` | ${section.comment}` : '';
        console.log(`  - ${section.sectionId}: ${section.score}/${section.maxPoints}${suffix}`);
      }
    }
  } finally {
    db.close();
  }
}

main().catch((err) => {
  console.error('Grading failed:', err.message || err);
  process.exit(1);
});
