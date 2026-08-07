import { NextRequest, NextResponse } from "next/server";
import { getSession, SessionPayload } from "./auth";
import db from "./db";
import { beginTenantScope, enterClinic, withoutTenantScope } from "./tenant-context";

// Permission definitions
type Permission =
  | "patients:read"
  | "patients:write"
  | "admissions:read"
  | "admissions:write"
  | "appointments:read"
  | "appointments:write"
  | "appointments:checkin"
  | "services:read"
  | "services:write"
  | "encounters:read"
  | "encounters:write"
  | "prescriptions:read"
  | "prescriptions:write"
  | "billing:read"
  | "billing:write"
  | "reports:read"
  | "settings:read"
  | "settings:write"
  | "audit:read";

// Role-based permissions
const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  admin: [
    "patients:read",
    "patients:write",
    "admissions:read",
    "admissions:write",
    "appointments:read",
    "appointments:write",
    "appointments:checkin",
    "services:read",
    "services:write",
    "encounters:read",
    "encounters:write",
    "prescriptions:read",
    "prescriptions:write",
    "billing:read",
    "billing:write",
    "reports:read",
    "settings:read",
    "settings:write",
    "audit:read",
  ],
  doctor: [
    "patients:read",
    "admissions:read",
    "admissions:write",
    "appointments:read",
    "appointments:write",
    "services:read",
    "encounters:read",
    "encounters:write",
    "prescriptions:read",
    "prescriptions:write",
    "billing:read",
    "reports:read",
  ],
  receptionist: [
    "patients:read",
    "patients:write",
    "admissions:read",
    "admissions:write",
    "appointments:read",
    "appointments:write",
    "appointments:checkin",
    "services:read",
    "billing:read",
    "billing:write",
  ],
};

export type AuthenticatedUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  /**
   * Always present. A user without a clinic cannot be authorised, so routes
   * never need a `|| "clinic_1"` style fallback — those fallbacks used to
   * silently merge every unassigned user into one shared tenant.
   */
  clinicId: string;
};

const AUTH_USER_CACHE_TTL_MS = 10000;
// ponytail: unbounded Map, trimmed only by TTL expiry on read. Fine at clinic
// scale (entries are per active session and short-lived); add an LRU cap if
// this ever runs at a size where idle sessions accumulate faster than the TTL
// clears them. A cache hit also skips the deactivation and password-change
// checks, so revocation takes effect within AUTH_USER_CACHE_TTL_MS rather than
// instantly.
const authUserCache = new Map<string, { expiresAt: number; user: AuthenticatedUser }>();

type AuthCheckResult =
  | { authorized: true; user: AuthenticatedUser }
  | { authorized: false; response: NextResponse };

/**
 * Check if a user has a specific permission
 */
export function hasPermission(userRole: string, permission: Permission): boolean {
  const permissions = ROLE_PERMISSIONS[userRole] || [];
  return permissions.includes(permission);
}

/**
 * Check if a user has any of the specified permissions
 */
export function hasAnyPermission(userRole: string, permissions: Permission[]): boolean {
  return permissions.some((permission) => hasPermission(userRole, permission));
}

/**
 * Check if a user has all of the specified permissions
 */
export function hasAllPermissions(userRole: string, permissions: Permission[]): boolean {
  return permissions.every((permission) => hasPermission(userRole, permission));
}

/**
 * Middleware to require authentication
 */
