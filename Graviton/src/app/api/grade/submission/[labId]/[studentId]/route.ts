import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import { db, generateUUID } from '@/lib/db';
import { uploadSubmissionFile } from '@/lib/canvasApi';
import { recordSubmissionAttempt } from '@/lib/dataApi';

interface RouteParams {
  params: Promise<{
    labId: string;
    studentId: string;
  }>;
}

interface SessionUser {
  id: string;
  role: 'student' | 'ta' | 'professor';
}

interface SubmissionRow {
  id: string;
  labId: string;
  studentId: string;
  section: string | null;
  answers: string | null;
  status: 'draft' | 'submitted' | 'graded';
  attemptCount: number;
  totalScore: number | null;
  feedback: string | null;
  canvasFileId: string | null;
  createdAt: string;
  updatedAt: string;
  maxScore?: number | null;
}

/**
 * GET /api/grade/submission/[labId]/[studentId]
 * Fetches submission status including attempt count
 * Used by frontend to sync state before rendering UI
 */
export async function GET(
  req: NextRequest,
  { params }: RouteParams
) {
  try {
    const { labId, studentId } = await params;

    // Verify session and access control
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const sessionUser = session.user as unknown as SessionUser;
    const userId = sessionUser.id;
    const userRole = sessionUser.role;

    // Students can only access their own data
    if (userRole === 'student' && userId !== studentId) {
      return NextResponse.json(
        { error: 'Forbidden: You can only access your own submissions' },
        { status: 403 }
      );
    }

    // Get max attempts from env
    const maxAttempts = parseInt(process.env.MAX_ATTEMPTS_PER_LAB || '0');

    try {
      // Fetch submission with attempt count
      const result = await db.execute({
        sql: `
          SELECT 
            id,
            lab_id as labId,
            student_id as studentId,
            section,
            answers,
            status,
            attempt_count as attemptCount,
            total_score as totalScore,
            feedback,
            canvas_file_id as canvasFileId,
            created_at as createdAt,
            updated_at as updatedAt
          FROM submissions
          WHERE lab_id = ? AND student_id = ?
        `,
        args: [labId, studentId]
      });
      
      const submission = result.rows[0] as unknown as SubmissionRow | undefined;

      if (!submission) {
        // No submission yet
        return NextResponse.json({
          submission: null,
          maxAttempts,
          canResubmit: true,
          message: 'No submission found'
        });
      }

      // Parse JSON answers
      submission.answers = submission.answers ? JSON.parse(submission.answers) : {};
      submission.maxScore = null;

      // Fetch max score from section-level grading if present
      const maxScoreResult = await db.execute({
        sql: `
          SELECT COALESCE(SUM(total_score), 0) as maxScore
          FROM submission_sections
          WHERE submission_id = ?
        `,
        args: [submission.id]
      });

      const maxScoreRow = maxScoreResult.rows[0] as unknown as { maxScore: number | string } | undefined;
      const maxScore = Number(maxScoreRow?.maxScore || 0);
      if (maxScore > 0) {
        submission.maxScore = maxScore;
      }

      const canResubmit = maxAttempts === 0 || submission.attemptCount < maxAttempts;

      return NextResponse.json({
        submission,
        maxAttempts,
        canResubmit,
        remainingAttempts: maxAttempts === 0 ? 'unlimited' : maxAttempts - submission.attemptCount
      });

    } catch (dbErr) {
      console.error('[Submission Status] Database error:', dbErr);
      return NextResponse.json(
        { error: 'Database error', details: (dbErr as Error).message },
        { status: 500 }
      );
    }

  } catch (error) {
    console.error('[Submission Status] API Error:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/grade/submission/[labId]/[studentId]
 * Submit or update a lab submission
 * Uploads to Canvas and records analytics
 */
export async function POST(
  req: NextRequest,
  { params }: RouteParams
) {
  try {
    const { labId, studentId } = await params;
    const body = await req.json();
    const { answers, section, timeSpent = 0 } = body;

    // Verify session and access control
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const sessionUser = session.user as unknown as SessionUser;
    const userId = sessionUser.id;
    const userRole = sessionUser.role;

    // Students can only submit their own data
    if (userRole === 'student' && userId !== studentId) {
      return NextResponse.json(
        { error: 'Forbidden: You can only submit your own work' },
        { status: 403 }
      );
    }

    const maxAttempts = parseInt(process.env.MAX_ATTEMPTS_PER_LAB || '0');

    // Check if submission already exists
    const existingResult = await db.execute({
      sql: 'SELECT id, attempt_count FROM submissions WHERE lab_id = ? AND student_id = ?',
      args: [labId, studentId]
    });
    
    const existingSubmission = existingResult.rows[0] as unknown as { id: string; attempt_count: number } | undefined;

    // Check if student can still submit
    if (existingSubmission && maxAttempts > 0 && existingSubmission.attempt_count >= maxAttempts) {
      return NextResponse.json(
        { error: 'Maximum attempts reached', maxAttempts },
        { status: 403 }
      );
    }

    const attemptCount = existingSubmission ? (existingSubmission.attempt_count as number) + 1 : 1;
    const submissionId = existingSubmission?.id || generateUUID();

    // Upload to Canvas
    let canvasFileId: number | null = null;
    let canvasFolderId: number | null = null;
    
    try {
      const canvasUpload = await uploadSubmissionFile(studentId, labId, {
        submissionId,
        labId,
        studentId,
        answers,
        attemptNumber: attemptCount,
        submittedAt: new Date().toISOString(),
      });
      
      canvasFileId = canvasUpload.fileId;
      canvasFolderId = canvasUpload.folderId;
      
      console.log(`[Submission] Uploaded to Canvas: file=${canvasFileId}, folder=${canvasFolderId}`);
    } catch (canvasErr) {
      console.error('[Submission] Canvas upload failed:', canvasErr);
      // Continue anyway - we'll save to DB even if Canvas upload fails
    }

    // Save or update submission in database
    if (existingSubmission) {
      await db.execute({
        sql: `
          UPDATE submissions
          SET answers = ?,
              section = ?,
              status = 'submitted',
              attempt_count = ?,
              canvas_file_id = ?,
              canvas_folder_id = ?,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `,
        args: [
          JSON.stringify(answers),
          section,
          attemptCount,
          canvasFileId?.toString() || null,
          canvasFolderId?.toString() || null,
          submissionId
        ]
      });
    } else {
      await db.execute({
        sql: `
          INSERT INTO submissions (
            id, lab_id, student_id, section, answers, status, 
            attempt_count, canvas_file_id, canvas_folder_id
          )
          VALUES (?, ?, ?, ?, ?, 'submitted', ?, ?, ?)
        `,
        args: [
          submissionId,
          labId,
          studentId,
          section,
          JSON.stringify(answers),
          attemptCount,
          canvasFileId?.toString() || null,
          canvasFolderId?.toString() || null
        ]
      });
    }

    // Record analytics
    try {
      await recordSubmissionAttempt(studentId, labId, null, timeSpent);
    } catch (analyticsErr) {
      console.error('[Submission] Analytics recording failed:', analyticsErr);
      // Don't fail the submission if analytics fails
    }

    return NextResponse.json({
      success: true,
      submissionId,
      attemptCount,
      canvasFileId,
      message: 'Submission saved successfully',
    });

  } catch (error) {
    console.error('[Submission] API Error:', error);
    return NextResponse.json(
      { error: 'Internal Server Error', details: (error as Error).message },
      { status: 500 }
    );
  }
}
