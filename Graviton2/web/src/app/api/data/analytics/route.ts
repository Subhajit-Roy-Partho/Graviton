import { NextRequest, NextResponse } from 'next/server';
import {
  getStudentLabAnalytics,
  getAllStudentAnalytics,
  getLabStatistics,
  getLabLeaderboard,
} from '@/lib/dataApi';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';

/**
 * GET /api/data/analytics?studentId=xxx&labId=yyy
 * Get analytics for a specific student and lab (or all labs if labId not provided)
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const studentId = searchParams.get('studentId');
    const labId = searchParams.get('labId');
    const action = searchParams.get('action'); // 'stats' or 'leaderboard' for instructor views

    const userRole = (session.user as any).role;
    const userId = (session.user as any).id;

    // Students can only view their own analytics
    if (userRole === 'student' && studentId && studentId !== userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Instructor-specific endpoints
    if (action === 'stats' || action === 'leaderboard') {
      if (userRole !== 'professor' && userRole !== 'ta') {
        return NextResponse.json({ error: 'Forbidden - Instructor access only' }, { status: 403 });
      }

      if (!labId) {
        return NextResponse.json({ error: 'labId required for statistics' }, { status: 400 });
      }

      if (action === 'stats') {
        const stats = getLabStatistics(labId);
        return NextResponse.json({ stats });
      }

      if (action === 'leaderboard') {
        const limit = parseInt(searchParams.get('limit') || '10');
        const leaderboard = getLabLeaderboard(labId, limit);
        return NextResponse.json({ leaderboard });
      }
    }

    // Student analytics
    if (!studentId) {
      return NextResponse.json({ error: 'studentId required' }, { status: 400 });
    }

    if (labId) {
      // Get analytics for specific lab
      const analytics = getStudentLabAnalytics(studentId, labId);
      return NextResponse.json({ analytics });
    } else {
      // Get analytics for all labs
      const allAnalytics = getAllStudentAnalytics(studentId);
      return NextResponse.json({ analytics: allAnalytics });
    }

  } catch (error) {
    console.error('[Analytics API] Error:', error);
    return NextResponse.json(
      { error: 'Internal Server Error', details: (error as Error).message },
      { status: 500 }
    );
  }
}
