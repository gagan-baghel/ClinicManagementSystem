import { NextRequest, NextResponse } from "next/server";
import { patientService } from "@/services/patient-service";
import { requireAnyPermission, getClientIp, getUserAgent } from "@/lib/rbac";
import db from "@/lib/db";
import { normalizeIndianPhone } from "@/lib/india";

function serializeError(error: any) {
    return {
        name: error?.name,
        message: error?.message,
        code: error?.code,
        meta: error?.meta,
        stack: typeof error?.stack === "string" ? error.stack.split("\n").slice(0, 5).join("\n") : undefined,
    };
}

export async function GET(request: NextRequest) {
    const requestId = request.headers.get("x-request-id") || "unknown";
    const authResult = await requireAnyPermission(request, ["patients:read"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { searchParams } = new URL(request.url);
        const status = searchParams.get("status") || undefined;
        const search = searchParams.get("search") || undefined;
        const page = searchParams.get("page");
        const limit = searchParams.get("limit");

        const filter = {
            status,
            search,
        };

        const pagination = {
            page: page ? parseInt(page) : 1,
            limit: limit ? parseInt(limit) : 50,
        };

        const patients = await patientService.getAll(filter, pagination);
        return NextResponse.json(patients);
    } catch (error) {
        console.error("[patients.get] error", {
            requestId,
            query: Object.fromEntries(new URL(request.url).searchParams.entries()),
            error: serializeError(error),
        });
        return NextResponse.json(
            { error: "Failed to fetch patients", requestId },
            { status: 500 }
        );
    }
}

export async function POST(request: NextRequest) {
    const requestId = request.headers.get("x-request-id") || "unknown";
    const authResult = await requireAnyPermission(request, ["patients:write"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const body = await request.json().catch(() => ({} as any));
        const normalizedName = String(body?.name ?? "").trim();
        const rawPhone = String(body?.phone ?? "").trim();
        const normalizedPhone = normalizeIndianPhone(rawPhone);
        const normalizedEmail =
            body?.email && String(body.email).trim().length > 0
                ? String(body.email).trim().toLowerCase()
                : undefined;
        const normalizedNotes =
            body?.notes && String(body.notes).trim().length > 0
                ? String(body.notes).trim()
                : undefined;
        const normalizedGender = String(body?.gender ?? "");
        const normalizedAge = Number.parseInt(String(body?.age ?? ""), 10);

        const details: Array<{ field: string; message: string }> = [];
        if (!normalizedName || normalizedName.length < 2) {
            details.push({ field: "name", message: "Name must be at least 2 characters" });
        }
        if (!Number.isFinite(normalizedAge) || normalizedAge < 0 || normalizedAge > 150) {
            details.push({ field: "age", message: "Age must be between 0 and 150" });
        }
        if (!["Male", "Female", "Other"].includes(normalizedGender)) {
            details.push({ field: "gender", message: "Gender must be Male, Female, or Other" });
        }
        if (!rawPhone) {
            details.push({ field: "phone", message: "Phone number is required" });
        } else if (!normalizedPhone) {
            details.push({
                field: "phone",
                message: "Use a valid mobile number (for India: +91XXXXXXXXXX or 10 digits starting with 6-9)",
            });
        }
        if (normalizedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
            details.push({ field: "email", message: "Enter a valid email address" });
        }

        if (details.length > 0) {
            console.warn("[patients.create] validation failed", {
                requestId,
                bodyKeys: Object.keys(body || {}),
                details,
            });
            return NextResponse.json(
                { error: "Validation failed", details, requestId },
                { status: 400 }
            );
        }

        const patient = await patientService.create({
            name: normalizedName,
            age: normalizedAge,
            gender: normalizedGender,
            phone: normalizedPhone as string,
            email: normalizedEmail,
            address: body?.address ? String(body.address) : undefined,
            notes: normalizedNotes,
            bloodGroup: body?.bloodGroup ? String(body.bloodGroup) : undefined,
            allergies: Array.isArray(body?.allergies)
                ? body.allergies.filter((x: any) => typeof x === "string" && x.trim().length > 0)
                : [],
            emergencyContact: body?.emergencyContact && typeof body.emergencyContact === "object"
                ? body.emergencyContact
                : undefined,
            insuranceInfo: body?.insuranceInfo && typeof body.insuranceInfo === "object"
                ? body.insuranceInfo
                : undefined,
        });

        // Create audit log
        try {
            await db.auditLog.create({
                data: {
                    userId: authResult.user.id,
                    action: "CREATE",
                    entityType: "Patient",
                    entityId: patient.id,
                    changes: {
                        after: {
                            name: patient.name,
                            phone: patient.phone,
                            age: patient.age
                        }
                    },
                    ipAddress: getClientIp(request),
                    userAgent: getUserAgent(request)
                }
            });
        } catch (auditError) {
            console.warn("[patients.create] audit log failed", {
                requestId,
                patientId: patient.id,
                error: serializeError(auditError),
            });
        }

        return NextResponse.json(patient, { status: 201 });
    } catch (error: any) {
        console.error("[patients.create] error", {
            requestId,
            error: serializeError(error),
        });

        // Handle duplicate phone number
        if (error.code === 'P2002' && error.meta?.target?.includes('phone')) {
            return NextResponse.json(
                { error: "A patient with this phone number already exists", requestId },
                { status: 409 }
            );
        }

        return NextResponse.json(
            { error: "Failed to create patient", requestId },
            { status: 500 }
        );
    }
}
