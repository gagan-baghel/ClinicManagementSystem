import { NextRequest, NextResponse } from "next/server";
import { getClientIp, getUserAgent, requireAnyPermission, requirePermission } from "@/lib/rbac";
import { prescriptionService } from "@/services/prescription-service";
import db from "@/lib/db";
import { respondToRouteError } from "@/lib/route-error";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
    const authResult = await requireAnyPermission(request, ["prescriptions:read"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { id } = await params;
        const prescription = await prescriptionService.getById(id);

        if (!prescription) {
            return NextResponse.json(
                { error: "Prescription not found" },
                { status: 404 }
            );
        }

        return NextResponse.json(prescription);
    } catch (error) {
        return respondToRouteError(error, {
            context: "Get prescription error",
            fallbackMessage: "Failed to fetch prescription",
        });
    }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
    const authResult = await requirePermission(request, "prescriptions:write");
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { id } = await params;
        const existing = await prescriptionService.getById(id);
        if (!existing) {
            return NextResponse.json(
                { error: "Prescription not found" },
                { status: 404 }
            );
        }

        if (authResult.user.role === "doctor" && existing.doctorId !== authResult.user.id) {
            return NextResponse.json(
                { error: "Doctor can only edit their own prescriptions." },
                { status: 403 }
            );
        }

        const body = await request.json();
        const diagnosis = String(body?.diagnosis || "").trim();
        const instructions =
            body?.instructions === undefined ? undefined : String(body.instructions || "").trim() || null;
        const pharmacyNotes =
            body?.pharmacyNotes === undefined ? undefined : String(body.pharmacyNotes || "").trim() || null;
        const chiefComplaint =
            body?.chiefComplaint === undefined ? undefined : String(body.chiefComplaint || "").trim() || undefined;
        const followUpDateRaw =
            body?.followUpDate === undefined ? undefined : String(body.followUpDate || "").trim();
        const itemsRaw = body?.items;

        if (!diagnosis) {
            return NextResponse.json(
                { error: "Diagnosis is required" },
                { status: 400 }
            );
        }

        let normalizedItems: { medicine: string; dosage: string; frequency: string; duration: string }[] | undefined;
        if (itemsRaw !== undefined) {
            if (!Array.isArray(itemsRaw) || itemsRaw.length === 0) {
                return NextResponse.json(
                    { error: "Prescription must contain at least one medicine" },
                    { status: 400 }
                );
            }

            normalizedItems = itemsRaw.map((item: any) => ({
                medicine: String(item?.medicine || "").trim(),
                dosage: String(item?.dosage || "").trim(),
                frequency: String(item?.frequency || "").trim(),
                duration: String(item?.duration || "").trim(),
            }));

            const hasInvalidItem = normalizedItems.some(
                (item) => !item.medicine || !item.dosage || !item.frequency || !item.duration
            );
            if (hasInvalidItem) {
                return NextResponse.json(
                    { error: "Each medicine item requires medicine, dosage, frequency, and duration" },
                    { status: 400 }
                );
            }
        }

        const followUpDate =
            followUpDateRaw === undefined
                ? undefined
                : followUpDateRaw
                    ? new Date(followUpDateRaw)
                    : null;
        if (followUpDate instanceof Date && Number.isNaN(followUpDate.getTime())) {
            return NextResponse.json(
                { error: "Invalid follow-up date" },
                { status: 400 }
            );
        }

        const updated = await prescriptionService.update(id, {
            diagnosis,
            instructions,
            pharmacyNotes,
            chiefComplaint,
            followUpDate: followUpDate === undefined ? undefined : followUpDate,
            items: normalizedItems,
        });

        await db.auditLog.create({
            data: {
                clinicId: authResult.user.clinicId,
                userId: authResult.user.id,
                action: "UPDATE",
                entityType: "Prescription",
                entityId: updated.id,
                changes: {
                    before: {
                        diagnosis: existing.diagnosis,
                        followUpDate: existing.followUpDate,
                    },
                    after: {
                        diagnosis: updated.diagnosis,
                        followUpDate: updated.followUpDate,
                    },
                },
                ipAddress: getClientIp(request),
                userAgent: getUserAgent(request),
            },
        });

        return NextResponse.json(updated);
    } catch (error) {
        return respondToRouteError(error, {
            context: "Update prescription error",
            fallbackMessage: "Failed to update prescription",
        });
    }
}
