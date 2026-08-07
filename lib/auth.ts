import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";

// Typed session payload
export interface SessionPayload {
    user: {
        id: string;
        name: string;
        email: string;
        role: string;
        clinicId?: string | null;
    };
    expires: string;
    iat?: number;
    exp?: number;
}

function getJwtKey() {
    const secret = process.env.JWT_SECRET_KEY || process.env.NEXTAUTH_SECRET;
    if (!secret) {
        throw new Error("Set JWT_SECRET_KEY (or NEXTAUTH_SECRET) to enable authenticated API access");
    }
    return new TextEncoder().encode(secret);
}

/**
 * Secure by default. Previously this read `COOKIE_SECURE === "true"`, so simply
 * forgetting the variable in production shipped session cookies over plain
 * HTTP. Now only an explicit COOKIE_SECURE=false — intended for local http
 * development — turns the flag off.
 */
function useSecureCookies(): boolean {
    return process.env.COOKIE_SECURE !== "false";
}

async function getJose() {
    return await import("jose");
}

export async function encrypt(payload: Omit<SessionPayload, "iat" | "exp">) {
    const { SignJWT } = await getJose();
    return await new SignJWT(payload as Record<string, unknown>)
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        .setExpirationTime("24h")
        .setIssuer("clinic-management")
        .setAudience("clinic-users")
        .sign(getJwtKey());
}

export async function decrypt(input: string): Promise<SessionPayload> {
    const { jwtVerify } = await getJose();
    const { payload } = await jwtVerify(input, getJwtKey(), {
        algorithms: ["HS256"],
        issuer: "clinic-management",
        audience: "clinic-users",
    });
    return payload as unknown as SessionPayload;
}

export async function getSession(): Promise<SessionPayload | null> {
    const cookieStore = await cookies();
    const session = cookieStore.get("session")?.value;
    if (!session) return null;
    try {
        return await decrypt(session);
    } catch {
        return null;
    }
}

export async function updateSession(request: NextRequest) {
    const session = request.cookies.get("session")?.value;
    if (!session) return;

    const parsed = await decrypt(session);
    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    parsed.expires = expires.toISOString();

    const res = NextResponse.next();
    res.cookies.set({
        name: "session",
        value: await encrypt(parsed),
        httpOnly: true,
        expires,
        secure: useSecureCookies(),
        sameSite: "strict",
    });
    return res;
}

export async function loginUser(user: SessionPayload["user"]) {
    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const session = await encrypt({ user, expires: expires.toISOString() });
    const cookieStore = await cookies();

    cookieStore.set("session", session, {
        expires,
        httpOnly: true,
        sameSite: "strict",
        secure: useSecureCookies(),
    });
}

export async function logoutUser() {
    const cookieStore = await cookies();
    // Attributes must match the cookie that was set, or some browsers keep the
    // original rather than replacing it.
    cookieStore.set("session", "", {
        expires: new Date(0),
        httpOnly: true,
        sameSite: "strict",
        secure: useSecureCookies(),
        path: "/",
    });
}
