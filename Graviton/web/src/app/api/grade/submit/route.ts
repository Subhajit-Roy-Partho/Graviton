import { NextRequest, NextResponse } from 'next/server';
import { getDbPool } from '@/lib/db';
import { Submission } from '@/lib/types';
import oracledb from 'oracledb';

export async function POST(req: NextRequest) {
  try {
    const submission: Submission = await req.json();

    // Basic Validation
    if (!submission.labId || !submission.studentId) {
      return NextResponse.json({ error: 'Missing labId or studentId' }, { status: 400 });
    }

    // Get DB Connection
    const pool = await getDbPool();
    if (!pool) {
      // In a real scenario, this might mean DB is down or not configured
      // For now, we return 503 Service Unavailable if DB config is missing
      return NextResponse.json(
        { error: 'Database not configured. Using local backup Only.' }, 
        { status: 503 }
      );
    }

    const connection = await pool.getConnection();

    try {
      // Enforce Max Attempts when submitting
      let maxAttempts = 2; // Default
      if (process.env.MAX_ATTEMPT_WORKSHEET) {
        maxAttempts = parseInt(process.env.MAX_ATTEMPT_WORKSHEET);
      }

      const schema = process.env.ORACLE_DB_SCHEMA || 'ADMIN'; 
      const submissionsTable = `${schema}.submissions`;
      const usersTable = `${schema}.users`;

      // CRITICAL: Verify user exists before attempting submission
      // This prevents FK_SUBMISSION_USER constraint violations
      const userCheckSql = `SELECT id FROM ${usersTable} WHERE id = :studentId`;
      const userCheckResult = await connection.execute(userCheckSql, [submission.studentId]);
      
      if (!userCheckResult.rows || userCheckResult.rows.length === 0) {
        console.error(`[Submit] User not found in database. Student ID: "${submission.studentId}"`);
        console.error(`[Submit] Please verify: 1) User has logged in via OCI, 2) JIT sync completed successfully`);
        return NextResponse.json({ 
          error: `User not found in database (ID: ${submission.studentId}). Please try logging out and logging back in.`,
          code: 'USER_NOT_FOUND'
        }, { status: 400 });
      }

      // Check existing attempt count if we are submitting
      if (submission.status === 'submitted') {
        const checkSql = `SELECT attempt_count FROM ${submissionsTable} WHERE lab_id = :l AND student_id = :s`;
        const checkResult = await connection.execute(checkSql, [submission.labId, submission.studentId]);
        
        let currentAttempts = 0;
        if (checkResult.rows && checkResult.rows.length > 0) {
           // @ts-ignore
           currentAttempts = checkResult.rows[0][0] || 0; // Or access by name if configured
        }

        if (currentAttempts >= maxAttempts) {
             console.warn(`Submission rejected: Max attempts (${maxAttempts}) reached for ${submission.studentId}`);
             return NextResponse.json({ error: `Max attempts (${maxAttempts}) reached.` }, { status: 403 });
        }
      }

      // Use MERGE to UPSERT
      // Logic: If status is becoming 'submitted', increment attempt_count. Else keep it same.
      const sql = `
        MERGE INTO ${submissionsTable} s
        USING (SELECT :labId as l_id, :studentId as s_id FROM dual) t
        ON (s.lab_id = t.l_id AND s.student_id = t.s_id)
        WHEN MATCHED THEN
          UPDATE SET 
            answers = :answers,
            status = :status,
            attempt_count = CASE WHEN :status = 'submitted' THEN s.attempt_count + 1 ELSE s.attempt_count END,
            updated_at = CURRENT_TIMESTAMP
        WHEN NOT MATCHED THEN
          INSERT (lab_id, student_id, section, answers, status, attempt_count)
          VALUES (:labId, :studentId, :section, :answers, :status, CASE WHEN :status = 'submitted' THEN 1 ELSE 0 END)
      `;

      // Convert answers object to JSON string for CLOB storage
      const answersJson = JSON.stringify(submission.answers);

      const result = await connection.execute(
        sql,
        {
          labId: submission.labId,
          studentId: submission.studentId,
          section: submission.section || 'Unassigned',
          answers: answersJson,
          status: submission.status
        },
        { autoCommit: true } // Commit immediately
      );

      return NextResponse.json({ 
        success: true, 
        rowsAffected: result.rowsAffected 
      });

    } catch (dbErr) {
      console.error('Database Execute Error:', dbErr);
      return NextResponse.json({ error: 'Database error during save' }, { status: 500 });
    } finally {
      // Always close the connection
      await connection.close();
    }

  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
