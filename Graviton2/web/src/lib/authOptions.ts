import { NextAuthOptions } from "next-auth";
import { db } from "@/lib/db";

export const authOptions: NextAuthOptions = {
  providers: [
    {
      id: "canvas",
      name: "Canvas LMS",
      type: "oauth",
      authorization: {
        url: `${process.env.CANVAS_BASE_URL}/login/oauth2/auth`,
        params: {
          scope: "url:GET|/api/v1/users/:user_id url:GET|/api/v1/courses url:POST|/api/v1/courses/:course_id/files",
        },
      },
      token: `${process.env.CANVAS_BASE_URL}/login/oauth2/token`,
      userinfo: `${process.env.CANVAS_BASE_URL}/api/v1/users/self`,
      clientId: process.env.CANVAS_OAUTH_CLIENT_ID,
      clientSecret: process.env.CANVAS_OAUTH_CLIENT_SECRET,
      profile(profile) {
        // Map Canvas user profile to our user structure
        return {
          id: profile.id.toString(),
          name: profile.name || profile.short_name || 'Unknown User',
          email: profile.primary_email || profile.login_id || `user${profile.id}@canvas.local`,
          image: profile.avatar_url,
          canvasUserId: profile.id,
        };
      },
    },
  ],

  callbacks: {
    async signIn({ user, account, profile }) {
      // JIT Provisioning: Sync Canvas User to Local DB
      if (account?.provider === "canvas" && profile) {
        try {
          const canvasUserId = (profile as any).id?.toString();
          // REDACTED: Do not store PII in database as per user request
          // const userName = user.name || 'Unknown';
          // const userEmail = user.email || `user${canvasUserId}@canvas.local`;
          
          const userName = `Student ${canvasUserId}`;
          const userEmail = `${canvasUserId}@anon.graviton`;
          
          // Determine role from Canvas enrollments
          // Default to 'student', but this should be enhanced to check actual Canvas enrollments
          let role = 'student';
          
          // Check if user already exists
          const existingUserResult = await db.execute({
            sql: 'SELECT * FROM users WHERE canvas_user_id = ?',
            args: [canvasUserId]
          });
          
          if (existingUserResult.rows.length > 0) {
            // Update existing user (ensure PII is redacted if it wasn't before)
            await db.execute({
              sql: `
                UPDATE users 
                SET name = ?, username = ?, updated_at = CURRENT_TIMESTAMP
                WHERE canvas_user_id = ?
              `,
              args: [userName, userEmail, canvasUserId]
            });
            
            console.log(`[Auth] User synced (PII Redacted): ${canvasUserId}`);
          } else {
            // Create new user (PII Redacted)
            const userId = `canvas_${canvasUserId}`;
            await db.execute({
              sql: `
                INSERT INTO users (id, username, name, role, canvas_user_id)
                VALUES (?, ?, ?, ?, ?)
              `,
              args: [userId, userEmail, userName, role, canvasUserId]
            });
            
            console.log(`[Auth] Created new user (PII Redacted): ${canvasUserId} (${role})`);
          }
        } catch (err) {
          console.error("[Auth] JIT Provisioning Error:", err);
          // Don't block sign-in on DB errors
        }
      }
      return true;
    },
    
    async jwt({ token, account, profile, user }) {
      if (account) {
        token.accessToken = account.access_token;
        token.refreshToken = account.refresh_token;
      }
      
      if (profile) {
        token.canvasUserId = (profile as any).id;
        
        // Fetch role from database
        try {
          // TODO: This might need to be optimized or cached
          // but for now we follow the existing pattern
          const dbUserResult = await db.execute({
            sql: 'SELECT role, section FROM users WHERE canvas_user_id = ?',
            args: [(profile as any).id?.toString()]
          });
          
          if (dbUserResult.rows.length > 0) {
            const dbUser = dbUserResult.rows[0] as any;
            token.role = dbUser.role;
            token.section = dbUser.section;
          } else {
            token.role = 'student';
            token.section = null;
          }
        } catch (err) {
          console.error('[Auth] Error fetching user role:', err);
          token.role = 'student';
        }
      }
      
      if (user) {
        token.id = user.id;
      }
      
      return token;
    },
    
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).role = token.role;
        (session.user as any).section = token.section;
        (session.user as any).id = token.id || `canvas_${token.canvasUserId}`;
        (session.user as any).canvasUserId = token.canvasUserId;
        (session as any).accessToken = token.accessToken;
      }
      return session;
    },
  },
  
  theme: {
    colorScheme: "dark",
  },
  
  debug: process.env.NODE_ENV === 'development',
  
  cookies: {
    sessionToken: {
      name: `next-auth.session-token`,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: process.env.NODE_ENV === 'production',
      },
    },
  },
  
  pages: {
    signIn: '/auth/signin',
    error: '/auth/error',
  },
};
