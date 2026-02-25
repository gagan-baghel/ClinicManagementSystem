"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  Calendar,
  CalendarPlus2,
  Clock,
  DollarSign,
  FileText,
  Receipt,
  Stethoscope,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { useApi } from "@/hooks/use-api";
import { DashboardSkeleton } from "@/components/shared/loading-skeleton";
import { ErrorDisplay } from "@/components/shared/error-boundary";
import { formatCurrency, formatDateForDisplay } from "@/lib/utils";

interface DashboardOverviewProps {
  user: {
    id: string;
    name: string;
    role: string;
  };
}

interface DashboardStats {
  totalRevenue: number;
  totalPatients: number;
  pendingBills: number;
  todayAppointments: number;
  queueSize?: number;
  nextPatient?: {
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
    date: string;
  }>;
}

interface MobileAppointment {
  id: string;
  patientName: string;
  doctorName: string;
  time: string;
  reason: string;
  status: string;
  checkInTime?: string;
}

const activeStatuses = ["Scheduled", "Arrived", "InQueue", "InProgress", "OnHold"];

export function DashboardOverview({ user }: DashboardOverviewProps) {
  const router = useRouter();
  const fetcher = useCallback(() => api.dashboard.getStats<DashboardStats>(), []);
  const { data: stats, error, isLoading, refetch } = useApi<DashboardStats>(fetcher, {
    enabled: true,
    refetchInterval: 30000,
  });

  const [appointments, setAppointments] = useState<MobileAppointment[]>([]);
  const [loadingAppointments, setLoadingAppointments] = useState(true);
  const today = useMemo(() => new Date().toISOString().split("T")[0], []);

  const loadAppointments = useCallback(async () => {
    setLoadingAppointments(true);
    const response = await api.appointments.getAll({
      date: today,
      limit: 40,
      doctorId: user.role === "doctor" ? user.id : undefined,
    });

    if (!response.error && Array.isArray(response.data)) {
      const mapped = response.data.map((apt: any) => ({
        id: apt.id,
        patientName: apt.patient?.name || "Unknown",
        doctorName: apt.doctor?.name || "Doctor",
        time: apt.time || "--:--",
        reason: apt.reason || apt.type || "Consultation",
        status: apt.status,
        checkInTime: apt.checkInTime || undefined,
      }));

      const statusWeight: Record<string, number> = {
        InProgress: 0,
        InQueue: 1,
        Arrived: 2,
        OnHold: 3,
        Scheduled: 4,
        Completed: 5,
        NoShow: 6,
        Cancelled: 7,
      };

      mapped.sort((a, b) => {
        const wA = statusWeight[a.status] ?? 99;
        const wB = statusWeight[b.status] ?? 99;
        if (wA !== wB) return wA - wB;
        return a.time.localeCompare(b.time);
      });

      setAppointments(mapped);
    } else {
      setAppointments([]);
    }
    setLoadingAppointments(false);
  }, [today, user.id, user.role]);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  if (isLoading && !stats) return <DashboardSkeleton />;
  if (error && !stats) {
    return (
      <div className="p-6">
        <ErrorDisplay error={error} onRetry={refetch} />
      </div>
    );
  }
  if (!stats) return null;

  const isDoctor = user.role === "doctor";
  const isReceptionist = user.role === "receptionist";
  const waiting = appointments.filter((a) => a.status === "InQueue" || a.status === "Arrived" || a.status === "OnHold");
  const active = appointments.filter((a) => activeStatuses.includes(a.status));
  const completed = appointments.filter((a) => a.status === "Completed");

  const mobileRoleLabel = isReceptionist ? "Front Desk" : isDoctor ? user.name : "MedAdmin";
  const mobileRoleSub = isReceptionist ? "Welcome back" : isDoctor ? "On duty" : "Hospital Analytics";

  const quickActions = isReceptionist
    ? [
      { label: "Register\nPatient", href: "/add-patient", icon: UserPlus, tone: "bg-blue-500" },
      { label: "Book\nAppt.", href: "/appointments", icon: CalendarPlus2, tone: "bg-slate-700" },
      { label: "Emergency\nEntry", href: "/appointments", icon: AlertTriangle, tone: "bg-rose-500" },
    ]
    : isDoctor
      ? [
        { label: "Queue", href: "/queue", icon: Clock, tone: "bg-blue-500" },
        { label: "Patients", href: "/patients", icon: Users, tone: "bg-teal-600" },
        { label: "Prescriptions", href: "/prescriptions", icon: FileText, tone: "bg-violet-600" },
      ]
      : [
        { label: "Patients", href: "/patients", icon: Users, tone: "bg-blue-500" },
        { label: "Reports", href: "/reports", icon: TrendingUp, tone: "bg-indigo-600" },
        { label: "Billing", href: "/billing", icon: Receipt, tone: "bg-emerald-600" },
      ];

  const topCards = [
    {
      title: isReceptionist ? "WAITING" : isDoctor ? "TOTAL" : "PATIENTS",
      value: isReceptionist ? waiting.length : isDoctor ? stats.todayAppointments : stats.totalPatients,
      meta: isReceptionist ? `+${Math.max(0, waiting.length - completed.length)} now` : isDoctor ? `${completed.length} done` : `${active.length} active`,
      className: "border-blue-500/45 bg-blue-500/20 text-blue-200",
    },
    {
      title: isReceptionist ? "TODAY" : isDoctor ? "DONE" : "REVENUE",
      value: isReceptionist ? stats.todayAppointments : isDoctor ? completed.length : formatCurrency(stats.totalRevenue),
      meta: isReceptionist ? `${completed.length} done` : isDoctor ? "Consultations" : "Collected",
      className: "border-emerald-500/45 bg-emerald-500/20 text-emerald-200",
    },
    {
      title: isReceptionist ? "PENDING" : isDoctor ? "PENDING" : "PENDING",
      value: isReceptionist ? stats.pendingBills : isDoctor ? active.length : stats.pendingBills,
      meta: isReceptionist ? formatCurrency(stats.totalRevenue) : isDoctor ? "In queue" : "Bills to resolve",
      className: "border-amber-500/45 bg-amber-500/20 text-amber-100",
    },
  ];

  return (
    <div className="space-y-6">
      <section className="md:hidden">
        <div className="relative overflow-hidden rounded-[28px] border border-blue-400/25 bg-[linear-gradient(160deg,#061426,#0a1d34)] p-4 text-slate-100 shadow-[0_22px_60px_-30px_rgba(1,18,48,0.9)]">
          <div className="pointer-events-none absolute -top-24 right-0 h-44 w-44 rounded-full bg-blue-400/15 blur-3xl" />
          <div className="relative space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-blue-500/25 p-2.5">
                  <Stethoscope className="h-5 w-5 text-blue-300" />
                </div>
                <div>
                  <p className="text-sm text-slate-300">{mobileRoleSub}</p>
                  <h2 className="text-3xl font-bold leading-none text-white">{mobileRoleLabel}</h2>
                </div>
              </div>
              <button className="rounded-full bg-slate-200/10 p-2.5 text-slate-200">
                <Bell className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {topCards.map((card) => (
                <div key={card.title} className={`rounded-2xl border p-3 ${card.className}`}>
                  <p className="text-[11px] font-semibold tracking-[0.14em]">{card.title}</p>
                  <p className="mt-2 text-3xl font-bold text-white">{card.value}</p>
                  <p className="mt-1 text-xs opacity-90">{card.meta}</p>
                </div>
              ))}
            </div>

            <div>
              <h3 className="text-3xl font-semibold text-white">Quick Actions</h3>
              <div className="mt-3 grid grid-cols-3 gap-2.5">
                {quickActions.map((action) => (
                  <Link
                    key={action.label}
                    href={action.href}
                    className={`flex min-h-[96px] flex-col items-center justify-center gap-2 rounded-2xl px-2 text-center text-sm font-semibold text-white ${action.tone}`}
                  >
                    <action.icon className="h-5 w-5" />
                    <span className="whitespace-pre-line leading-tight">{action.label}</span>
                  </Link>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-3xl font-semibold text-white">
                  {isDoctor ? "Appointment Queue" : "Waiting Room"}
                </h3>
                <span className="rounded-full bg-blue-600/30 px-3 py-1 text-xs text-blue-200">
                  Active: {active.length}
                </span>
              </div>
              {loadingAppointments ? (
                <div className="rounded-2xl border border-blue-800/60 bg-blue-950/55 p-4 text-sm text-slate-300">
                  Loading queue...
                </div>
              ) : waiting.length === 0 ? (
                <div className="rounded-2xl border border-blue-800/60 bg-blue-950/55 p-4 text-sm text-slate-300">
                  No waiting patients right now.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {waiting.slice(0, 3).map((item) => (
                    <div key={item.id} className="rounded-2xl border border-blue-900/80 bg-blue-950/60 px-3 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-lg font-semibold text-white">{item.patientName}</p>
                          <p className="text-sm text-slate-300">
                            {isDoctor ? item.reason : `Dr. ${item.doctorName}`}
                          </p>
                        </div>
                        <span className="rounded-full bg-slate-700/60 px-2.5 py-1 text-xs text-slate-200">
                          {item.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-3xl font-semibold text-white">Today's Arrivals</h3>
              <div className="mt-2 rounded-2xl border border-blue-900/70 bg-blue-950/60">
                {appointments.slice(0, 4).map((item, index) => (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-3 px-3 py-3 ${index > 0 ? "border-t border-blue-900/65" : ""}`}
                  >
                    <div className="min-w-0">
                      <p className="text-base font-semibold text-slate-100">{item.patientName}</p>
                      <p className="truncate text-sm text-slate-300">{item.time} · {item.reason}</p>
                    </div>
                    <Button
                      size="sm"
                      variant={item.status === "Completed" ? "secondary" : "default"}
                      className="h-8 rounded-full px-3 text-xs"
                      onClick={() => router.push("/appointments")}
                    >
                      {item.status === "Completed" ? "Done" : "Check In"}
                    </Button>
                  </div>
                ))}
                {appointments.length === 0 ? (
                  <div className="px-3 py-4 text-sm text-slate-300">No arrivals yet.</div>
                ) : null}
              </div>
            </div>

            {stats.pendingBills > 0 ? (
              <div>
                <h3 className="flex items-center gap-2 text-3xl font-semibold text-white">
                  <AlertTriangle className="h-5 w-5 text-amber-300" />
                  Payment Alerts
                </h3>
                <div className="mt-2 rounded-2xl border border-amber-500/45 bg-amber-500/10 p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-base font-semibold text-slate-100">Billing clearance required</p>
                    <Link href="/billing" className="text-sm font-semibold text-blue-300 underline">
                      Resolve
                    </Link>
                  </div>
                  <p className="mt-2 text-sm text-slate-300">
                    {stats.pendingBills} pending bills and {formatCurrency(stats.totalRevenue)} tracked for collections.
                  </p>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <section className="hidden space-y-6 md:block">
        <section className="med-shell overflow-hidden p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary/80 dark:text-blue-200/85">Operations Console</p>
              <h2 className="mt-1 text-3xl font-bold text-foreground">Hello, {user.name}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {formatDateForDisplay(new Date().toISOString())} · Real-time clinic flow for {user.role}
              </p>
            </div>
            <div className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-primary dark:border-blue-400/30 dark:bg-blue-500/10 dark:text-blue-100">
              <div className="font-semibold">System status</div>
              <div className="mt-1 flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                Live and synchronized
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[
            {
              title: "Total Revenue",
              value: formatCurrency(stats.totalRevenue),
              note: "Collected payments",
              icon: DollarSign,
            },
            {
              title: "Total Patients",
              value: String(stats.totalPatients),
              note: "Active patient records",
              icon: Users,
            },
            {
              title: "Pending Bills",
              value: String(stats.pendingBills),
              note: "Follow-up required",
              icon: FileText,
            },
            {
              title: isDoctor ? "Queue Size" : "Today's Appointments",
              value: String(isDoctor ? stats.queueSize || 0 : stats.todayAppointments),
              note: "Current operational load",
              icon: Calendar,
            },
          ].map((card) => (
            <Card key={card.title} className="border-border/70 bg-card/90 shadow-sm backdrop-blur dark:border-slate-700/70 dark:bg-slate-950/70">
              <CardHeader className="pb-2">
                <CardDescription className="font-medium text-muted-foreground">{card.title}</CardDescription>
                <CardTitle className="text-2xl font-bold text-foreground">{card.value}</CardTitle>
              </CardHeader>
              <CardContent className="flex items-center justify-between pt-0">
                <p className="text-xs text-muted-foreground">{card.note}</p>
                <div className="rounded-md bg-primary/10 p-2 text-primary">
                  <card.icon className="h-4 w-4" />
                </div>
              </CardContent>
            </Card>
          ))}
        </section>

        <section className="grid gap-6 xl:grid-cols-[1.65fr_1fr]">
          <Card className="border-border/70 bg-card/90 shadow-sm backdrop-blur dark:border-slate-700/70 dark:bg-slate-950/70">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-primary" />
                Recent Activity
              </CardTitle>
              <CardDescription>Latest appointments and billing updates</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {stats.recentActivity.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No recent activity</p>
              ) : (
                stats.recentActivity.map((activity) => (
                  <div
                    key={`${activity.type}-${activity.id}`}
                    className="flex items-center justify-between rounded-xl border border-border/70 bg-card/80 px-4 py-3 dark:border-slate-700/70 dark:bg-slate-950/55"
                  >
                    <div>
                      <p className="text-sm font-semibold text-foreground">{activity.description}</p>
                      <p className="text-xs text-muted-foreground">{formatDateForDisplay(activity.date)}</p>
                    </div>
                    <div className="text-right">
                      {activity.amount !== undefined ? (
                        <p className="text-sm font-semibold text-foreground">{formatCurrency(activity.amount)}</p>
                      ) : null}
                      <p className="text-xs text-primary">{activity.status}</p>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <div className="space-y-4">
            {isDoctor && stats.nextPatient ? (
              <Card className="border-primary/25 bg-primary text-primary-foreground shadow-sm">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-primary-foreground">
                    <Clock className="h-5 w-5" />
                    Next Patient
                  </CardTitle>
                  <CardDescription className="text-primary-foreground/80">Queued for consultation</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-xl font-semibold">{stats.nextPatient.name}</p>
                  <p className="mt-1 text-sm opacity-90">
                    {stats.nextPatient.time} · {stats.nextPatient.status}
                  </p>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="mt-4"
                    onClick={() =>
                      router.push(
                        `/prescriptions?appointmentId=${stats.nextPatient?.appointmentId}&patientId=${stats.nextPatient?.patientId}`
                      )
                    }
                  >
                    Start Consultation
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <Card className="border-border/70 bg-card/90 shadow-sm backdrop-blur dark:border-slate-700/70 dark:bg-slate-950/70">
                <CardHeader>
                  <CardTitle>Daily Insight</CardTitle>
                  <CardDescription>Operational guidance for your team</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">
                    Track queue movement every 30 minutes and prioritize pending bills before end-of-day closure.
                  </p>
                </CardContent>
              </Card>
            )}
          </div>
        </section>
      </section>
    </div>
  );
}
