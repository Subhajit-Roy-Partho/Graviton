#!/usr/bin/env node

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { createClient } = require('@libsql/client');

const APP_ROOT = path.join(__dirname, '..');
const FIXTURE_PATH = path.join(APP_ROOT, 'demo', 'quick-grader-smoke-demo-submission.json');
const PORT = 3101;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function toBase64Url(value) {
  return Buffer.from(value, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function encodeMockCookie(user) {
  return `graviton_mock_auth=${toBase64Url(JSON.stringify(user))}`;
}

async function requestJson(url, { method = 'GET', cookie, body, redirect = 'follow' } = {}) {
  const response = await fetch(url, {
    method,
    redirect,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  return { response, payload };
}

async function seedDatabase(dbUrl) {
  const db = createClient({ url: dbUrl });
  const execs = [
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT,
      role TEXT CHECK (role IN ('student', 'ta', 'professor')),
      section TEXT,
      group_id INTEGER,
      assigned_sections TEXT CHECK (json_valid(assigned_sections)),
      canvas_user_id TEXT UNIQUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS labs (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      structure TEXT CHECK (json_valid(structure)),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS submissions (
      id TEXT PRIMARY KEY,
      lab_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      section TEXT,
      answers TEXT CHECK (json_valid(answers)),
      status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'graded')),
      total_score REAL,
      feedback TEXT,
      attempt_count INTEGER DEFAULT 0,
      canvas_file_id TEXT,
      canvas_folder_id TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (lab_id) REFERENCES labs(id),
      FOREIGN KEY (student_id) REFERENCES users(id),
      UNIQUE (lab_id, student_id)
    )`,
    `CREATE TABLE IF NOT EXISTS submission_sections (
      id TEXT PRIMARY KEY,
      submission_id TEXT NOT NULL,
      section_id TEXT NOT NULL,
      score REAL,
      total_score REAL,
      comment_text TEXT,
      FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS grading_runs (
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
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS student_analytics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id TEXT NOT NULL,
      lab_id TEXT NOT NULL,
      attempt_number INTEGER DEFAULT 1,
      time_spent_seconds INTEGER DEFAULT 0,
      final_score REAL,
      submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (student_id) REFERENCES users(id),
      FOREIGN KEY (lab_id) REFERENCES labs(id)
    )`,
  ];

  for (const sql of execs) {
    await db.execute(sql);
  }

  const users = [
    ['s1', 'student1', 'Alice Student', 'student', 'A', 1, null],
    ['s2', 'student2', 'Bob Peer', 'student', 'A', 1, null],
    ['s3', 'student3', 'Charlie Other', 'student', 'B', 2, null],
    ['t1', 'ta1', 'Tom TA', 'ta', null, null, JSON.stringify(['A'])],
    ['p1', 'prof', 'Dr. Professor', 'professor', null, null, null],
  ];

  for (const user of users) {
    await db.execute({
      sql: `
        INSERT OR REPLACE INTO users (id, username, name, role, section, group_id, assigned_sections)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      args: user,
    });
  }

  db.close();
}

async function waitForServer(studentCookie) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < 90000) {
    try {
      const { response, payload } = await requestJson(`${BASE_URL}/api/labs`, { cookie: studentCookie });
      if (response.ok && Array.isArray(payload?.labs)) {
        return payload;
      }
    } catch {}

    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  throw new Error('Timed out waiting for Next dev server to boot.');
}

async function main() {
  const dbPath = path.join(os.tmpdir(), `graviton-canvas-free-smoke-${Date.now()}.db`);
  const dbUrl = `file:${dbPath}`;
  const fixture = JSON.parse(await fsp.readFile(FIXTURE_PATH, 'utf8'));
  let didPass = false;

  const studentCookie = encodeMockCookie({
    id: 's1',
    username: 'student1',
    name: 'Alice Student',
    role: 'student',
    section: 'A',
  });
  const studentBCookie = encodeMockCookie({
    id: 's3',
    username: 'student3',
    name: 'Charlie Other',
    role: 'student',
    section: 'B',
  });
  const taCookie = encodeMockCookie({
    id: 't1',
    username: 'ta1',
    name: 'Tom TA',
    role: 'ta',
    assignedSections: ['A'],
  });
  const professorCookie = encodeMockCookie({
    id: 'p1',
    username: 'prof',
    name: 'Dr. Professor',
    role: 'professor',
  });

  await seedDatabase(dbUrl);

  const serverLogs = [];
  const server = spawn(
    'npm',
    ['run', 'dev', '--', '--hostname', '127.0.0.1', '--port', String(PORT)],
    {
      cwd: APP_ROOT,
      env: {
        ...process.env,
        NEXT_PUBLIC_USE_MOCK_AUTH: 'true',
        TURSO_DATABASE_URL: dbUrl,
        NEXTAUTH_SECRET: 'smoke-test-secret-12345678901234567890',
        NEXTAUTH_URL: BASE_URL,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );

  server.stdout.on('data', (chunk) => {
    serverLogs.push(chunk.toString());
  });
  server.stderr.on('data', (chunk) => {
    serverLogs.push(chunk.toString());
  });

  try {
    console.log('1. Waiting for dev server...');
    const labsPayload = await waitForServer(studentCookie);
    assert(labsPayload.labs.some((lab) => lab.id === 'lab-11'), 'lab-11 was not published by bootstrap.');

    console.log('2. Submitting lab-11 as student1 with Canvas disabled...');
    const firstSubmission = await requestJson(`${BASE_URL}/api/grade/submission/lab-11/s1`, {
      method: 'POST',
      cookie: studentCookie,
      body: {
        ...fixture,
        status: 'submitted',
      },
    });
    assert(firstSubmission.response.ok, `student1 submission failed: ${JSON.stringify(firstSubmission.payload)}`);
    assert(firstSubmission.payload.canvasFileId === null, 'Canvas file ID should stay null when Canvas is disabled.');
    assert(firstSubmission.payload.attemptCount === 1, 'student1 attempt count should be 1 after first final submission.');

    console.log('3. Submitting lab-11 as student3 in section B...');
    const secondSubmission = await requestJson(`${BASE_URL}/api/grade/submission/lab-11/s3`, {
      method: 'POST',
      cookie: studentBCookie,
      body: {
        ...fixture,
        studentId: 's3',
        section: 'B',
        status: 'submitted',
        answers: {
          ...fixture.answers,
          obs_summary: 'This second submission exists to verify that the TA queue stays section-scoped.',
        },
      },
    });
    assert(secondSubmission.response.ok, `student3 submission failed: ${JSON.stringify(secondSubmission.payload)}`);

    console.log('4. Verifying student access restrictions...');
    const studentQueue = await requestJson(`${BASE_URL}/api/grade/submissions`, { cookie: studentCookie });
    assert(studentQueue.response.status === 403, 'Students should not be able to open the reviewer queue API.');

    const studentGradePage = await requestJson(`${BASE_URL}/grade/lab-11/s1`, {
      cookie: studentCookie,
      redirect: 'manual',
    });
    assert(studentGradePage.response.status >= 300 && studentGradePage.response.status < 400, 'Students should be redirected away from /grade routes.');

    console.log('5. Verifying TA section scoping and professor visibility...');
    const taQueue = await requestJson(`${BASE_URL}/api/grade/submissions`, { cookie: taCookie });
    assert(taQueue.response.ok, `TA queue request failed: ${JSON.stringify(taQueue.payload)}`);
    assert(taQueue.payload.submissions.length === 1, 'TA queue should only contain section A submissions.');
    assert(taQueue.payload.submissions[0].studentId === 's1', 'TA queue should only expose student1.');

    const taForeignDetail = await requestJson(`${BASE_URL}/api/grade/submission/lab-11/s3`, { cookie: taCookie });
    assert(taForeignDetail.response.status === 403, 'TA should not be able to open a section B submission.');

    const professorQueue = await requestJson(`${BASE_URL}/api/grade/submissions`, { cookie: professorCookie });
    assert(professorQueue.response.ok, `Professor queue request failed: ${JSON.stringify(professorQueue.payload)}`);
    assert(professorQueue.payload.submissions.length >= 2, 'Professor queue should include both student submissions.');

    console.log('6. Loading submission detail and answer key as TA...');
    const taDetail = await requestJson(`${BASE_URL}/api/grade/submission/lab-11/s1`, { cookie: taCookie });
    assert(taDetail.response.ok, `TA submission detail failed: ${JSON.stringify(taDetail.payload)}`);
    assert(taDetail.payload.answerKey?.labId === 'lab-11', 'TA detail should include the instructor answer key.');
    assert(Array.isArray(taDetail.payload.submission.sectionGrades) && taDetail.payload.submission.sectionGrades.length === 0, 'Fresh submission should not have saved section grades yet.');

    console.log('7. Saving a manual quick grade as TA...');
    const patchResult = await requestJson(`${BASE_URL}/api/grade/submission/lab-11/s1`, {
      method: 'PATCH',
      cookie: taCookie,
      body: {
        sectionGrades: [
          { sectionId: 'sec-summary', score: 1.5, comment: 'Trend is identified, but the explanation of the changing quantity is thin.' },
          { sectionId: 'sec-table', score: 2, comment: 'Table is mostly complete, but one difference entry is inconsistent.' },
          { sectionId: 'sec-diagram', score: 1, comment: 'Explanation is helpful, but the actual sketch is missing.' },
        ],
        overallFeedback: 'Good start. Tighten the interpretation and include the actual sketch next time.',
      },
    });
    assert(patchResult.response.ok, `PATCH grading failed: ${JSON.stringify(patchResult.payload)}`);
    assert(patchResult.payload.submission.totalScore === 4.5, 'Manual grade total should be 4.5.');

    console.log('8. Verifying student sees website grade without answer key...');
    const studentDetail = await requestJson(`${BASE_URL}/api/grade/submission/lab-11/s1`, { cookie: studentCookie });
    assert(studentDetail.response.ok, `Student detail fetch failed: ${JSON.stringify(studentDetail.payload)}`);
    assert(studentDetail.payload.answerKey === undefined, 'Student payload must not include the answer key.');
    assert(studentDetail.payload.submission.totalScore === 4.5, 'Student should see the saved manual total score.');
    assert(studentDetail.payload.submission.sectionGrades.length === 3, 'Student should receive saved section feedback.');

    console.log('9. Verifying database state...');
    const db = createClient({ url: dbUrl });
    const submissionRow = await db.execute({
      sql: `
        SELECT status, total_score as totalScore, feedback, canvas_file_id as canvasFileId, canvas_folder_id as canvasFolderId
        FROM submissions
        WHERE lab_id = 'lab-11' AND student_id = 's1'
      `,
    });
    const sectionRows = await db.execute({
      sql: `SELECT COUNT(*) as count FROM submission_sections WHERE submission_id = (SELECT id FROM submissions WHERE lab_id = 'lab-11' AND student_id = 's1')`,
    });
    const gradingRun = await db.execute({
      sql: `
        SELECT llm_model as llmModel, llm_base_url as llmBaseUrl
        FROM grading_runs
        WHERE lab_id = 'lab-11' AND student_id = 's1'
        ORDER BY created_at DESC
        LIMIT 1
      `,
    });
    db.close();

    assert(submissionRow.rows[0].status === 'graded', 'Submission should be marked graded after PATCH.');
    assert(Number(submissionRow.rows[0].totalScore) === 4.5, 'Submission total_score should be 4.5 in DB.');
    assert(submissionRow.rows[0].canvasFileId === null && submissionRow.rows[0].canvasFolderId === null, 'Canvas IDs should remain null in DB.');
    assert(Number(sectionRows.rows[0].count) === 3, 'Submission should have exactly three saved section grades.');
    assert(gradingRun.rows[0].llmModel === 'manual-web', 'Grading run should be marked as manual-web.');
    assert(gradingRun.rows[0].llmBaseUrl === 'graviton://quick-grader', 'Grading run should identify the quick grader source.');

    console.log('\n✅ Canvas-free grading smoke test passed.');
    console.log(`DB used: ${dbPath}`);
    didPass = true;
  } finally {
    server.kill('SIGTERM');
    await new Promise((resolve) => setTimeout(resolve, 1500));

    if (!didPass || (server.exitCode && server.exitCode !== 0)) {
      console.error('\nDev server logs:\n');
      console.error(serverLogs.join(''));
    }
  }
}

main().catch((error) => {
  console.error(`\n❌ Smoke test failed: ${error.message}`);
  process.exit(1);
});
