import fs from 'fs/promises';
import path from 'path';
import { db, generateUUID } from '@/lib/db';
import { getPublishedLab } from '@/lib/admin/service';
import { RubricDefinition } from '@/lib/admin/types';
import { AppUser, canAccessStudentSection, isInstructorRole } from '@/lib/serverAuth';
import { AnswerKey, Lab, SubmissionSectionGrade } from '@/lib/types';

type DbRow = Record<string, unknown>;

interface SubmissionLookupRow extends DbRow {
  id: string;
  labId: string;
  studentId: string;
  studentName: string;
  studentSection: string | null;
  answers: string | null;
  status: 'draft' | 'submitted' | 'graded';
  attemptCount: number;
  totalScore: number | null;
  feedback: string | null;
  canvasFileId: string | null;
  canvasFolderId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewerSubmissionQueueItem {
  id: string;
  labId: string;
  labTitle: string;
  studentId: string;
  studentName: string;
  studentSection: string | null;
  status: 'draft' | 'submitted' | 'graded';
  totalScore: number | null;
  feedback: string | null;
  attemptCount: number;
  updatedAt: string;
}

export interface ManualSectionGradeInput {
  sectionId: string;
  score: number;
  comment?: string;
}

export interface SubmissionDetail {
  id: string;
  labId: string;
  studentId: string;
  studentName: string;
  section: string | null;
  answers: Record<string, unknown>;
  status: 'draft' | 'submitted' | 'graded';
  attemptCount: number;
  totalScore: number | null;
  maxScore: number | null;
  feedback: string | null;
  canvasFileId: string | null;
  canvasFolderId: string | null;
  createdAt: string;
  updatedAt: string;
  sectionGrades: SubmissionSectionGrade[];
}

export interface SubmissionDetailPayload {
  submission: SubmissionDetail;
  worksheet: Lab | null;
  rubric: RubricDefinition | null;
  answerKey: AnswerKey | null;
}

export class ReviewServiceError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function parseAnswers(value: string | null): Record<string, unknown> {
  if (!value) {
    return {};
  }

  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function toNumber(value: unknown, fallback: number | null = null): number | null {
  if (value == null || value === '') {
    return fallback;
  }

  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function getAnswerKeysRoot() {
  return path.join(process.cwd(), 'answer-keys');
}

async function loadAnswerKey(labId: string): Promise<AnswerKey | null> {
  const answerKeyPath = path.join(getAnswerKeysRoot(), `${labId}.json`);

  try {
    const raw = await fs.readFile(answerKeyPath, 'utf8');
    const parsed = JSON.parse(raw) as AnswerKey;
    if (!parsed || parsed.labId !== labId || !Array.isArray(parsed.sections)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function getSubmissionLookupRow(labId: string, studentId: string): Promise<SubmissionLookupRow | null> {
  const result = await db.execute({
    sql: `
      SELECT
        s.id,
        s.lab_id as labId,
        s.student_id as studentId,
        u.name as studentName,
        u.section as studentSection,
        s.section,
        s.answers,
        s.status,
        s.attempt_count as attemptCount,
        s.total_score as totalScore,
        s.feedback,
        s.canvas_file_id as canvasFileId,
        s.canvas_folder_id as canvasFolderId,
        s.created_at as createdAt,
        s.updated_at as updatedAt
      FROM submissions s
      JOIN users u ON s.student_id = u.id
      WHERE s.lab_id = ? AND s.student_id = ?
      LIMIT 1
    `,
    args: [labId, studentId],
  });

  return (result.rows[0] as unknown as SubmissionLookupRow | undefined) || null;
}

async function getSectionGrades(submissionId: string): Promise<SubmissionSectionGrade[]> {
  const result = await db.execute({
    sql: `
      SELECT
        section_id as sectionId,
        score,
        total_score as totalScore,
        comment_text as comment
      FROM submission_sections
      WHERE submission_id = ?
      ORDER BY rowid ASC
    `,
    args: [submissionId],
  });

  return (result.rows as DbRow[]).map((row) => ({
    sectionId: String(row.sectionId),
    score: Number(row.score || 0),
    totalScore: Number(row.totalScore || 0),
    comment: row.comment ? String(row.comment) : '',
  }));
}

function ensureSubmissionAccess(user: AppUser, studentId: string, studentSection: string | null) {
  if (user.role === 'student') {
    if (user.id !== studentId) {
      throw new ReviewServiceError(403, 'Forbidden');
    }
    return;
  }

  if (!isInstructorRole(user.role)) {
    throw new ReviewServiceError(403, 'Forbidden');
  }

  if (!canAccessStudentSection(user, studentSection)) {
    throw new ReviewServiceError(403, 'Forbidden');
  }
}

export async function listReviewerSubmissions(user: AppUser): Promise<ReviewerSubmissionQueueItem[]> {
  if (!isInstructorRole(user.role)) {
    throw new ReviewServiceError(403, 'Forbidden');
  }

  if (user.role === 'ta' && user.assignedSections.length === 0) {
    return [];
  }

  const args: Array<string> = [];
  const sectionClause =
    user.role === 'ta'
      ? `WHERE u.section IN (${user.assignedSections.map(() => '?').join(', ')})`
      : '';

  if (user.role === 'ta') {
    args.push(...user.assignedSections);
  }

  const result = await db.execute({
    sql: `
      SELECT
        s.id,
        s.lab_id as labId,
        COALESCE(l.title, s.lab_id) as labTitle,
        s.student_id as studentId,
        u.name as studentName,
        u.section as studentSection,
        s.status,
        s.total_score as totalScore,
        s.feedback,
        s.attempt_count as attemptCount,
        s.updated_at as updatedAt
      FROM submissions s
      JOIN users u ON s.student_id = u.id
      LEFT JOIN labs l ON s.lab_id = l.id
      ${sectionClause}
      ORDER BY
        CASE s.status
          WHEN 'submitted' THEN 0
          WHEN 'draft' THEN 1
          ELSE 2
        END,
        s.updated_at DESC
    `,
    args,
  });

  return (result.rows as DbRow[]).map((row) => ({
    id: String(row.id),
    labId: String(row.labId),
    labTitle: String(row.labTitle || row.labId),
    studentId: String(row.studentId),
    studentName: String(row.studentName || row.studentId),
    studentSection: row.studentSection ? String(row.studentSection) : null,
    status: String(row.status) as ReviewerSubmissionQueueItem['status'],
    totalScore: toNumber(row.totalScore),
    feedback: row.feedback ? String(row.feedback) : null,
    attemptCount: Number(row.attemptCount || 0),
    updatedAt: String(row.updatedAt),
  }));
}

export async function getSubmissionDetailForUser(
  user: AppUser,
  labId: string,
  studentId: string,
): Promise<SubmissionDetailPayload | null> {
  const row = await getSubmissionLookupRow(labId, studentId);
  if (!row) {
    return null;
  }

  ensureSubmissionAccess(user, row.studentId, row.studentSection);

  const sectionGrades = await getSectionGrades(row.id);
  const published = await getPublishedLab(labId);
  const computedSectionMax =
    sectionGrades.length > 0
      ? sectionGrades.reduce((sum, grade) => sum + grade.totalScore, 0)
      : null;
  const maxScore = published?.rubric?.totalPoints ?? computedSectionMax;

  return {
    submission: {
      id: row.id,
      labId: row.labId,
      studentId: row.studentId,
      studentName: row.studentName,
      section: row.studentSection,
      answers: parseAnswers(row.answers),
      status: row.status,
      attemptCount: Number(row.attemptCount || 0),
      totalScore: toNumber(row.totalScore),
      maxScore: maxScore == null ? null : Number(maxScore),
      feedback: row.feedback ? String(row.feedback) : null,
      canvasFileId: row.canvasFileId ? String(row.canvasFileId) : null,
      canvasFolderId: row.canvasFolderId ? String(row.canvasFolderId) : null,
      createdAt: String(row.createdAt),
      updatedAt: String(row.updatedAt),
      sectionGrades,
    },
    worksheet: published?.worksheet || null,
    rubric: isInstructorRole(user.role) ? published?.rubric || null : null,
    answerKey: isInstructorRole(user.role) ? await loadAnswerKey(labId) : null,
  };
}

function validateSectionGrades(
  rubric: RubricDefinition,
  sectionGrades: ManualSectionGradeInput[],
): SubmissionSectionGrade[] {
  const bySectionId = new Map<string, ManualSectionGradeInput>();

  for (const grade of sectionGrades) {
    const sectionId = String(grade.sectionId || '').trim();
    if (!sectionId) {
      throw new ReviewServiceError(400, 'Each section grade requires a sectionId.');
    }
    if (bySectionId.has(sectionId)) {
      throw new ReviewServiceError(400, `Duplicate section grade for ${sectionId}.`);
    }
    bySectionId.set(sectionId, grade);
  }

  return rubric.sections.map((section) => {
    const incoming = bySectionId.get(section.id);
    if (!incoming) {
      throw new ReviewServiceError(400, `Missing section grade for ${section.id}.`);
    }

    const score = Number(incoming.score);
    if (!Number.isFinite(score) || score < 0 || score > section.pointsPossible) {
      throw new ReviewServiceError(
        400,
        `Score for ${section.title} must be between 0 and ${section.pointsPossible}.`,
      );
    }

    return {
      sectionId: section.id,
      score: Math.round(score * 100) / 100,
      totalScore: section.pointsPossible,
      comment: String(incoming.comment || '').trim(),
    };
  });
}

export async function saveManualSubmissionGrade(
  user: AppUser,
  labId: string,
  studentId: string,
  payload: { sectionGrades: ManualSectionGradeInput[]; overallFeedback?: string },
): Promise<SubmissionDetailPayload> {
  if (!isInstructorRole(user.role)) {
    throw new ReviewServiceError(403, 'Forbidden');
  }

  const detail = await getSubmissionDetailForUser(user, labId, studentId);
  if (!detail) {
    throw new ReviewServiceError(404, 'Submission not found.');
  }

  if (!detail.rubric) {
    throw new ReviewServiceError(400, `Published rubric not found for ${labId}.`);
  }

  const normalizedGrades = validateSectionGrades(detail.rubric, payload.sectionGrades || []);
  const totalScore = Math.round(normalizedGrades.reduce((sum, item) => sum + item.score, 0) * 100) / 100;
  const overallFeedback =
    String(payload.overallFeedback || '').trim() ||
    normalizedGrades
      .filter((item) => item.comment)
      .map((item) => {
        const title = detail.rubric?.sections.find((section) => section.id === item.sectionId)?.title || item.sectionId;
        return `${title}: ${item.comment}`;
      })
      .join('\n');

  await db.execute({
    sql: 'DELETE FROM submission_sections WHERE submission_id = ?',
    args: [detail.submission.id],
  });

  for (const sectionGrade of normalizedGrades) {
    await db.execute({
      sql: `
        INSERT INTO submission_sections (id, submission_id, section_id, score, total_score, comment_text)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      args: [
        generateUUID(),
        detail.submission.id,
        sectionGrade.sectionId,
        sectionGrade.score,
        sectionGrade.totalScore,
        sectionGrade.comment || null,
      ],
    });
  }

  await db.execute({
    sql: `
      UPDATE submissions
      SET total_score = ?, feedback = ?, status = 'graded', updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    args: [totalScore, overallFeedback || null, detail.submission.id],
  });

  await db.execute({
    sql: `
      INSERT INTO grading_runs (
        id, submission_id, lab_id, student_id, rubric_version,
        llm_model, llm_base_url, status, total_score, max_score, error_text
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      generateUUID(),
      detail.submission.id,
      detail.submission.labId,
      detail.submission.studentId,
      `manual-web:${labId}`,
      'manual-web',
      'graviton://quick-grader',
      'success',
      totalScore,
      detail.rubric.totalPoints,
      null,
    ],
  });

  const updated = await getSubmissionDetailForUser(user, labId, studentId);
  if (!updated) {
    throw new ReviewServiceError(500, 'Updated submission could not be reloaded.');
  }

  return updated;
}
