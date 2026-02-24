import { NextRequest, NextResponse } from "next/server";
import { patientService } from "@/services/patient-service";
import { requireAnyPermission, getClientIp, getUserAgent } from "@/lib/rbac";
import db from "@/lib/db";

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
        console.error("Get patient error:", error);
        return NextResponse.json(
            { error: "Failed to fetch patient" },
            { status: 500 }
        );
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

        const updatedPatient = await patientService.update(id, body);

        // Create audit log
        await db.auditLog.create({
            data: {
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
        console.error("Update patient error:", error);

        // Handle duplicate phone number
        if (error.code === 'P2002' && error.meta?.target?.includes('phone')) {
            return NextResponse.json(
                { error: "A patient with this phone number already exists" },
                { status: 409 }
            );
        }

        return NextResponse.json(
            { error: "Failed to update patient" },
            { status: 500 }
        );
    }
}
