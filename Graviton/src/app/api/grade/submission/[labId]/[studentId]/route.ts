import { NextRequest, NextResponse } from 'next/server';
import { db, generateUUID } from '@/lib/db';
import { isCanvasConfigured, uploadSubmissionFile } from '@/lib/canvasApi';
import { recordSubmissionAttempt } from '@/lib/dataApi';
import { getServerAppUser, requireInstructorUser } from '@/lib/serverAuth';
import {
  getSubmissionDetailForUser,
  ReviewServiceError,
  saveManualSubmissionGrade,
} from '@/lib/reviewService';

interface RouteParams {
  params: Promise<{
    labId: string;
    studentId: string;
  }>;
}

interface ExistingSubmissionRow {
  id: string;
  attemptCount: number;
  status: 'draft' | 'submitted' | 'graded';
  totalScore: number | null;
  feedback: string | null;
  canvasFileId: string | null;
  canvasFolderId: string | null;
}

function getMaxAttempts() {
  return parseInt(process.env.MAX_ATTEMPTS_PER_LAB || '0', 10);
}

export async function GET(_req: NextRequest, { params }: RouteParams) {
  try {
    const { labId, studentId } = await params;
    const { user, response } = await getServerAppUser();
    if (response || !user) {
      return response;
    }

    const maxAttempts = getMaxAttempts();
    const detail = await getSubmissionDetailForUser(user, labId, studentId);

    if (!detail) {
      return NextResponse.json({
        submission: null,
        maxAttempts,
        canResubmit: true,
        remainingAttempts: maxAttempts === 0 ? 'unlimited' : maxAttempts,
        message: 'No submission found',
      });
    }

    const canResubmit = maxAttempts === 0 || detail.submission.attemptCount < maxAttempts;
    const payload: Record<string, unknown> = {
      submission: detail.submission,
      maxAttempts,
      canResubmit,
      remainingAttempts: maxAttempts === 0 ? 'unlimited' : Math.max(maxAttempts - detail.submission.attemptCount, 0),
    };

    if (user.role !== 'student') {
      payload.worksheet = detail.worksheet;
      payload.rubric = detail.rubric;
      payload.answerKey = detail.answerKey;
    }

    return NextResponse.json(payload);
  } catch (error) {
    if (error instanceof ReviewServiceError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    console.error('[Submission Status] API Error:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest, { params }: RouteParams) {
  try {
    const { labId, studentId } = await params;
    const { user, response } = await requireInstructorUser();
    if (response || !user) {
      return response;
    }

    const body = await req.json();
    const detail = await saveManualSubmissionGrade(user, labId, studentId, {
      sectionGrades: Array.isArray(body.sectionGrades) ? body.sectionGrades : [],
      overallFeedback: typeof body.overallFeedback === 'string' ? body.overallFeedback : '',
    });

    return NextResponse.json({
      success: true,
      submission: detail.submission,
      worksheet: detail.worksheet,
      rubric: detail.rubric,
      answerKey: detail.answerKey,
    });
  } catch (error) {
    if (error instanceof ReviewServiceError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    console.error('[Submission Grade] API Error:', error);
    return NextResponse.json(
      { error: 'Internal Server Error', details: (error as Error).message },
      { status: 500 }
    );
  }
}

/**
 * POST /api/grade/submission/[labId]/[studentId]
 * Saves a student draft or final submission.
 */
export async function POST(req: NextRequest, { params }: RouteParams) {
  try {
    const { labId, studentId } = await params;
    const body = await req.json();
    const { answers, section, timeSpent = 0 } = body;
    const status: 'draft' | 'submitted' = body.status === 'submitted' ? 'submitted' : 'draft';

    const { user, response } = await getServerAppUser();
    if (response || !user) {
      return response;
    }

    if (user.role !== 'student' || user.id !== studentId) {
      return NextResponse.json(
        { error: 'Forbidden: You can only submit your own work' },
        { status: 403 }
      );
    }

    const maxAttempts = getMaxAttempts();
    const existingResult = await db.execute({
      sql: `
        SELECT
          id,
          attempt_count as attemptCount,
          status,
          total_score as totalScore,
          feedback,
          canvas_file_id as canvasFileId,
          canvas_folder_id as canvasFolderId
        FROM submissions
        WHERE lab_id = ? AND student_id = ?
        LIMIT 1
      `,
      args: [labId, studentId],
    });

    const existingSubmission = existingResult.rows[0] as unknown as ExistingSubmissionRow | undefined;
    const previousAttemptCount = Number(existingSubmission?.attemptCount || 0);

    if (status === 'submitted' && maxAttempts > 0 && previousAttemptCount >= maxAttempts) {
      return NextResponse.json(
        { error: 'Maximum attempts reached', maxAttempts },
        { status: 403 }
      );
    }

    const attemptCount = status === 'submitted' ? previousAttemptCount + 1 : previousAttemptCount;
    const submissionId = existingSubmission?.id || generateUUID();

    let canvasFileId = existingSubmission?.canvasFileId || null;
    let canvasFolderId = existingSubmission?.canvasFolderId || null;

    if (status === 'submitted' && isCanvasConfigured()) {
      try {
        const canvasUpload = await uploadSubmissionFile(studentId, labId, {
          submissionId,
          labId,
          studentId,
          answers,
          attemptNumber: attemptCount,
          submittedAt: new Date().toISOString(),
        });

        canvasFileId = String(canvasUpload.fileId);
        canvasFolderId = String(canvasUpload.folderId);
        console.log(`[Submission] Uploaded to Canvas: file=${canvasFileId}, folder=${canvasFolderId}`);
      } catch (canvasErr) {
        console.error('[Submission] Canvas upload failed:', canvasErr);
      }
    }

    if (existingSubmission) {
      await db.execute({
        sql: `
          UPDATE submissions
          SET answers = ?,
              section = ?,
              status = ?,
              attempt_count = ?,
              total_score = ?,
              feedback = ?,
              canvas_file_id = ?,
              canvas_folder_id = ?,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `,
        args: [
          JSON.stringify(answers || {}),
          section || user.section || null,
          status,
          attemptCount,
          status === 'submitted' ? null : existingSubmission.totalScore,
          status === 'submitted' ? null : existingSubmission.feedback,
          canvasFileId,
          canvasFolderId,
          submissionId,
        ],
      });
    } else {
      await db.execute({
        sql: `
          INSERT INTO submissions (
            id, lab_id, student_id, section, answers, status,
            attempt_count, total_score, feedback, canvas_file_id, canvas_folder_id
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        args: [
          submissionId,
          labId,
          studentId,
          section || user.section || null,
          JSON.stringify(answers || {}),
          status,
          attemptCount,
          null,
          null,
          canvasFileId,
          canvasFolderId,
        ],
      });
    }

    if (status === 'submitted') {
      await db.execute({
        sql: 'DELETE FROM submission_sections WHERE submission_id = ?',
        args: [submissionId],
      });

      try {
        await recordSubmissionAttempt(studentId, labId, null, Number(timeSpent || 0));
      } catch (analyticsErr) {
        console.error('[Submission] Analytics recording failed:', analyticsErr);
      }
    }

    return NextResponse.json({
      success: true,
      submissionId,
      attemptCount,
      canvasFileId,
      status,
      message: status === 'submitted' ? 'Submission saved successfully' : 'Draft saved successfully',
    });
  } catch (error) {
    console.error('[Submission] API Error:', error);
    return NextResponse.json(
      { error: 'Internal Server Error', details: (error as Error).message },
      { status: 500 }
    );
  }
}
