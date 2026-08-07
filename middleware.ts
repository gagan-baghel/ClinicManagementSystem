import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Rate limiting deliberately does NOT live here.
 *
 * Middleware runs on the edge runtime, where Prisma cannot open a database
 * connection — so any limiter here has to be in-memory, which means it resets
 * on every cold start and is not shared between instances. The sensitive auth
 * endpoints enforce their own durable limits instead; see lib/rate-limit.ts and
 * the login/register/makeadmin routes.
 */

/** Allowed CORS origins — update NEXT_PUBLIC_APP_URL in your env for production */
function getAllowedOrigins(): string[] {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    const origins = ['http://localhost:3000', 'http://localhost:3001'];
    if (appUrl && !origins.includes(appUrl)) {
        origins.push(appUrl);
    }
    return origins;
}

export async function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;
    const requestId = request.headers.get('x-request-id') || crypto.randomUUID();

    // App routes are gated client-side through AuthContext and role-aware pages.
    // Keep middleware focused on request IDs, security headers, and API protections.
    if (!pathname.startsWith('/api')) {
        const response = NextResponse.next();
        response.headers.set('x-request-id', requestId);
        return response;
    }

    // Handle preflight requests early
    if (request.method === 'OPTIONS') {
        const origin = request.headers.get('origin');
        const allowed = getAllowedOrigins();
        const headers: Record<string, string> = {
            'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization',
            'Access-Control-Allow-Credentials': 'true',
        };
        if (origin && allowed.includes(origin)) {
            headers['Access-Control-Allow-Origin'] = origin;
        }
        return new NextResponse(null, { status: 200, headers });
    }

    // Create response
    const response = NextResponse.next();

    // Add security headers
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('X-Frame-Options', 'DENY');
    response.headers.set('X-XSS-Protection', '1; mode=block');
    response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    // CORS headers — only allow whitelisted origins
    if (pathname.startsWith('/api')) {
        const origin = request.headers.get('origin');
        const allowed = getAllowedOrigins();
        response.headers.set('x-request-id', requestId);
        response.headers.set('Access-Control-Allow-Credentials', 'true');
        if (origin && allowed.includes(origin)) {
            response.headers.set('Access-Control-Allow-Origin', origin);
        }
        response.headers.set(
            'Access-Control-Allow-Methods',
            'GET, POST, PUT, PATCH, DELETE, OPTIONS'
        );
        response.headers.set(
            'Access-Control-Allow-Headers',
            'Content-Type, Authorization'
        );
    }

    return response;
}

// Configure which routes the middleware should run on
export const config = {
    matcher: [
        '/',
        '/admin/login',
        '/makeadmin',
        '/reset-password',
        '/dashboard/:path*',
        '/patients/:path*',
        '/add-patient/:path*',
        '/appointments/:path*',
        '/billing/:path*',
        '/reports/:path*',
        '/settings/:path*',
        '/users/:path*',
        '/queue/:path*',
        '/prescriptions/:path*',
        '/admissions/:path*',
        '/api/:path*',
    ],
};
