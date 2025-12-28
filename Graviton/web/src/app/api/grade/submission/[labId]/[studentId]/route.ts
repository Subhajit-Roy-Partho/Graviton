import { NextRequest, NextResponse } from 'next/server';
import { getDbPool } from '@/lib/db';
import oracledb from 'oracledb';

interface RouteParams {
  params: Promise<{
    labId: string;
    studentId: string;
  }>;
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

    // Get max attempts from env
    let maxAttempts = 2; // Default
    if (process.env.MAX_ATTEMPT_WORKSHEET) {
      maxAttempts = parseInt(process.env.MAX_ATTEMPT_WORKSHEET);
    }

    const pool = await getDbPool();
    if (!pool) {
      // Database not configured - return local-only mode
      return NextResponse.json({
        submission: null,
        maxAttempts,
        canResubmit: true,
        mode: 'local_only'
      });
    }

    const connection = await pool.getConnection();
    try {
      const schema = process.env.ORACLE_DB_SCHEMA || 'ADMIN';
      const submissionsTable = `${schema}.submissions`;

      // Fetch submission with attempt count
      const sql = `
        SELECT lab_id, student_id, section, answers, status, attempt_count, total_score, feedback
        FROM ${submissionsTable}
        WHERE lab_id = :labId AND student_id = :studentId
      `;

      const result = await connection.execute(
        sql, 
        { labId, studentId },
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );

      if (!result.rows || result.rows.length === 0) {
        // No submission yet
        return NextResponse.json({
          submission: null,
          maxAttempts,
          canResubmit: true,
          message: 'No submission found'
        });
      }

      const row = result.rows[0] as any;
      
      // Handle CLOB - might be string or Lob object
      let answersData = {};
      const answersVal = row.ANSWERS;
      if (answersVal) {
        if (typeof answersVal === 'string') {
          answersData = JSON.parse(answersVal);
        } else if (answersVal.getData) {
          // It's a Lob object, read it
          const clob = await answersVal.getData();
          answersData = JSON.parse(clob);
        }
      }

      const submission = {
        labId: row.LAB_ID,
        studentId: row.STUDENT_ID,
        section: row.SECTION,
        answers: answersData,
        status: row.STATUS,
        attempt_count: row.ATTEMPT_COUNT || 0,
        total_score: row.TOTAL_SCORE,
        feedback: row.FEEDBACK
      };

      const canResubmit = submission.attempt_count < maxAttempts;

      return NextResponse.json({
        submission,
        maxAttempts,
        canResubmit,
        remainingAttempts: maxAttempts - submission.attempt_count
      });

    } catch (dbErr) {
      console.error('[Submission Status] Database error:', dbErr);
      return NextResponse.json(
        { error: 'Database error', details: (dbErr as Error).message },
        { status: 500 }
      );
    } finally {
      await connection.close();
    }

  } catch (error) {
    console.error('[Submission Status] API Error:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
