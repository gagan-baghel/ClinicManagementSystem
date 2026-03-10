import { NextRequest, NextResponse } from "next/server";
import { getSession, SessionPayload } from "./auth";
import db from "./db";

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
  clinicId?: string | null;
};

const AUTH_USER_CACHE_TTL_MS = 10000;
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

  const cachedUser = authUserCache.get(session.user.id);
  if (cachedUser && cachedUser.expiresAt > Date.now()) {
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
    clinicId: string | null;
    isActive: boolean;
  } | null = null;

  try {
    dbUser = await db.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        clinicId: true,
        isActive: true,
      },
    });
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

  const authenticatedUser: AuthenticatedUser = {
    id: dbUser.id,
    name: dbUser.name,
    email: dbUser.email,
    role: dbUser.role,
    clinicId: dbUser.clinicId,
  };

  authUserCache.set(session.user.id, {
    expiresAt: Date.now() + AUTH_USER_CACHE_TTL_MS,
    user: authenticatedUser,
  });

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
