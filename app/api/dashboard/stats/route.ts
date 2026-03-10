import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/rbac";
import { billingService } from "@/services/billing-service";
import { patientService } from "@/services/patient-service";
import db from "@/lib/db";
import {
    DASHBOARD_RESPONSE_CACHE_TTL_MS,
    dashboardResponseCache,
} from "@/lib/route-response-caches";
import { respondToRouteError } from "@/lib/route-error";
import { withMemoryResponseCache } from "@/lib/server-response-cache";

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
        const stats = await withMemoryResponseCache(
            dashboardResponseCache,
            cacheKey,
            DASHBOARD_RESPONSE_CACHE_TTL_MS,
            async () => {
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                const tomorrow = new Date(today);
                tomorrow.setDate(tomorrow.getDate() + 1);

                const commonStatsPromise = Promise.all([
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

                const queueSizePromise =
                    userRole === "doctor"
                        ? db.appointment.count({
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
                        })
                        : Promise.resolve(0);

                const nextPatientPromise =
                    userRole === "doctor"
                        ? db.appointment.findMany({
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
                        }).then((queueAppointments) => {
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

                            if (!nextAppointment) {
                                return null;
                            }

                            return {
                                patientId: nextAppointment.patientId,
                                appointmentId: nextAppointment.id,
                                name: nextAppointment.patient.name,
                                time: nextAppointment.time,
                                status: nextAppointment.status,
                            };
                        })
                        : Promise.resolve(null);

                const todayAppointmentRowsPromise = db.appointment.findMany({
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

                const recentAppointmentsPromise = db.appointment.findMany({
                    where: userRole === "doctor" ? { doctorId: authResult.user.id } : undefined,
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

                const recentBillsPromise = db.bill.findMany({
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

                const [
                    [totalRevenue, totalPatients, pendingBills, todayAppointments],
                    queueSize,
                    nextPatient,
                    todayAppointmentRows,
                    recentAppointments,
                    recentBills,
                ] = await Promise.all([
                    commonStatsPromise,
                    queueSizePromise,
                    nextPatientPromise,
                    todayAppointmentRowsPromise,
                    recentAppointmentsPromise,
                    recentBillsPromise,
                ]);

                const recentActivity = [
                    ...recentAppointments.map((apt) => ({
                        type: "appointment",
                        id: apt.id,
                        description: `${apt.patient.name} - ${apt.type}`,
                        status: apt.status,
                        date: apt.updatedAt,
                    })),
                    ...recentBills.map((bill) => ({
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

                const payload: DashboardStatsPayload = {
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

                return payload;
            }
        ) as DashboardStatsPayload;

        return NextResponse.json(stats);
    } catch (error) {
        return respondToRouteError(error, {
            context: "Get dashboard stats error",
            fallbackMessage: "Failed to fetch dashboard statistics",
        });
    }
}
