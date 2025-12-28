import { NextAuthOptions } from "next-auth";
import { getDbPool } from "@/lib/db";

export const authOptions: NextAuthOptions = {
  providers: [
    {
      id: "oci",
      name: "Oracle Cloud",
      type: "oauth",
      wellKnown: `${process.env.OCI_ISSUER}/.well-known/openid-configuration`,
      clientId: process.env.OCI_CLIENT_ID,
      clientSecret: process.env.OCI_CLIENT_SECRET,
      authorization: { params: { scope: "openid profile email" } },
      idToken: true,
      checks: ["pkce", "state"], 
      // Force insecure for local dev to avoid HSTS/Secure cookie mismatch
      client: {
        token_endpoint_auth_method: "client_secret_post",
      },
      token: {
        async request(context) {
          const { provider, params, checks } = context;
          const { clientId, clientSecret } = provider as any; 

          if (!params.code || !checks.code_verifier) {
            throw new Error("Missing code or code_verifier");
          }

          // Manual Token Request to mimic working script
          const response = await fetch(`${process.env.OCI_ISSUER}/oauth2/v1/token`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              'Authorization': 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64'),
            },
            body: new URLSearchParams({
              grant_type: 'authorization_code',
              code: params.code,
              redirect_uri: provider.callbackUrl,
              code_verifier: checks.code_verifier,
            }),
          });

          if (!response.ok) {
            const error = await response.text();
             console.error('OCI Token Error:', error);
            throw new Error(error);
          }

          const tokens = await response.json();
          return { tokens };
        }
      },
      profile(profile) {
        return {
          id: profile.sub,
          name: profile.name || profile.user_displayname || profile.displayName || 'Unknown User',
          email: profile.email || profile.sub, // Fallback to 'sub' if 'email' is missing
          groups: profile.groups || [], 
        };
      },
    },
  ],

  callbacks: {
    async signIn({ user, account, profile }) {
      // JIT Provisioning: Sync OCI User to Local DB
      if (account?.provider === "oci" && profile) {
        try {
          // OPTIMIZATION: Check for 'graviton_jit_synced_v2' cookie
          // Wrapped in try/catch to prevent blocking if next/headers fails in this context
          try {
            const { cookies } = await import("next/headers");
            const cookieStore = await cookies();
            const isSynced = cookieStore.get('graviton_jit_synced_v2');

            if (isSynced) {
               console.log(`[Auth] User ${user.email} already synced (Cookie Found). Skipping DB call.`);
               return true; 
            }
          } catch (cookieErr) {
            console.warn("[Auth] Cookie check failed, proceeding with DB sync:", cookieErr);
          }

          const pool = await getDbPool();
          if (pool) {
            const connection = await pool.getConnection();
            try {
              // Map OCI Groups to Roles
              const groups = (profile as any).groups || [];
              let role = 'student'; // Default
              if (groups.includes('Graviton-Professors')) role = 'professor';
              else if (groups.includes('Graviton-TAs')) role = 'ta';
              else if (groups.includes('Graviton-Students')) role = 'student';

              const ociId = (profile as any).sub;
              // Generate simple username from email or name if email missing
              const email = user.email || `user_${Math.floor(Math.random() * 10000)}`;
              const username = email.length > 50 ? email.substring(0, 50) : email;

              // UPSERT User via Secure Stored Procedure
              // Must qualify with Schema (ADMIN) since we are graviton_app
              const schema = process.env.ORACLE_DB_SCHEMA || 'ADMIN'; 
              await connection.execute(
                `BEGIN
                   ${schema}.sync_oci_user(:oci_id, :username, :name, :role);
                 END;`,
                {
                  oci_id: ociId,
                  username: username,
                  name: user.name || 'Unknown',
                  role: role
                },
                { autoCommit: true }
              );
              console.log(`[Auth] JIT Provisioning success for ${user.email} (${role})`);
            } catch (dbErr) {
              console.error("[Auth] JIT Provisioning DB Error:", dbErr);
              // We don't block sign-in, but warn. 
              // If DB is down, they can login but maybe not submit.
            } finally {
              await connection.close();
            }
          }
        } catch (err) {
          console.error("[Auth] JIT Provisioning System Error:", err);
        }
      }
      return true;
    },
    async jwt({ token, account, profile }) {
      if (account && account.id_token) {
        token.id_token = account.id_token;
      }
      if (profile) {
        // Map OCI groups to our app roles
        // You will need to adjust 'Graviton-*' to match your actual OCI Group names
        const groups = (profile as any).groups || [];
        
        if (groups.includes('Graviton-Professors')) {
          token.role = 'professor';
        } else if (groups.includes('Graviton-TAs')) {
          token.role = 'ta';
        } else if (groups.includes('Graviton-Students')) {
          token.role = 'student';
        } else {
          // Fallback
          token.role = 'student';
          token.section = 'Unassigned'; 
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).role = token.role;
        (session.user as any).section = token.section;
        (session.user as any).id = token.sub;
        (session as any).id_token = token.id_token; 
      }
      return session;
    },
  },
  theme: {
    colorScheme: "dark",
  },
  debug: true,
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
};
