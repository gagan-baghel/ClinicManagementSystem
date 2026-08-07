import { NextRequest, NextResponse } from "next/server";
import { patientService } from "@/services/patient-service";
import { requireAnyPermission, validateRequestBody, getClientIp, getUserAgent } from "@/lib/rbac";
import db from "@/lib/db";
import { createPatientSchema, type CreatePatientInput } from "@/lib/validation";
import { normalizeIndianPhone } from "@/lib/india";
import { respondToRouteError } from "@/lib/route-error";

const MAX_PAGE_LIMIT = 100;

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

        const filter = { status, search };
        const pagination = {
            page: Math.max(1, page ? parseInt(page, 10) : 1),
            limit: Math.min(MAX_PAGE_LIMIT, Math.max(1, limit ? parseInt(limit, 10) : 50)),
        };

        const patients = await patientService.getAll(filter, pagination);
        return NextResponse.json(patients);
    } catch (error) {
        return respondToRouteError(error, {
            context: `[patients.get] ${requestId}`,
            fallbackMessage: "Failed to fetch patients",
            extraPayload: { requestId },
        });
    }
}

export async function POST(request: NextRequest) {
    const requestId = request.headers.get("x-request-id") || "unknown";
    const authResult = await requireAnyPermission(request, ["patients:write"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    // Use Zod for single-source-of-truth validation
    const validation = await validateRequestBody<CreatePatientInput>(request, createPatientSchema);
    if (!validation.success) {
        return validation.response;
    }

    try {
        const data = validation.data;

        // Normalize phone for Indian format
        const normalizedPhone = normalizeIndianPhone(data.phone);
        if (!normalizedPhone) {
            return NextResponse.json(
                {
                    error: "Validation failed",
                    details: [{
                        field: "phone",
                        message: "Use a valid mobile number (for India: +91XXXXXXXXXX or 10 digits starting with 6-9)",
                    }],
                    requestId,
                },
                { status: 400 }
            );
        }

        const patient = await patientService.create({
            ...data,
            clinicId: authResult.user.clinicId,
            phone: normalizedPhone,
        });

        // Create audit log (non-blocking — failure should not break the response)
        db.auditLog.create({
            data: {
                clinicId: authResult.user.clinicId,
                userId: authResult.user.id,
                action: "CREATE",
                entityType: "Patient",
                entityId: patient.id,
                changes: {
                    after: {
                        name: patient.name,
                        phone: patient.phone,
                        age: patient.age,
                    },
                },
                ipAddress: getClientIp(request),
                userAgent: getUserAgent(request),
            },
        }).catch((auditError: unknown) => {
            console.warn("[patients.create] audit log failed", {
                requestId,
                patientId: patient.id,
                error: auditError instanceof Error ? auditError.message : String(auditError),
            });
        });

        return NextResponse.json(patient, { status: 201 });
    } catch (error: unknown) {
        return respondToRouteError(error, {
            context: `[patients.create] ${requestId}`,
            fallbackMessage: "Failed to create patient",
            extraPayload: { requestId },
            rules: [
                {
                    status: 409,
                    codes: ["P2002"],
                    message: "A patient with this phone number already exists",
                },
            ],
        });
    }
}
