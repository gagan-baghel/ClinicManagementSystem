import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/rbac";
import { billingService } from "@/services/billing-service";
import { patientService } from "@/services/patient-service";
import { appointmentService } from "@/services/appointment-service";
import db from "@/lib/db";

export async function GET(request: NextRequest) {
    // Dashboard is accessible to all authenticated users
    const authResult = await requireAuth(request);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const userRole = authResult.user.role;

        // Get today's date range
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        // Common stats for all roles
        const [
            totalRevenue,
            totalPatients,
            pendingBills,
            todayAppointments
        ] = await Promise.all([
            billingService.getTotalRevenue(),
            patientService.getCount("Active"),
            billingService.getPendingCount(),
            db.appointment.count({
                where: {
                    date: {
                        gte: today,
                        lt: tomorrow,
                    },
                },
            }),
        ]);

        // Get queue size for doctors
        let queueSize = 0;
        if (userRole === 'doctor') {
            queueSize = await db.appointment.count({
                where: {
                    doctorId: authResult.user.id,
                    date: {
                        gte: today,
                        lt: tomorrow,
                    },
                    status: {
                        in: ["Scheduled", "Arrived", "InQueue", "InProgress", "OnHold"],
                    },
                },
            });
        }

        // Get next patient for doctors
        let nextPatient = null;
        if (userRole === 'doctor') {
            const queueAppointments = await db.appointment.findMany({
                where: {
                    doctorId: authResult.user.id,
                    date: {
                        gte: today,
                        lt: tomorrow,
                    },
                    status: {
                        in: ["Scheduled", "Arrived", "InQueue", "OnHold"],
                    },
                },
                include: {
                    patient: true,
                },
                orderBy: [{ checkInTime: "asc" }, { date: "asc" }],
                take: 20,
            });

            const statusWeight: Record<string, number> = {
                InQueue: 0,
                Arrived: 1,
                OnHold: 2,
                Scheduled: 3,
            };

            const nextAppointment = queueAppointments
                .sort((a, b) => {
                    const weightA = statusWeight[a.status] ?? 99;
                    const weightB = statusWeight[b.status] ?? 99;
                    if (weightA !== weightB) return weightA - weightB;
                    const timeA = a.checkInTime ? new Date(a.checkInTime).getTime() : new Date(a.date).getTime();
                    const timeB = b.checkInTime ? new Date(b.checkInTime).getTime() : new Date(b.date).getTime();
                    return timeA - timeB;
                })[0];

            if (nextAppointment) {
                nextPatient = {
                    patientId: nextAppointment.patientId,
                    appointmentId: nextAppointment.id,
                    name: nextAppointment.patient.name,
                    time: nextAppointment.time,
                    status: nextAppointment.status,
                };
            }
        }

        // Get recent activity (last 5 appointments or bills)
        const recentAppointments = await db.appointment.findMany({
            where: userRole === 'doctor' ? { doctorId: authResult.user.id } : undefined,
            include: {
                patient: true,
            },
            orderBy: { updatedAt: "desc" },
            take: 5,
        });

        const recentBills = await db.bill.findMany({
            include: {
                patient: true,
            },
            orderBy: { date: "desc" },
            take: 5,
        });

        // Combine and sort recent activity
        const recentActivity = [
            ...recentAppointments.map(apt => ({
                type: "appointment",
                id: apt.id,
                description: `${apt.patient.name} - ${apt.type}`,
                status: apt.status,
                date: apt.updatedAt,
            })),
            ...recentBills.map(bill => ({
                type: "bill",
                id: bill.id,
                description: `Bill for ${bill.patient.name}`,
                status: bill.status,
                amount: bill.totalAmount,
                date: bill.date,
            })),
        ]
            .sort((a, b) => b.date.getTime() - a.date.getTime())
            .slice(0, 5);

        const stats = {
            totalRevenue,
            totalPatients,
            pendingBills,
            todayAppointments,
            queueSize,
            nextPatient,
            recentActivity,
        };

        return NextResponse.json(stats);
    } catch (error) {
        console.error("Get dashboard stats error:", error);
        return NextResponse.json(
            { error: "Failed to fetch dashboard statistics" },
            { status: 500 }
        );
    }
}
