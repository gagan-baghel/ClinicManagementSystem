import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/rbac";
import { billingService } from "@/services/billing-service";
import { patientService } from "@/services/patient-service";
import db from "@/lib/db";

type DashboardStatsPayload = {
    totalRevenue: number;
    totalPatients: number;
    pendingBills: number;
    todayAppointments: number;
    queueSize: number;
    nextPatient: {
        patientId: string;
        appointmentId: string;
        name: string;
        time: string;
        status: string;
    } | null;
    recentActivity: Array<{
        type: string;
        id: string;
        description: string;
        status: string;
        amount?: number;
        date: Date;
    }>;
    todayAppointmentList: Array<{
        id: string;
        patientName: string;
        doctorName: string;
        time: string;
        reason: string;
        status: string;
        arrivedAt?: Date | null;
        checkInTime?: Date | null;
        startedAt?: Date | null;
        completedAt?: Date | null;
    }>;
};

const DASHBOARD_CACHE_TTL_MS = 5000;
const dashboardCache = new Map<string, { expiresAt: number; payload: DashboardStatsPayload }>();

export async function GET(request: NextRequest) {
    // Dashboard is accessible to all authenticated users
    const authResult = await requireAuth(request);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const userRole = authResult.user.role;
        const clinicId = authResult.user.clinicId || "clinic_1";
        const cacheKey = `${clinicId}:${authResult.user.id}:${userRole}`;
        const cached = dashboardCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
            return NextResponse.json(cached.payload);
        }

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
                    ...(userRole === "doctor" ? { doctorId: authResult.user.id } : {}),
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
                        in: ["Arrived", "InQueue", "InProgress", "OnHold"],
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
                        in: ["Arrived", "InQueue", "OnHold"],
                    },
                },
                include: {
                    patient: {
                        select: {
                            id: true,
                            name: true,
                        },
                    },
                },
                orderBy: [{ checkInTime: "asc" }, { date: "asc" }],
                take: 20,
            });

            const statusWeight: Record<string, number> = {
                InQueue: 0,
                Arrived: 1,
                OnHold: 2,
            };

            const nextAppointment = queueAppointments
                .sort((a, b) => {
                    const weightA = statusWeight[a.status] ?? 99;
                    const weightB = statusWeight[b.status] ?? 99;
                    if (weightA !== weightB) return weightA - weightB;
                    const timeA = a.checkInTime ? new Date(a.checkInTime).getTime() : a.arrivedAt ? new Date(a.arrivedAt).getTime() : new Date(a.date).getTime();
                    const timeB = b.checkInTime ? new Date(b.checkInTime).getTime() : b.arrivedAt ? new Date(b.arrivedAt).getTime() : new Date(b.date).getTime();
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

        const todayAppointmentRows = await db.appointment.findMany({
            where: {
                date: {
                    gte: today,
                    lt: tomorrow,
                },
                ...(userRole === "doctor" ? { doctorId: authResult.user.id } : {}),
            },
            select: {
                id: true,
                time: true,
                reason: true,
                type: true,
                status: true,
                arrivedAt: true,
                checkInTime: true,
                startedAt: true,
                completedAt: true,
                patient: {
                    select: {
                        name: true,
                    },
                },
                doctor: {
                    select: {
                        name: true,
                    },
                },
            },
            orderBy: [{ date: "asc" }, { time: "asc" }],
            take: 40,
        });

        // Get recent activity (last 5 appointments or bills)
        const recentAppointments = await db.appointment.findMany({
            where: userRole === 'doctor' ? { doctorId: authResult.user.id } : undefined,
            select: {
                id: true,
                type: true,
                status: true,
                updatedAt: true,
                patient: {
                    select: {
                        name: true,
                    },
                },
            },
            orderBy: { updatedAt: "desc" },
            take: 5,
        });

        const recentBills = await db.bill.findMany({
            select: {
                id: true,
                status: true,
                totalAmount: true,
                date: true,
                patient: {
                    select: {
                        name: true,
                    },
                },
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
            todayAppointmentList: todayAppointmentRows.map((apt) => ({
                id: apt.id,
                patientName: apt.patient?.name || "Unknown",
                doctorName: apt.doctor?.name || "Doctor",
                time: apt.time || "--:--",
                reason: apt.reason || apt.type || "Consultation",
                status: apt.status,
                arrivedAt: apt.arrivedAt || null,
                checkInTime: apt.checkInTime || null,
                startedAt: apt.startedAt || null,
                completedAt: apt.completedAt || null,
            })),
        };

        dashboardCache.set(cacheKey, {
            expiresAt: Date.now() + DASHBOARD_CACHE_TTL_MS,
            payload: stats,
        });

        return NextResponse.json(stats);
    } catch (error) {
        console.error("Get dashboard stats error:", error);
        return NextResponse.json(
            { error: "Failed to fetch dashboard statistics" },
            { status: 500 }
        );
    }
}
