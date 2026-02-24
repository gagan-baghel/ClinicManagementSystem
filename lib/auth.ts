import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";

function getJwtKey() {
    const secret = process.env.JWT_SECRET_KEY || process.env.NEXTAUTH_SECRET;
    if (!secret) {
        throw new Error("Set JWT_SECRET_KEY (or NEXTAUTH_SECRET) to enable authenticated API access");
    }
    return new TextEncoder().encode(secret);
}

async function getJose() {
    return await import("jose");
}

export async function encrypt(payload: any) {
    const { SignJWT } = await getJose();
    return await new SignJWT(payload)
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        .setExpirationTime("24h") // 1 day session
        .sign(getJwtKey());
}

export async function decrypt(input: string): Promise<any> {
    const { jwtVerify } = await getJose();
    const { payload } = await jwtVerify(input, getJwtKey(), {
        algorithms: ["HS256"],
    });
    return payload;
}

export async function getSession() {
    const cookieStore = await cookies();
    const session = cookieStore.get("session")?.value;
    if (!session) return null;
    try {
        return await decrypt(session);
    } catch (error) {
        return null;
    }
}

export async function updateSession(request: NextRequest) {
    const session = request.cookies.get("session")?.value;
    if (!session) return;

    // Refresh expiration on activity
    const parsed = await decrypt(session);
    parsed.expires = new Date(Date.now() + 24 * 60 * 60 * 1000); // +1 day
    const res = NextResponse.next();
    res.cookies.set({
        name: "session",
        value: await encrypt(parsed),
        httpOnly: true,
        expires: parsed.expires,
    });
    return res;
}

export async function loginUser(user: any) {
    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const session = await encrypt({ user, expires });
    const cookieStore = await cookies();

    cookieStore.set("session", session, {
        expires,
        httpOnly: true,
        sameSite: "strict",
        secure: process.env.NODE_ENV === "production",
    });
}

export async function logoutUser() {
    const cookieStore = await cookies();
    cookieStore.set("session", "", { expires: new Date(0) });
}
