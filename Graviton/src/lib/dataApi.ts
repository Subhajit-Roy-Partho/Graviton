import { db } from './db';

/**
 * Analytics data structure
 */
export interface StudentAnalytics {
  studentId: string;
  labId: string;
  attemptNumber: number;
  timeSpentSeconds: number;
  finalScore: number | null;
  submittedAt: string;
}

export interface AnalyticsSummary {
  totalAttempts: number;
  bestScore: number | null;
  averageScore: number | null;
  totalTimeSpent: number;
  lastSubmission: string | null;
  allAttempts: StudentAnalytics[];
}

/**
 * Record a submission attempt in analytics
 */
export async function recordSubmissionAttempt(
  studentId: string,
  labId: string,
  score: number | null,
  timeSpentSeconds: number = 0
): Promise<void> {
  try {
    // Get current attempt count for this student+lab
    const result = await db.execute({
      sql: 'SELECT COUNT(*) as count FROM student_analytics WHERE student_id = ? AND lab_id = ?',
      args: [studentId, labId]
    });
    
    // LibSQL rows are objects if the driver supports it, or arrays. 
    // We'll safely cast assuming column mapping or handle it.
    // However, basic execute returns rows.
    const row = result.rows[0] as any;
    const count = row?.count ?? 0;
    
    const attemptNumber = (count as number) + 1;
    
    // Insert new analytics record
    await db.execute({
      sql: `
        INSERT INTO student_analytics (student_id, lab_id, attempt_number, time_spent_seconds, final_score)
        VALUES (?, ?, ?, ?, ?)
      `,
      args: [studentId, labId, attemptNumber, timeSpentSeconds, score]
    });
    
    console.log(`[Analytics] Recorded attempt #${attemptNumber} for student ${studentId}, lab ${labId}`);
  } catch (err) {
    console.error('[Analytics] Error recording submission attempt:', err);
    throw err;
  }
}

/**
 * Get analytics summary for a student and lab
 */
export async function getStudentLabAnalytics(studentId: string, labId: string): Promise<AnalyticsSummary> {
  try {
    const result = await db.execute({
      sql: `
        SELECT 
          student_id as studentId,
          lab_id as labId,
          attempt_number as attemptNumber,
          time_spent_seconds as timeSpentSeconds,
          final_score as finalScore,
          submitted_at as submittedAt
        FROM student_analytics
        WHERE student_id = ? AND lab_id = ?
        ORDER BY attempt_number ASC
      `,
      args: [studentId, labId]
    });

    const attempts = result.rows as unknown as StudentAnalytics[];
    
    const summary: AnalyticsSummary = {
      totalAttempts: attempts.length,
      bestScore: null,
      averageScore: null,
      totalTimeSpent: 0,
      lastSubmission: null,
      allAttempts: attempts,
    };
    
    if (attempts.length > 0) {
      const scores = attempts.filter(a => a.finalScore !== null).map(a => a.finalScore!);
      
      if (scores.length > 0) {
        summary.bestScore = Math.max(...scores);
        summary.averageScore = scores.reduce((a, b) => a + b, 0) / scores.length;
      }
      
      summary.totalTimeSpent = attempts.reduce((sum, a) => sum + (a.timeSpentSeconds || 0), 0);
      summary.lastSubmission = attempts[attempts.length - 1].submittedAt;
    }
    
    return summary;
  } catch (err) {
    console.error('[Analytics] Error getting student lab analytics:', err);
    throw err;
  }
}

/**
 * Get all analytics for a student across all labs
 */
export async function getAllStudentAnalytics(studentId: string): Promise<Record<string, AnalyticsSummary>> {
  try {
    // Get unique lab IDs for this student
    const result = await db.execute({
      sql: 'SELECT DISTINCT lab_id FROM student_analytics WHERE student_id = ?',
      args: [studentId]
    });
    
    const labIds = result.rows as unknown as { lab_id: string }[];
    
    const analytics: Record<string, AnalyticsSummary> = {};
    
    for (const { lab_id } of labIds) {
      analytics[lab_id] = await getStudentLabAnalytics(studentId, lab_id);
    }
    
    return analytics;
  } catch (err) {
    console.error('[Analytics] Error getting all student analytics:', err);
    throw err;
  }
}

/**
 * Get class-wide statistics for a lab (instructor view)
 */
export async function getLabStatistics(labId: string) {
  try {
    const statsResult = await db.execute({
      sql: `
        SELECT 
          COUNT(DISTINCT student_id) as totalStudents,
          AVG(final_score) as averageScore,
          MAX(final_score) as highestScore,
          MIN(final_score) as lowestScore,
          SUM(time_spent_seconds) as totalTimeSpent,
          AVG(time_spent_seconds) as averageTimeSpent
        FROM student_analytics
        WHERE lab_id = ? AND final_score IS NOT NULL
      `,
      args: [labId]
    });
    
    const stats = statsResult.rows[0];
    
    // Get submission distribution
    const distResult = await db.execute({
      sql: `
        SELECT 
          student_id,
          COUNT(*) as attempts,
          MAX(final_score) as bestScore
        FROM student_analytics
        WHERE lab_id = ?
        GROUP BY student_id
      `,
      args: [labId]
    });

    const distribution = distResult.rows;
    
    return {
      ...stats,
      distribution,
    };
  } catch (err) {
    console.error('[Analytics] Error getting lab statistics:', err);
    throw err;
  }
}

/**
 * Record attendance
 */
export async function recordAttendance(studentId: string, labId: string | null = null): Promise<void> {
  try {
    await db.execute({
      sql: `
        INSERT INTO attendance (student_id, lab_id)
        VALUES (?, ?)
      `,
      args: [studentId, labId]
    });
    
    console.log(`[Analytics] Recorded attendance for student ${studentId}`);
  } catch (err) {
    console.error('[Analytics] Error recording attendance:', err);
    throw err;
  }
}

/**
 * Get attendance records for a student
 */
export async function getStudentAttendance(studentId: string) {
  try {
    const result = await db.execute({
      sql: `
        SELECT 
          lab_id as labId,
          attended_at as attendedAt
        FROM attendance
        WHERE student_id = ?
        ORDER BY attended_at DESC
      `,
      args: [studentId]
    });
    
    return result.rows;
  } catch (err) {
    console.error('[Analytics] Error getting student attendance:', err);
    throw err;
  }
}

/**
 * Get leaderboard data for a specific lab
 */
export async function getLabLeaderboard(labId: string, limit: number = 10) {
  try {
    const result = await db.execute({
      sql: `
        SELECT 
          sa.student_id as studentId,
          u.name as studentName, -- This is now anonymized (e.g. "Student 12345")
          MAX(sa.final_score) as bestScore,
          COUNT(sa.id) as attempts,
          MIN(sa.submitted_at) as firstSubmission
        FROM student_analytics sa
        JOIN users u ON sa.student_id = u.id
        WHERE sa.lab_id = ? AND sa.final_score IS NOT NULL
        GROUP BY sa.student_id, u.name
        ORDER BY bestScore DESC, firstSubmission ASC
        LIMIT ?
      `,
      args: [labId, limit]
    });
    
    return result.rows;
  } catch (err) {
    console.error('[Analytics] Error getting lab leaderboard:', err);
    throw err;
  }
}
