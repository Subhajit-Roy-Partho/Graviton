import { withAuth } from "next-auth/middleware";
import { NextResponse } from "next/server";
import { decodeMockAuthUser, MOCK_AUTH_COOKIE, USE_MOCK_AUTH } from '@/lib/mockAuth';

export default withAuth(
  function middleware(req) {
    const token = req.nextauth.token;
    const path = req.nextUrl.pathname;
    const mockUser = USE_MOCK_AUTH ? decodeMockAuthUser(req.cookies.get(MOCK_AUTH_COOKIE)?.value) : null;

    // If no token and trying to access protected routes, redirect will be handled by withAuth
    if (!token && !mockUser) {
      return NextResponse.next();
    }

    const role = (token?.role as string | undefined) || mockUser?.role;
    if (!role) {
      return NextResponse.next();
    }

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

    if (path.startsWith('/grade') && role !== 'ta' && role !== 'professor') {
      return NextResponse.redirect(new URL('/', req.url));
    }

    if (path.startsWith('/admin') && role !== 'ta' && role !== 'professor') {
      return NextResponse.redirect(new URL('/', req.url));
    }

    if (path.startsWith('/api/admin') && role !== 'ta' && role !== 'professor') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    return NextResponse.next();
  },
  {
    callbacks: {
      authorized: ({ req, token }) => {
        const path = req.nextUrl.pathname;
        const mockUser = USE_MOCK_AUTH ? decodeMockAuthUser(req.cookies.get(MOCK_AUTH_COOKIE)?.value) : null;
        
        // Allow access to public routes without authentication
        if (path === '/' || path === '/how-it-works' || path.startsWith('/api/auth')) {
          return true;
        }
        
        // Require authentication for all other routes
        return !!token || !!mockUser;
      },
    },
  }
);

export const config = {
  matcher: [
    '/student/:path*',
    '/ta/:path*',
    '/professor/:path*',
    '/admin/:path*',
    '/grade/:path*',
    '/debug/:path*',
    '/api/grade/:path*',
    '/api/data/:path*',
    '/api/admin/:path*',
    '/api/labs/:path*',
    '/api/user/:path*',
  ],
};
