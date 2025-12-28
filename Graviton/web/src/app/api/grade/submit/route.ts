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
      // Use MERGE to UPSERT (Update if exists, Insert if new)
      // This is efficient and atomic for "saving" drafts multiple times
      const sql = `
        MERGE INTO submissions s
        USING (SELECT :labId as l_id, :studentId as s_id FROM dual) t
        ON (s.lab_id = t.l_id AND s.student_id = t.s_id)
        WHEN MATCHED THEN
          UPDATE SET 
            answers = :answers,
            status = :status,
            updated_at = CURRENT_TIMESTAMP
        WHEN NOT MATCHED THEN
          INSERT (lab_id, student_id, section, answers, status)
          VALUES (:labId, :studentId, :section, :answers, :status)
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
