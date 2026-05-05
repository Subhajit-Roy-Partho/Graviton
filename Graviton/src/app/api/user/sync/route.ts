import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import { db } from '@/lib/db';

/**
 * User Sync Endpoint
 * Manually triggers JIT user provisioning for the current session
 * Useful for debugging issues where the user is authenticated but not in the DB
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session?.user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    // Extract user details from session
    // Note: authOptions populates these fields
    const sessionUser = session.user as any;
    const canvasUserId = sessionUser.canvasUserId;
    const userId = sessionUser.id;
    const email = session.user.email || 'unknown';
    const name = session.user.name || 'Unknown';
    const role = sessionUser.role || 'student';

    if (!canvasUserId) {
      return NextResponse.json({ error: 'Canvas User ID not found in session' }, { status: 400 });
    }

    // Check if user exists
    const checkResult = await db.execute({
      sql: 'SELECT * FROM users WHERE canvas_user_id = ?',
      args: [canvasUserId]
    });

    let existingUser = null;
    let wasExisting = false;

    if (checkResult.rows.length > 0) {
      existingUser = checkResult.rows[0];
      wasExisting = true;

      // Update user
      await db.execute({
        sql: `UPDATE users 
              SET name = ?, username = ?, updated_at = CURRENT_TIMESTAMP 
              WHERE canvas_user_id = ?`,
        args: [name, email, canvasUserId]
      });
    } else {
      // Insert user
      // Ensure we treat the user as a new student (default role) if they don't exist
      await db.execute({
        sql: `INSERT INTO users (id, username, name, role, canvas_user_id)
              VALUES (?, ?, ?, ?, ?)`,
        args: [userId, email, name, role, canvasUserId]
      });
    }

    // Verify sync
    const verifyResult = await db.execute({
      sql: 'SELECT * FROM users WHERE canvas_user_id = ?',
      args: [canvasUserId]
    });
      
    if (verifyResult.rows.length > 0) {
      const row = verifyResult.rows[0] as any;
      return NextResponse.json({
        success: true,
        message: wasExisting ? 'User updated successfully' : 'User created successfully',
        user: { id: row.id, username: row.username, name: row.name, role: row.role },
        wasExisting,
      });
    } else {
      return NextResponse.json({
        success: false,
        error: 'Sync completed but user not found in verification'
      }, { status: 500 });
    }

  } catch (error) {
    console.error('[Sync] API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

// GET endpoint to check user status
export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session?.user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const sessionUser = session.user as any;
    const canvasUserId = sessionUser.canvasUserId;

    if (!canvasUserId) {
        return NextResponse.json({ 
            sessionUser: sessionUser,
            dbStatus: 'no_canvas_id'
        });
    }

    try {
      const checkResult = await db.execute({
        sql: 'SELECT id, username, name, role FROM users WHERE canvas_user_id = ?',
        args: [canvasUserId]
      });

      if (checkResult.rows.length > 0) {
        const row = checkResult.rows[0] as any;
        return NextResponse.json({
          sessionUser: { id: sessionUser.id, name: sessionUser.name, role: sessionUser.role },
          dbUser: { id: row.id, username: row.username, name: row.name, role: row.role },
          status: 'synced',
          idMatch: row.id === sessionUser.id
        });
      } else {
        return NextResponse.json({
          sessionUser: { id: sessionUser.id, name: sessionUser.name, role: sessionUser.role },
          dbUser: null,
          status: 'not_found',
          message: 'User exists in session but not in database. Click "Sync User" to fix.'
        });
      }

    } catch (dbErr) {
      console.error('[Check] Database error:', dbErr);
      return NextResponse.json({ error: 'Database error' }, { status: 500 });
    }

  } catch (error) {
    console.error('[Check] API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
