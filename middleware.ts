import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { rateLimiter } from '@/lib/rate-limit';

// Rate limiting only for sensitive auth endpoints.
// Business APIs are intentionally excluded to avoid blocking active sessions.
const rateLimitConfig: Record<string, { limit: number; window: number }> = {
    '/api/auth/login': { limit: 5, window: 60000 }, // 5 requests per minute
    '/api/auth/register': { limit: 3, window: 60000 }, // 3 requests per minute
    '/api/auth/makeadmin': { limit: 5, window: 60000 }, // 5 requests per minute
};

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

    // Get a stable client identifier for rate limiting
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
        || request.headers.get('x-real-ip')
        || request.headers.get('cf-connecting-ip')
        || 'unknown';
    const userAgent = request.headers.get('user-agent') || 'unknown-agent';

    // Apply rate limiting only where explicitly configured.
    const config = rateLimitConfig[pathname];
    if (config) {
        const identifier = ip === 'unknown'
            ? `unknown:${userAgent}:${pathname}`
            : `${ip}:${pathname}`;

        if (rateLimiter.isRateLimited(identifier, config.limit, config.window)) {
            return NextResponse.json(
                { error: 'Too many requests. Please try again later.', requestId },
                {
                    status: 429,
                    headers: {
                        'Retry-After': '60',
                        'x-request-id': requestId,
                    },
                }
            );
        }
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
