import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { db } from "@/lib/db";
import bcrypt from "bcryptjs";

function parseAssignedSections(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map(String).filter(Boolean);
  }

  if (typeof value !== "string" || value.trim() === "") {
    return [];
  }

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      id: "credentials",
      name: "Credentials",
      credentials: {
        username: { label: "Username", type: "text", placeholder: "Enter your username" },
        password: { label: "Password", type: "password" }
      },
      async authorize(credentials) {
        if (!credentials?.username || !credentials?.password) {
          throw new Error("Username and password are required");
        }

        try {
          // Fetch user from database by username
          const result = await db.execute({
            sql: 'SELECT * FROM users WHERE username = ?',
            args: [credentials.username]
          });

          if (result.rows.length === 0) {
            throw new Error("Invalid username or password");
          }

          const user = result.rows[0] as any;

          // Verify password
          if (!user.password_hash) {
            throw new Error("Password not set for this user. Please contact administrator.");
          }

          const isValidPassword = await bcrypt.compare(credentials.password, user.password_hash);

          if (!isValidPassword) {
            throw new Error("Invalid username or password");
          }

          // Return user object (will be passed to JWT callback)
          return {
            id: user.id,
            name: user.name,
            email: user.username, // NextAuth requires email, use username
            role: user.role,
            section: user.section,
            assignedSections: parseAssignedSections(user.assigned_sections),
            canvasUserId: user.canvas_user_id || null,
          };

        } catch (error) {
          console.error("[Auth] Login error:", error);
          throw error;
        }
      }
    })
  ],

  callbacks: {
    async jwt({ token, user }) {
      // On initial sign in, user object is available
      if (user) {
        token.id = user.id;
        token.role = (user as any).role;
        token.section = (user as any).section;
        token.username = user.email; // We stored username in email field
        token.assignedSections = (user as any).assignedSections || [];
        token.canvasUserId = (user as any).canvasUserId || null;
      }
      
      return token;
    },
    
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).id = token.id;
        (session.user as any).role = token.role;
        (session.user as any).section = token.section;
        (session.user as any).username = token.username;
        (session.user as any).assignedSections = (token.assignedSections as string[] | undefined) || [];
        (session.user as any).canvasUserId = token.canvasUserId || null;
      }
      return session;
    },
  },
  
  session: {
    strategy: "jwt",
    maxAge: 24 * 60 * 60, // 24 hours
  },
  
  pages: {
    signIn: '/', // Redirect to home page for login
    error: '/', // Redirect errors to home page
  },
  
  theme: {
    colorScheme: "dark",
  },
  
  debug: process.env.NODE_ENV === 'development',
};
