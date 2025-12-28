import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import { getDbPool } from '@/lib/db';

/**
 * User Sync Endpoint
 * Manually triggers JIT user provisioning for the current session
 * Useful for debugging FK_SUBMISSION_USER constraint violations
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session?.user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const ociId = (session.user as any).id;
    const username = session.user.email || 'unknown';
    const name = session.user.name || 'Unknown';
    const role = (session.user as any).role || 'student';

    const pool = await getDbPool();
    if (!pool) {
      return NextResponse.json({ 
        error: 'Database not configured' 
      }, { status: 503 });
    }

    const connection = await pool.getConnection();
    try {
      const schema = process.env.ORACLE_DB_SCHEMA || 'ADMIN';
      
      // Check if user exists
      const checkSql = `SELECT id, username, name, role, oci_id FROM ${schema}.users WHERE id = :ociId OR oci_id = :ociId`;
      const checkResult = await connection.execute(checkSql, { ociId });
      
      let existingUser = null;
      if (checkResult.rows && checkResult.rows.length > 0) {
        const row = checkResult.rows[0] as any[];
        existingUser = {
          id: row[0],
          username: row[1],
          name: row[2],
          role: row[3],
          oci_id: row[4]
        };
      }

      // Force sync using stored procedure
      await connection.execute(
        `BEGIN
           ${schema}.sync_oci_user(:oci_id, :username, :name, :role);
         END;`,
        {
          oci_id: ociId,
          username: username.substring(0, 50), // Respect VARCHAR2(50) limit
          name: name.substring(0, 100),
          role: role
        },
        { autoCommit: true }
      );

      // Verify sync
      const verifySql = `SELECT id, username, name, role, oci_id FROM ${schema}.users WHERE id = :ociId`;
      const verifyResult = await connection.execute(verifySql, { ociId });
      
      if (verifyResult.rows && verifyResult.rows.length > 0) {
        const row = verifyResult.rows[0] as any[];
        const syncedUser = {
          id: row[0],
          username: row[1],
          name: row[2],
          role: row[3],
          oci_id: row[4]
        };
        
        return NextResponse.json({
          success: true,
          message: existingUser ? 'User updated successfully' : 'User created successfully',
          user: syncedUser,
          wasExisting: !!existingUser,
          previousData: existingUser
        });
      } else {
        return NextResponse.json({
          success: false,
          error: 'Sync completed but user not found in verification'
        }, { status: 500 });
      }
      
    } catch (dbErr) {
      console.error('[Sync] Database error:', dbErr);
      return NextResponse.json({ 
        error: 'Database error during sync',
        details: (dbErr as Error).message 
      }, { status: 500 });
    } finally {
      await connection.close();
    }

  } catch (error) {
    console.error('[Sync] API Error:', error);
    return NextResponse.json({ 
      error: 'Internal Server Error',
      details: (error as Error).message 
    }, { status: 500 });
  }
}

// GET endpoint to check user status
export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session?.user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const ociId = (session.user as any).id;

    const pool = await getDbPool();
    if (!pool) {
      return NextResponse.json({ 
        sessionUser: {
          id: ociId,
          email: session.user.email,
          name: session.user.name,
          role: (session.user as any).role
        },
        dbStatus: 'not_configured'
      });
    }

    const connection = await pool.getConnection();
    try {
      const schema = process.env.ORACLE_DB_SCHEMA || 'ADMIN';
      const checkSql = `SELECT id, username, name, role, oci_id FROM ${schema}.users WHERE id = :ociId OR oci_id = :ociId`;
      const checkResult = await connection.execute(checkSql, { ociId });
      
      if (checkResult.rows && checkResult.rows.length > 0) {
        const row = checkResult.rows[0] as any[];
        return NextResponse.json({
          sessionUser: {
            id: ociId,
            email: session.user.email,
            name: session.user.name,
            role: (session.user as any).role
          },
          dbUser: {
            id: row[0],
            username: row[1],
            name: row[2],
            role: row[3],
            oci_id: row[4]
          },
          status: 'synced',
          idMatch: row[0] === ociId
        });
      } else {
        return NextResponse.json({
          sessionUser: {
            id: ociId,
            email: session.user.email,
            name: session.user.name,
            role: (session.user as any).role
          },
          dbUser: null,
          status: 'not_found',
          message: 'User exists in session but not in database. Click "Sync User" to fix.'
        });
      }
      
    } catch (dbErr) {
      console.error('[Check] Database error:', dbErr);
      return NextResponse.json({ 
        error: 'Database error',
        details: (dbErr as Error).message 
      }, { status: 500 });
    } finally {
      await connection.close();
    }

  } catch (error) {
    console.error('[Check] API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
