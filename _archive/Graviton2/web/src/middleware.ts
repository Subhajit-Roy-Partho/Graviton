import { withAuth } from "next-auth/middleware";
import { NextResponse } from "next/server";

export default withAuth(
  function middleware(req) {
    const token = req.nextauth.token;
    const path = req.nextUrl.pathname;

    // If no token and trying to access protected routes, redirect will be handled by withAuth
    if (!token) {
      return NextResponse.next();
    }

    const role = token.role as string;

    // Role-based route protection
    if (path.startsWith('/student') && role !== 'student') {
      return NextResponse.redirect(new URL('/', req.url));
    }

    if (path.startsWith('/ta') && role !== 'ta' && role !== 'professor') {
      return NextResponse.redirect(new URL('/', req.url));
    }

    if (path.startsWith('/professor') && role !== 'professor') {
      return NextResponse.redirect(new URL('/', req.url));
    }

    return NextResponse.next();
  },
  {
    callbacks: {
      authorized: ({ req, token }) => {
        const path = req.nextUrl.pathname;
        
        // Allow access to public routes without authentication
        if (path === '/' || path === '/how-it-works' || path.startsWith('/api/auth')) {
          return true;
        }
        
        // Require authentication for all other routes
        return !!token;
      },
    },
  }
);

export const config = {
  matcher: [
    '/student/:path*',
    '/ta/:path*',
    '/professor/:path*',
    '/grade/:path*',
    '/api/grade/:path*',
    '/api/data/:path*',
  ],
};
