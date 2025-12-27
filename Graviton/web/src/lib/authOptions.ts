import { NextAuthOptions } from "next-auth";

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
        } else {
          // Default to student if properly authenticated
          token.role = 'student';
          // You might extract section from OCI attributes if available
          token.section = 'A'; 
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