export async function requireAuth(_request: NextRequest): Promise<AuthCheckResult> {
  // Must run before the first await — this is what binds the *calling* route
  // handler's async context, so the clinic set further down is visible to every
  // query the route makes afterwards. See beginTenantScope's comment.
  beginTenantScope();

  const session = await getSession();

  if (!session || !session.user?.id) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Unauthorized - Please login" },
        { status: 401 }
      ),
    };
  }

  // Cache is keyed per session so a revoked session cannot ride on an entry
  // populated by a different, still-valid session for the same user.
  const cacheKey = `${session.user.id}:${session.iat ?? 0}`;
  const cachedUser = authUserCache.get(cacheKey);
  if (cachedUser && cachedUser.expiresAt > Date.now()) {
    enterClinic(cachedUser.user.clinicId);
    return {
      authorized: true,
      user: cachedUser.user,
    };
  }

  let dbUser: {
    id: string;
    name: string;
    email: string;
    role: string;
    clinicId: string;
    isActive: boolean;
    passwordChangedAt: Date | null;
  } | null = null;

  try {
    // Resolving who the caller is necessarily precedes knowing their tenant,
    // so this one lookup is explicitly unscoped.
    dbUser = await withoutTenantScope(() =>
      db.user.findUnique({
        where: { id: session.user.id },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          clinicId: true,
          isActive: true,
          passwordChangedAt: true,
        },
      })
    );
  } catch (error) {
    console.error("Auth user lookup failed:", error instanceof Error ? error.message : String(error));
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Authentication service unavailable. Please retry." },
        { status: 503 }
      ),
    };
  }

  if (!dbUser || !dbUser.isActive) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Unauthorized - Account inactive or not found" },
        { status: 401 }
      ),
    };
  }

  // A password change invalidates every session issued before it. Without this
  // a reset would leave an attacker's existing cookie working until it expired.
  if (dbUser.passwordChangedAt && session.iat) {
    const issuedAtMs = session.iat * 1000;
    if (issuedAtMs < dbUser.passwordChangedAt.getTime()) {
      authUserCache.delete(cacheKey);
      return {
        authorized: false,
        response: NextResponse.json(
          { error: "Session expired because the password was changed. Please sign in again." },
          { status: 401 }
        ),
      };
    }
  }

  // Fail closed: an account with no clinic must not reach tenant data at all,
  // rather than falling back to a shared default tenant.
  if (!dbUser.clinicId) {
    console.error("Auth rejected: user has no clinicId", { userId: dbUser.id });
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Account is not assigned to a clinic. Contact your administrator." },
        { status: 403 }
      ),
    };
  }

  const authenticatedUser: AuthenticatedUser = {
    id: dbUser.id,
    name: dbUser.name,
    email: dbUser.email,
    role: dbUser.role,
    clinicId: dbUser.clinicId,
  };

  authUserCache.set(cacheKey, {
    expiresAt: Date.now() + AUTH_USER_CACHE_TTL_MS,
    user: authenticatedUser,
  });

  // Bind the rest of this request to the caller's clinic. Everything
  // downstream — routes, services, transactions — inherits it automatically.
  enterClinic(authenticatedUser.clinicId);

  return {
    authorized: true,
    user: authenticatedUser,
  };
}

/**
 * Middleware to require specific permission
 */
export async function requirePermission(
  request: NextRequest,
  permission: Permission
): Promise<AuthCheckResult> {
  const authResult = await requireAuth(request);

  if (!authResult.authorized) {
    return authResult;
  }

  const { user } = authResult;

  if (!hasPermission(user.role, permission)) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Forbidden - Insufficient permissions" },
        { status: 403 }
      ),
    };
  }

  return { authorized: true, user };
}

/**
 * Middleware to require any of the specified permissions
 */
export async function requireAnyPermission(
  request: NextRequest,
  permissions: Permission[]
): Promise<AuthCheckResult> {
  const authResult = await requireAuth(request);

  if (!authResult.authorized) {
    return authResult;
  }

  const { user } = authResult;

  if (!hasAnyPermission(user.role, permissions)) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Forbidden - Insufficient permissions" },
        { status: 403 }
      ),
    };
  }

  return { authorized: true, user };
}

/**
 * Validate request body against a Zod schema — typed, no `any` parameters
 */
export async function validateRequestBody<T>(
  request: NextRequest,
  schema: { safeParse: (data: unknown) => { success: true; data: T } | { success: false; error: { errors: Array<{ path: Array<string | number>; message: string }> } } }
): Promise<{ success: true; data: T } | { success: false; response: NextResponse }> {
  try {
    const body: unknown = await request.json();
    const result = schema.safeParse(body);

    if (!result.success) {
      return {
        success: false,
        response: NextResponse.json(
          {
            error: "Validation failed",
            details: result.error.errors.map((err) => ({
              field: err.path.join("."),
              message: err.message,
            })),
          },
          { status: 400 }
        ),
      };
    }

    return { success: true, data: result.data };
  } catch {
    return {
      success: false,
      response: NextResponse.json(
        { error: "Invalid JSON body" },
        { status: 400 }
      ),
    };
  }
}

/**
 * Get client IP address from request headers
 */
export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");

  if (forwarded) return forwarded.split(",")[0].trim();
  if (realIp) return realIp;
  return "unknown";
}

/**
 * Get user agent from request headers
 */
export function getUserAgent(request: NextRequest): string {
  return request.headers.get("user-agent") || "unknown";
}
