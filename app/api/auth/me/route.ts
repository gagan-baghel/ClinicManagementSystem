import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/rbac";

export async function GET(request: NextRequest) {
    const authResult = await requireAuth(request);
    if (!authResult.authorized) {
        return NextResponse.json(null, { status: 401 });
    }
    return NextResponse.json(authResult.user);
}
