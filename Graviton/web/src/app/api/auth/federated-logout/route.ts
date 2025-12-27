import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";

export async function GET(req: NextRequest) {
  try {
    // 1. Get OCI Issuer
    const issuer = process.env.OCI_ISSUER;
    const postLogoutRedirectUri = encodeURIComponent(process.env.NEXTAUTH_URL || "http://localhost:3000");

    if (!issuer) {
      console.warn("Missing OCI_ISSUER for logout");
      return NextResponse.redirect(new URL("/", req.url));
    }

    // 2. Get ID Token for Hint (Recommended by OIDC)
    // Priority: Query Param (Client-passed) -> Cookie (Server-session)
    const url = new URL(req.url);
    const idTokenParam = url.searchParams.get('id_token_hint');
    
    let token = null;
    if (!idTokenParam) {
       token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    }
    
    let logoutUrl = `${issuer}/oauth2/v1/userlogout?post_logout_redirect_uri=${postLogoutRedirectUri}`;

    if (idTokenParam) {
       logoutUrl += `&id_token_hint=${idTokenParam}`;
    } else if (token && token.id_token) {
      logoutUrl += `&id_token_hint=${token.id_token}`;
    }

    // 3. Redirect user to OCI to kill the SSO session
    return NextResponse.redirect(logoutUrl);
  } catch (error) {
    console.error("Federated Logout Error:", error);
    return NextResponse.redirect(new URL("/", req.url));
  }
}
