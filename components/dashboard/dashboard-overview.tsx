"use client";

import { useCallback, useState, type ComponentType } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarPlus2,
  CheckCircle2,
  Clock,
  FileText,
  Receipt,
  Stethoscope,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useApi } from "@/hooks/use-api";
import { DashboardSkeleton } from "@/components/shared/loading-skeleton";
import { ErrorDisplay } from "@/components/shared/error-boundary";
import { formatCurrency, formatDateForDisplay, formatStatusLabel } from "@/lib/utils";
import { api } from "@/lib/api-client";
import { useToast } from "@/components/ui/use-toast";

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
  todayAppointmentList: MobileAppointment[];
}

interface MobileAppointment {
  id: string;
  patientName: string;
  doctorName: string;
  time: string;
  reason: string;
  status: string;
  arrivedAt?: string;
  checkInTime?: string;
  startedAt?: string;
  completedAt?: string;
}

interface WorkspaceAction {
  label: string;
  description: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
}

const activeStatuses = ["Scheduled", "Arrived", "InQueue", "InProgress", "OnHold"];

function StatusPill({ label, tone }: { label: string; tone: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${tone}`}>
      {label}
    </span>
  );
}

export function DashboardOverview({ user }: DashboardOverviewProps) {
  const router = useRouter();
  const { toast } = useToast();
  const fetcher = useCallback(() => api.dashboard.getStats<DashboardStats>(), []);
  const { data: stats, error, isLoading, refetch } = useApi<DashboardStats>(fetcher, {
    enabled: true,
    refetchInterval: 30000,
  });
  const [arrivalActionId, setArrivalActionId] = useState<string | null>(null);

  if (isLoading && !stats) return <DashboardSkeleton />;
  if (error && !stats) {
    return (
      <div className="p-6">
        <ErrorDisplay error={error} onRetry={refetch} />
      </div>
    );
  }
  if (!stats) return null;

  const appointments = stats.todayAppointmentList || [];
  const isDoctor = user.role === "doctor";
  const isReceptionist = user.role === "receptionist";
  const waiting = appointments.filter((a) => a.status === "InQueue" || a.status === "Arrived" || a.status === "OnHold");
  const active = appointments.filter((a) => activeStatuses.includes(a.status));
  const completed = appointments.filter((a) => a.status === "Completed");
  const scheduled = appointments.filter((a) => a.status === "Scheduled");
  const inProgress = appointments.filter((a) => a.status === "InProgress");

  const topCards = [
    {
      title: isReceptionist ? "Waiting Room" : isDoctor ? "Today's Load" : "Active Patients",
      value: isReceptionist ? waiting.length : isDoctor ? stats.todayAppointments : stats.totalPatients,
      meta: isReceptionist ? `${scheduled.length} still to arrive` : isDoctor ? `${completed.length} already completed` : `${active.length} active today`,
      className: "border-blue-500/45 bg-blue-500/20 text-blue-200",
    },
    {
      title: isReceptionist ? "Appointments Today" : isDoctor ? "In Progress" : "Revenue",
      value: isReceptionist ? stats.todayAppointments : isDoctor ? inProgress.length : formatCurrency(stats.totalRevenue),
      meta: isReceptionist ? `${completed.length} completed` : isDoctor ? `${waiting.length} waiting next` : "Collected payments",
      className: "border-emerald-500/45 bg-emerald-500/20 text-emerald-200",
    },
    {
      title: isReceptionist ? "Pending Bills" : isDoctor ? "Queue Watch" : "Pending Bills",
      value: isReceptionist ? stats.pendingBills : isDoctor ? waiting.length : stats.pendingBills,
      meta: isReceptionist ? "Payments to clear" : isDoctor ? "Needs review next" : "Needs collection follow-up",
      className: "border-amber-500/45 bg-amber-500/20 text-amber-100",
    },
  ];

  const quickActions: WorkspaceAction[] = isReceptionist
    ? [
        {
          label: "Register Patient",
          description: "Create a new patient record and hand them to the desk workflow.",
          href: "/add-patient",
          icon: UserPlus,
        },
        {
          label: "Book Visit",
          description: "Assign the patient to a doctor and reserve a same-day slot.",
          href: "/appointments",
          icon: CalendarPlus2,
        },
        {
          label: "Open Queue",
          description: "Move arrived patients to the doctor queue without page-hopping.",
          href: "/queue",
          icon: Clock,
        },
      ]
    : isDoctor
      ? [
          {
            label: "Open Consultation Workspace",
            description: "Review the active patient, AI brief, and chart notes in one screen.",
            href: "/queue",
            icon: Stethoscope,
          },
          {
            label: "Review Patient History",
            description: "Check prior visits, prescriptions, and chronic issues before diagnosing.",
            href: "/patients",
            icon: Users,
          },
          {
            label: "Open Admitted Patients",
            description: "See admitted cases, risks, and severity-based priorities.",
            href: "/admissions",
            icon: AlertTriangle,
          },
        ]
      : [
          {
            label: "Manage Staff",
            description: "Create doctors and reception users and keep the clinic staffed correctly.",
            href: "/users",
            icon: Users,
          },
          {
            label: "Review Reports",
            description: "Check revenue, patient movement, and operational bottlenecks.",
            href: "/reports",
            icon: TrendingUp,
          },
          {
            label: "Configure AI",
            description: "Enable or disable clinical AI and manage the API settings securely.",
            href: "/settings",
            icon: FileText,
          },
        ];

  const roleTitle = isReceptionist ? "Front Desk Workspace" : isDoctor ? "Doctor Workspace" : "Operations Command Center";
  const roleDescription = isReceptionist
    ? "Register, check in, queue, and collect with a single visible flow."
    : isDoctor
      ? "Open the next patient, review the AI brief, and complete the visit without hunting for screens."
      : "Monitor clinic operations, staffing, AI setup, and collections from one place.";

  const queueFocus = isDoctor
    ? appointments
        .filter((item) => item.status === "InProgress" || item.status === "InQueue" || item.status === "Arrived" || item.status === "OnHold")
        .sort((a, b) => {
          const weight = (status: string) => (status === "InProgress" ? 0 : status === "InQueue" ? 1 : status === "Arrived" ? 2 : 3);
          const weightDelta = weight(a.status) - weight(b.status);
          if (weightDelta !== 0) return weightDelta;
          const timeA = a.checkInTime || a.arrivedAt || a.time;
          const timeB = b.checkInTime || b.arrivedAt || b.time;
          return String(timeA).localeCompare(String(timeB));
        })
    : appointments
        .filter((item) => item.status === "Arrived" || item.status === "InQueue" || item.status === "OnHold")
        .sort((a, b) => {
          const timeA = a.checkInTime || a.arrivedAt || a.time;
          const timeB = b.checkInTime || b.arrivedAt || b.time;
          return String(timeA).localeCompare(String(timeB));
        });

  const getArrivalActionLabel = (status: string) => {
    if (status === "Completed") return "Done";
    if (isDoctor) {
      return status === "InProgress" ? "Open Visit" : "Start Visit";
    }
    if (status === "Scheduled") return "Mark Arrived";
    if (status === "Arrived" || status === "OnHold") return "Send Queue";
    if (status === "InQueue" || status === "InProgress") return "Open Queue";
    return "Open";
  };

  const handleArrivalAction = async (appointment: MobileAppointment) => {
    if (appointment.status === "Completed") {
      router.push("/appointments");
      return;
    }

    if (isDoctor) {
      setArrivalActionId(appointment.id);
      const response = await api.appointments.updateStatus(appointment.id, "InProgress", appointment.status);
      setArrivalActionId(null);

      if (response.error) {
        toast({
          title: "Unable to start consultation",
          description: response.error,
          variant: "destructive",
        });
        return;
      }

      toast({
        title: "Consultation started",
        description: `${appointment.patientName} moved to active consultation.`,
      });
      await refetch();
      router.push("/queue");
      return;
    }

    if (appointment.status === "InQueue" || appointment.status === "InProgress") {
      router.push("/queue");
      return;
    }

    const nextStatus = appointment.status === "Scheduled" ? "Arrived" : "InQueue";
    setArrivalActionId(appointment.id);
    const response = await api.appointments.updateStatus(appointment.id, nextStatus, appointment.status);
    setArrivalActionId(null);

    if (response.error) {
      toast({
        title: "Unable to update patient status",
        description: response.error,
        variant: "destructive",
      });
      return;
    }

    toast({
      title: nextStatus === "Arrived" ? "Patient checked in" : "Patient moved to queue",
      description:
        nextStatus === "Arrived"
          ? `${appointment.patientName} is marked as arrived.`
          : `${appointment.patientName} is ready for the doctor queue.`,
    });
    await refetch();
  };

  const mobileRoleLabel = isReceptionist ? "Front Desk" : isDoctor ? user.name : "Clinic Admin";
  const mobileRoleSub = isReceptionist ? "Intake in progress" : isDoctor ? "Clinical workbench" : "Operations overview";

  const renderActionButtons = (actions: WorkspaceAction, compact = false) => (
    <Button asChild variant="outline" size={compact ? "sm" : "default"} className={compact ? "justify-start" : "justify-between"}>
      <Link href={actions.href}>
        <span className="flex items-center gap-2">
          <actions.icon className="h-4 w-4" />
          {actions.label}
        </span>
        {!compact ? <ArrowRight className="h-4 w-4" /> : null}
      </Link>
    </Button>
  );

  const desktopFocusCard = isDoctor ? (
    <Card className="border-primary/25 bg-primary/5 shadow-sm dark:border-blue-400/30 dark:bg-blue-500/10">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2 text-foreground">
          <Stethoscope className="h-5 w-5 text-primary" />
          Consultation now
        </CardTitle>
        <CardDescription>
          {stats.nextPatient
            ? "The next patient is already identified. Open the visit from here and keep the rest of the queue in view."
            : "No active patient is waiting for you right now."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {stats.nextPatient ? (
          <div className="rounded-2xl border border-primary/20 bg-background/85 p-5 shadow-sm dark:border-blue-400/20 dark:bg-slate-950/50">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium uppercase tracking-[0.18em] text-primary/80">Current priority</p>
                <h3 className="mt-2 text-2xl font-bold text-foreground">{stats.nextPatient.name}</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  {stats.nextPatient.time} · {formatStatusLabel(stats.nextPatient.status)}
                </p>
              </div>
              <StatusPill label={`${waiting.length} still waiting`} tone="bg-amber-500/15 text-amber-700 dark:text-amber-200" />
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <Button asChild>
                <Link href="/queue">Open consultation workspace</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href={`/patients/${stats.nextPatient.patientId}`}>Review patient chart</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border/80 bg-background/70 p-5 text-sm text-muted-foreground">
            No waiting patient at the moment. Use the schedule to review upcoming visits or admitted cases.
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          {quickActions.map((action) => (
            <Card key={action.label} className="border-border/70 bg-background/85 shadow-none">
              <CardContent className="p-4">
                <div className="flex h-full flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <div className="rounded-xl bg-primary/10 p-2 text-primary">
                      <action.icon className="h-4 w-4" />
                    </div>
                    <p className="font-semibold text-foreground">{action.label}</p>
                  </div>
                  <p className="text-sm text-muted-foreground">{action.description}</p>
                  {renderActionButtons(action, true)}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </CardContent>
    </Card>
  ) : isReceptionist ? (
    <Card className="border-border/70 bg-card/90 shadow-sm backdrop-blur dark:border-slate-700/70 dark:bg-slate-950/70">
      <CardHeader className="pb-4">
        <CardTitle>Front desk flow</CardTitle>
        <CardDescription>Every patient should move through the same visible four-step process.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {[
          {
            step: "1",
            title: "Register or locate the patient",
            note: "Create a new patient only if they are not already in your records.",
            href: "/add-patient",
          },
          {
            step: "2",
            title: "Assign doctor and visit reason",
            note: "Book the appointment immediately so the doctor sees the patient in today's flow.",
            href: "/appointments",
          },
          {
            step: "3",
            title: "Mark arrived when patient reaches desk",
            note: "This keeps the waiting room and queue synchronized for the team.",
            href: "/appointments",
          },
          {
            step: "4",
            title: "Send to queue when ready for doctor",
            note: "Only queue patients who are actually ready to be seen.",
            href: "/queue",
          },
        ].map((item) => (
          <div key={item.step} className="flex gap-4 rounded-2xl border border-border/70 bg-background/85 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
              {item.step}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-foreground">{item.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{item.note}</p>
            </div>
            <Button asChild variant="outline" size="sm" className="shrink-0">
              <Link href={item.href}>Open</Link>
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  ) : (
    <Card className="border-border/70 bg-card/90 shadow-sm backdrop-blur dark:border-slate-700/70 dark:bg-slate-950/70">
      <CardHeader>
        <CardTitle>Operations priorities</CardTitle>
        <CardDescription>Keep staff, payments, AI configuration, and patient movement aligned.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {[
          {
            label: "Staff ready",
            value: "Create and maintain doctor and receptionist accounts before clinic hours.",
            icon: Users,
          },
          {
            label: "AI setup",
            value: "Verify AI is enabled and the API key is active before expecting doctor-side insights.",
            icon: FileText,
          },
          {
            label: "Collections",
            value: `${stats.pendingBills} pending bills need end-of-day attention.`,
            icon: Receipt,
          },
        ].map((item) => (
          <div key={item.label} className="flex items-start gap-3 rounded-2xl border border-border/70 bg-background/85 p-4">
            <div className="rounded-xl bg-primary/10 p-2 text-primary">
              <item.icon className="h-4 w-4" />
            </div>
            <div>
              <p className="font-semibold text-foreground">{item.label}</p>
              <p className="mt-1 text-sm text-muted-foreground">{item.value}</p>
            </div>
          </div>
        ))}
        <div className="grid gap-3 sm:grid-cols-3">
          {quickActions.map((action) => (
            <div key={action.label}>
              {renderActionButtons(action, true)}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );

  const desktopSupportCard = (
    <div className="space-y-4">
      <Card className="border-border/70 bg-card/90 shadow-sm backdrop-blur dark:border-slate-700/70 dark:bg-slate-950/70">
        <CardHeader className="pb-3">
          <CardTitle>{isDoctor ? "Queue snapshot" : isReceptionist ? "Live desk board" : "Clinic pulse"}</CardTitle>
          <CardDescription>
            {isDoctor
              ? "Know exactly who is active and who is next."
              : isReceptionist
                ? "Watch arrivals, queue movement, and payment follow-up in one place."
                : "Operational bottlenecks that need attention now."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {queueFocus.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border/80 bg-background/70 p-4 text-sm text-muted-foreground">
              {isDoctor ? "No patients are waiting for consultation." : "No live queue movement right now."}
            </div>
          ) : (
            queueFocus.slice(0, 4).map((item) => (
              <div key={item.id} className="rounded-2xl border border-border/70 bg-background/80 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground">{item.patientName}</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {item.time} · {item.reason}
                    </p>
                    <p className="mt-1 text-xs uppercase tracking-[0.16em] text-muted-foreground/80">
                      {isDoctor ? "Ready for consultation" : item.doctorName}
                    </p>
                  </div>
                  <Badge variant={item.status === "InProgress" ? "default" : "secondary"}>
                    {formatStatusLabel(item.status)}
                  </Badge>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={arrivalActionId === item.id}
                    onClick={() => handleArrivalAction(item)}
                  >
                    {arrivalActionId === item.id ? "Updating..." : getArrivalActionLabel(item.status)}
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link href={isDoctor ? "/queue" : "/appointments"}>{isDoctor ? "Open workspace" : "Open visit board"}</Link>
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {stats.pendingBills > 0 ? (
        <Card className="border-amber-500/40 bg-amber-500/10 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-amber-900 dark:text-amber-100">
              <AlertTriangle className="h-5 w-5" />
              Payment follow-up
            </CardTitle>
            <CardDescription className="text-amber-800/80 dark:text-amber-200/80">
              Outstanding payments should not be lost behind clinical work.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-amber-900 dark:text-amber-100">
              {stats.pendingBills} pending bills are waiting for review. Total tracked collections: {formatCurrency(stats.totalRevenue)}.
            </p>
            <Button asChild variant="outline" className="border-amber-500/40 bg-white/75 text-amber-900 hover:bg-white dark:bg-slate-950/30 dark:text-amber-100">
              <Link href="/billing">Open billing desk</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-emerald-500/35 bg-emerald-500/10 shadow-sm">
          <CardContent className="flex items-center gap-3 p-5">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-300" />
            <div>
              <p className="font-semibold text-emerald-900 dark:text-emerald-100">Billing is under control</p>
              <p className="text-sm text-emerald-800/80 dark:text-emerald-200/80">No pending billing alerts right now.</p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <section className="md:hidden">
        <div className="relative overflow-hidden rounded-[28px] border border-blue-400/25 bg-[linear-gradient(160deg,#061426,#0a1d34)] p-4 text-slate-100 shadow-[0_22px_60px_-30px_rgba(1,18,48,0.9)]">
          <div className="pointer-events-none absolute -top-24 right-0 h-44 w-44 rounded-full bg-blue-400/15 blur-3xl" />
          <div className="relative space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-blue-500/25 p-2.5">
                  <Stethoscope className="h-5 w-5 text-blue-300" />
                </div>
                <div>
                  <p className="text-sm text-slate-300">{mobileRoleSub}</p>
                  <h2 className="text-3xl font-bold leading-none text-white">{mobileRoleLabel}</h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => router.push("/appointments")}
                className="rounded-full bg-slate-200/10 p-2.5 text-slate-200"
                aria-label="Open appointments"
              >
                <Bell className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {topCards.map((card) => (
                <div key={card.title} className={`rounded-2xl border p-3 ${card.className}`}>
                  <p className="text-[11px] font-semibold tracking-[0.14em]">{card.title.toUpperCase()}</p>
                  <p className="mt-2 text-3xl font-bold text-white">{card.value}</p>
                  <p className="mt-1 text-xs opacity-90">{card.meta}</p>
                </div>
              ))}
            </div>

            <div className="rounded-3xl border border-white/10 bg-slate-950/35 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm uppercase tracking-[0.18em] text-blue-200/80">Next best action</p>
                  <h3 className="mt-1 text-2xl font-semibold text-white">{roleTitle}</h3>
                </div>
                <StatusPill
                  label={isDoctor ? `${waiting.length} waiting` : isReceptionist ? `${scheduled.length} scheduled` : `${stats.pendingBills} billing alerts`}
                  tone="bg-blue-500/20 text-blue-100"
                />
              </div>
              <p className="mt-2 text-sm text-slate-300">{roleDescription}</p>
              <div className="mt-4 space-y-2.5">
                {quickActions.map((action) => (
                  <Link
                    key={action.label}
                    href={action.href}
                    className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="rounded-xl bg-white/10 p-2">
                        <action.icon className="h-4 w-4 text-blue-200" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-white">{action.label}</p>
                        <p className="text-xs text-slate-300">{action.description}</p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-blue-200" />
                  </Link>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-slate-950/35 p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-2xl font-semibold text-white">{isDoctor ? "Live queue" : "Live visit board"}</h3>
                <span className="rounded-full bg-blue-600/30 px-3 py-1 text-xs text-blue-200">
                  {queueFocus.length} active
                </span>
              </div>
              {queueFocus.length === 0 ? (
                <div className="rounded-2xl border border-blue-800/60 bg-blue-950/55 p-4 text-sm text-slate-300">
                  {isDoctor ? "No waiting patients right now." : "No active arrivals or queue movement right now."}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {queueFocus.slice(0, 3).map((item) => (
                    <div key={item.id} className="rounded-2xl border border-blue-900/80 bg-blue-950/60 px-3 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-lg font-semibold text-white">{item.patientName}</p>
                          <p className="text-sm text-slate-300">
                            {isDoctor ? item.reason : `Dr. ${item.doctorName}`}
                          </p>
                        </div>
                        <span className="rounded-full bg-slate-700/60 px-2.5 py-1 text-xs text-slate-200">
                          {formatStatusLabel(item.status)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="hidden space-y-6 md:block">
        <section className="med-shell overflow-hidden p-6">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary/80 dark:text-blue-200/85">Workflow first</p>
              <h2 className="mt-1 text-3xl font-bold text-foreground">{roleTitle}</h2>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                {roleDescription} {formatDateForDisplay(new Date().toISOString())}
              </p>
            </div>
            <div className="rounded-2xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-primary dark:border-blue-400/30 dark:bg-blue-500/10 dark:text-blue-100">
              <div className="font-semibold">Current operating signal</div>
              <div className="mt-1 flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                {isDoctor
                  ? `${waiting.length} patients still waiting for clinical review`
                  : isReceptionist
                    ? `${scheduled.length} scheduled and ${waiting.length} already in motion`
                    : `${stats.pendingBills} pending bills and ${stats.todayAppointments} visits today`}
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {topCards.map((card) => (
            <Card key={card.title} className="border-border/70 bg-card/90 shadow-sm backdrop-blur dark:border-slate-700/70 dark:bg-slate-950/70">
              <CardHeader className="pb-2">
                <CardDescription className="font-medium text-muted-foreground">{card.title}</CardDescription>
                <CardTitle className="text-2xl font-bold text-foreground">{card.value}</CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <p className="text-xs text-muted-foreground">{card.meta}</p>
              </CardContent>
            </Card>
          ))}
        </section>

        <section className="grid gap-6 xl:grid-cols-[1.45fr_0.95fr]">
          {desktopFocusCard}
          {desktopSupportCard}
        </section>

        <section className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
          <Card className="border-border/70 bg-card/90 shadow-sm backdrop-blur dark:border-slate-700/70 dark:bg-slate-950/70">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-primary" />
                Recent activity
              </CardTitle>
              <CardDescription>Latest visible changes across appointments, billing, and records</CardDescription>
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
                      <p className="text-xs text-primary">{formatStatusLabel(activity.status)}</p>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="border-border/70 bg-card/90 shadow-sm backdrop-blur dark:border-slate-700/70 dark:bg-slate-950/70">
            <CardHeader>
              <CardTitle>{isDoctor ? "Doctor notes" : isReceptionist ? "Desk rules" : "Admin reminders"}</CardTitle>
              <CardDescription>
                {isDoctor
                  ? "Keep the doctor workflow simple: review, confirm, prescribe, complete."
                  : isReceptionist
                    ? "Keep patient movement visible and truthful for the doctor."
                    : "Avoid hidden operational debt by checking staffing and AI configuration daily."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              {isDoctor ? (
                <>
                  <p>AI suggestions are advisory only. Apply the draft, edit it, and confirm before completing the visit.</p>
                  <p>Open the patient chart if the current complaint does not match prior diagnoses or prescriptions.</p>
                </>
              ) : isReceptionist ? (
                <>
                  <p>Only move a patient to queue after arrival is confirmed and the visit details are correct.</p>
                  <p>Use billing follow-up before close of day so completed visits do not remain uncollected.</p>
                </>
              ) : (
                <>
                  <p>Create and maintain doctor and receptionist users before expecting staff sign-in to work smoothly.</p>
                  <p>AI must be enabled in Settings with a valid API key before doctors will see live clinical insights.</p>
                </>
              )}
            </CardContent>
          </Card>
        </section>
      </section>
    </div>
  );
}
