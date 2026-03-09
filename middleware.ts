import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { rateLimiter } from '@/lib/rate-limit';
import { jwtVerify } from 'jose';

// Rate limiting only for sensitive auth endpoints.
// Business APIs are intentionally excluded to avoid blocking active sessions.
const rateLimitConfig: Record<string, { limit: number; window: number }> = {
    '/api/auth/login': { limit: 5, window: 60000 }, // 5 requests per minute
    '/api/auth/register': { limit: 3, window: 60000 }, // 3 requests per minute
    '/api/auth/makeadmin': { limit: 5, window: 60000 }, // 5 requests per minute
};

const PROTECTED_PREFIXES = [
    '/dashboard',
    '/patients',
    '/add-patient',
    '/appointments',
    '/billing',
    '/reports',
    '/settings',
    '/users',
    '/queue',
    '/prescriptions',
    '/admissions',
];

const ROLE_ROUTES: Record<string, string[]> = {
    admin: ['/dashboard', '/users', '/settings', '/reports', '/patients', '/add-patient', '/appointments', '/queue', '/prescriptions', '/billing', '/admissions'],
    receptionist: ['/dashboard', '/patients', '/add-patient', '/appointments', '/queue', '/billing', '/admissions'],
    doctor: ['/dashboard', '/queue', '/prescriptions', '/patients', '/reports', '/appointments', '/admissions'],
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

function isProtectedPath(pathname: string) {
    return PROTECTED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

async function getSessionRole(request: NextRequest): Promise<string | null> {
    const session = request.cookies.get('session')?.value;
    if (!session) return null;

    const secret = process.env.JWT_SECRET_KEY || process.env.NEXTAUTH_SECRET;
    if (!secret) return null;

    try {
        const key = new TextEncoder().encode(secret);
        const { payload } = await jwtVerify(session, key, {
            algorithms: ['HS256'],
            issuer: 'clinic-management',
            audience: 'clinic-users',
        });
        return (payload as Record<string, any>)?.user?.role || null;
    } catch {
        return null;
    }
}

export async function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;
    const requestId = request.headers.get('x-request-id') || crypto.randomUUID();

    // Route protection (second layer) for app pages
    if (!pathname.startsWith('/api')) {
        if (isProtectedPath(pathname)) {
            const role = await getSessionRole(request);
            if (!role) {
                const response = NextResponse.redirect(new URL('/', request.url));
                response.headers.set('x-request-id', requestId);
                return response;
            }

            const allowed = ROLE_ROUTES[role] || [];
            const allowedForPath = allowed.some(
                (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
            );
            if (!allowedForPath) {
                const response = NextResponse.redirect(new URL('/dashboard', request.url));
                response.headers.set('x-request-id', requestId);
                return response;
            }
        }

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
        /*
         * Match all request paths except for the ones starting with:
         * - _next/static (static files)
         * - _next/image (image optimization files)
         * - favicon.ico (favicon file)
         * - public folder
         */
        '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
    ],
};
