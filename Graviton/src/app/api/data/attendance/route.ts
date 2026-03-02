import { NextRequest, NextResponse } from 'next/server';
import { recordAttendance, getStudentAttendance } from '@/lib/dataApi';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';

/**
 * POST /api/data/attendance
 * Record student attendance
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { studentId, labId } = body;

    const userRole = (session.user as any).role;
    const userId = (session.user as any).id;

    // Students can only record their own attendance
    // Instructors can record attendance for any student
    if (userRole === 'student' && studentId !== userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    recordAttendance(studentId, labId || null);

    return NextResponse.json({
      success: true,
      message: 'Attendance recorded',
    });

  } catch (error) {
    console.error('[Attendance API] Error:', error);
    return NextResponse.json(
      { error: 'Internal Server Error', details: (error as Error).message },
      { status: 500 }
    );
  }
}

/**
 * GET /api/data/attendance?studentId=xxx
 * Get attendance records for a student
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const studentId = searchParams.get('studentId');

    if (!studentId) {
      return NextResponse.json({ error: 'studentId required' }, { status: 400 });
    }

    const userRole = (session.user as any).role;
    const userId = (session.user as any).id;

    // Students can only view their own attendance
    if (userRole === 'student' && studentId !== userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const attendance = getStudentAttendance(studentId);

    return NextResponse.json({ attendance });

  } catch (error) {
    console.error('[Attendance API] Error:', error);
    return NextResponse.json(
      { error: 'Internal Server Error', details: (error as Error).message },
      { status: 500 }
    );
  }
}
