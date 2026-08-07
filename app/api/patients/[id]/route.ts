import { NextRequest, NextResponse } from "next/server";
import { patientService } from "@/services/patient-service";
import { requireAnyPermission, getClientIp, getUserAgent } from "@/lib/rbac";
import db from "@/lib/db";
import { normalizeIndianPhone } from "@/lib/india";
import { respondToRouteError } from "@/lib/route-error";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(
    request: NextRequest,
    { params }: RouteContext
) {
    const authResult = await requireAnyPermission(request, ["patients:read"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { id } = await params;
        const patient = await patientService.getById(id);

        if (!patient) {
            return NextResponse.json(
                { error: "Patient not found" },
                { status: 404 }
            );
        }

        return NextResponse.json(patient);
    } catch (error) {
        return respondToRouteError(error, {
            context: "Get patient error",
            fallbackMessage: "Failed to fetch patient",
        });
    }
}

export async function PATCH(
    request: NextRequest,
    { params }: RouteContext
) {
    const authResult = await requireAnyPermission(request, ["patients:write"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { id } = await params;
        const body = await request.json();

        // Get existing patient for audit log
        const existingPatient = await patientService.getById(id);
        if (!existingPatient) {
            return NextResponse.json(
                { error: "Patient not found" },
                { status: 404 }
            );
        }

        const updatePayload: Record<string, any> = {};
        const details: Array<{ field: string; message: string }> = [];

        if (body.name !== undefined) {
            const normalizedName = String(body.name).trim();
            if (normalizedName.length < 2) {
                details.push({ field: "name", message: "Name must be at least 2 characters" });
            } else {
                updatePayload.name = normalizedName;
            }
        }

        if (body.age !== undefined) {
            const parsedAge = Number.parseInt(String(body.age), 10);
            if (!Number.isFinite(parsedAge) || parsedAge < 0 || parsedAge > 150) {
                details.push({ field: "age", message: "Age must be between 0 and 150" });
            } else {
                updatePayload.age = parsedAge;
            }
        }

        if (body.gender !== undefined) {
            const normalizedGender = String(body.gender);
            if (!["Male", "Female", "Other"].includes(normalizedGender)) {
                details.push({ field: "gender", message: "Gender must be Male, Female, or Other" });
            } else {
                updatePayload.gender = normalizedGender;
            }
        }

        if (body.phone !== undefined) {
            const normalizedPhone = normalizeIndianPhone(String(body.phone));
            if (!normalizedPhone) {
                details.push({
                    field: "phone",
                    message: "Use a valid mobile number (for India: +91XXXXXXXXXX or 10 digits starting with 6-9)",
                });
            } else {
                updatePayload.phone = normalizedPhone;
            }
        }
        if (body.email !== undefined) {
            const normalizedEmail = String(body.email || "").trim().toLowerCase();
            if (normalizedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
                details.push({ field: "email", message: "Enter a valid email address" });
            } else {
                updatePayload.email = normalizedEmail || null;
            }
        }

        if (body.address !== undefined) updatePayload.address = body.address;
        if (body.notes !== undefined) updatePayload.notes = body.notes;
        if (body.bloodGroup !== undefined) updatePayload.bloodGroup = body.bloodGroup;
        if (body.status !== undefined) updatePayload.status = body.status;
        if (body.allergies !== undefined) updatePayload.allergies = body.allergies;
        if (body.emergencyContact !== undefined) updatePayload.emergencyContact = body.emergencyContact;
        if (body.insuranceInfo !== undefined) updatePayload.insuranceInfo = body.insuranceInfo;

        if (details.length > 0) {
            return NextResponse.json(
                { error: "Validation failed", details },
                { status: 400 }
            );
        }

        const updatedPatient = await patientService.update(id, updatePayload);

        // Create audit log
        await db.auditLog.create({
            data: {
                clinicId: authResult.user.clinicId,
                userId: authResult.user.id,
                action: "UPDATE",
                entityType: "Patient",
                entityId: updatedPatient.id,
                changes: {
                    before: {
                        name: existingPatient.name,
                        phone: existingPatient.phone,
                        age: existingPatient.age,
                        status: existingPatient.status
                    },
                    after: {
                        name: updatedPatient.name,
                        phone: updatedPatient.phone,
                        age: updatedPatient.age,
                        status: updatedPatient.status
                    }
                },
                ipAddress: getClientIp(request),
                userAgent: getUserAgent(request)
            }
        });

        return NextResponse.json(updatedPatient);
    } catch (error: any) {
        return respondToRouteError(error, {
            context: "Update patient error",
            fallbackMessage: "Failed to update patient",
            rules: [
                {
                    status: 409,
                    codes: ["P2002"],
                    includes: ["phone"],
                    message: "A patient with this phone number already exists",
                },
            ],
        });
    }
}
