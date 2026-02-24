"use client";

import { useEffect, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DollarSign, Users, FileText, Calendar, TrendingUp, Clock } from "lucide-react";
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
    };
    recentActivity: Array<{
        type: string;
        id: string;
        description: string;
        status: string;
        amount?: number;
        date: string;
    }>;
}

export function DashboardOverview({ user }: DashboardOverviewProps) {
    const router = useRouter();
    // Use a stable reference for the fetcher to avoid infinite re-render loop
    const fetcher = useCallback(() => api.dashboard.getStats<DashboardStats>(), []);

    // Memoize options to ensure useApi doesn't see a new object every render
    const options = useMemo(() => ({
        enabled: true,
        refetchInterval: 30000, // Refetch every 30 seconds
    }), []);

    const {
        data: stats,
        error,
        isLoading,
        refetch,
    } = useApi<DashboardStats>(fetcher, options);

    if (isLoading && !stats) {
        return <DashboardSkeleton />;
    }

    if (error && !stats) {
        return (
            <div className="p-6">
                <ErrorDisplay error={error} onRetry={refetch} />
            </div>
        );
    }

    if (!stats) {
        return null;
    }

    const isDoctor = user.role === "doctor";

    return (
        <div className="space-y-8 animate-in fade-in duration-700">
            {/* Header with Glassmorphism */}
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary/20 via-primary/5 to-background border border-primary/10 p-8 shadow-2xl">
                <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div>
                        <h2 className="text-4xl font-extrabold tracking-tight bg-gradient-to-r from-foreground to-foreground/70 bg-clip-text text-transparent">
                            Clinic Command Center
                        </h2>
                        <p className="text-muted-foreground mt-2 text-lg">
                            Welcome back, <span className="font-bold text-primary">{user.name}</span>.
                            Your clinic is performing <span className="text-green-500 font-semibold italic">optimally</span> today.
                        </p>
                    </div>
                    <div className="flex items-center gap-3">
                        <div className="px-5 py-2 rounded-2xl bg-background/50 backdrop-blur-md border border-border shadow-inner flex items-center gap-2">
                            <Clock className="w-4 h-4 text-primary animate-pulse" />
                            <span className="text-sm font-medium">{formatDateForDisplay(new Date().toISOString())}</span>
                        </div>
                    </div>
                </div>
                {/* Decorative Elements */}
                <div className="absolute -top-24 -right-24 w-64 h-64 bg-primary/10 rounded-full blur-3xl opacity-50" />
                <div className="absolute -bottom-24 -left-24 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl opacity-30" />
            </div>

            {/* Stats Grid - Premium Cards */}
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
                {[
                    { title: "Total Revenue", value: formatCurrency(stats.totalRevenue), icon: DollarSign, sub: "All-time earnings", color: "from-emerald-500/20 to-emerald-500/5", iconColor: "text-emerald-500" },
                    { title: "Total Patients", value: stats.totalPatients, icon: Users, sub: "Registered base", color: "from-blue-500/20 to-blue-500/5", iconColor: "text-blue-500" },
                    { title: "Pending Bills", value: stats.pendingBills, icon: FileText, sub: "Action required", color: "from-amber-500/20 to-amber-500/5", iconColor: "text-amber-500" },
                    { title: isDoctor ? "Queue Size" : "Today's Appointments", value: isDoctor ? stats.queueSize || 0 : stats.todayAppointments, icon: Calendar, sub: "Patients waiting", color: "from-violet-500/20 to-violet-500/5", iconColor: "text-violet-500" },
                ].map((item, i) => (
                    <Card key={i} className={`group relative overflow-hidden border-none bg-gradient-to-br ${item.color} shadow-lg transition-all duration-300 hover:shadow-2xl hover:-translate-y-1`}>
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                            <CardTitle className="text-sm font-bold uppercase tracking-wider text-muted-foreground/80">{item.title}</CardTitle>
                            <div className={`p-2 rounded-xl bg-background/80 shadow-sm ${item.iconColor}`}>
                                <item.icon className="h-5 w-5" />
                            </div>
                        </CardHeader>
                        <CardContent>
                            <div className="text-3xl font-black tracking-tight">{item.value}</div>
                            <p className="text-xs font-medium text-muted-foreground mt-1 opacity-70 group-hover:opacity-100 transition-opacity">{item.sub}</p>
                        </CardContent>
                        {/* Glow effect on hover */}
                        <div className="absolute inset-0 bg-white/5 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
                    </Card>
                ))}
            </div>

            <div className="grid gap-8 lg:grid-cols-7">
                {/* Recent Activity - Modern List */}
                <Card className="lg:col-span-4 border-border/40 bg-card shadow-xl rounded-3xl overflow-hidden">
                    <CardHeader className="border-b border-border/40 bg-muted/30 px-6 py-5">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className="p-2 rounded-xl bg-primary/10 text-primary">
                                    <TrendingUp className="h-5 w-5" />
                                </div>
                                <div>
                                    <CardTitle className="text-xl font-bold">Recent Intelligence</CardTitle>
                                    <CardDescription>Latest system interactions and events</CardDescription>
                                </div>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">
                        {stats.recentActivity.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
                                <div className="p-4 rounded-full bg-muted mb-4 opacity-50">
                                    <FileText className="w-10 h-10" />
                                </div>
                                <p className="font-medium">No recent signals detected</p>
                            </div>
                        ) : (
                            <div className="divide-y divide-border/40">
                                {stats.recentActivity.map((activity) => (
                                    <div
                                        key={activity.id}
                                        className="group flex items-center justify-between p-6 hover:bg-primary/5 transition-colors cursor-default"
                                    >
                                        <div className="flex items-center gap-5">
                                            <div className="relative">
                                                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-inner ${activity.status === "Completed" || activity.status === "Paid" ? "bg-emerald-500/10 text-emerald-500" :
                                                    activity.status === "Pending" ? "bg-amber-500/10 text-amber-500" : "bg-blue-500/10 text-blue-500"
                                                    }`}>
                                                    {activity.type === "Appointment" ? <Calendar className="w-6 h-6" /> : <DollarSign className="w-6 h-6" />}
                                                </div>
                                            </div>
                                            <div>
                                                <p className="text-base font-bold text-foreground/90 leading-tight">{activity.description}</p>
                                                <p className="text-sm font-medium text-muted-foreground/60 mt-1">
                                                    {formatDateForDisplay(activity.date)}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            {activity.amount !== undefined && (
                                                <div className="text-lg font-black tracking-tight text-foreground">{formatCurrency(activity.amount)}</div>
                                            )}
                                            <span
                                                className={`mt-2 inline-flex items-center rounded-lg px-2.5 py-1 text-[10px] font-black uppercase tracking-widest ${activity.status === "Completed" || activity.status === "Paid"
                                                    ? "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20"
                                                    : activity.status === "Pending" || activity.status === "Scheduled"
                                                        ? "bg-amber-500/10 text-amber-600 border border-amber-500/20"
                                                        : "bg-blue-500/10 text-blue-600 border border-blue-500/20"
                                                    }`}
                                            >
                                                {activity.status}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* Right Column (Next Patient or Quick Insights) */}
                <div className="lg:col-span-3 space-y-8">
                    {/* Next Patient Card */}
                    {isDoctor && stats.nextPatient ? (
                        <Card className="border-none bg-gradient-to-br from-primary to-primary/80 text-primary-foreground shadow-2xl rounded-3xl overflow-hidden relative group">
                            <CardHeader className="pb-2">
                                <CardTitle className="flex items-center gap-3 text-primary-foreground/90">
                                    <div className="p-2 rounded-xl bg-white/20 backdrop-blur-md">
                                        <Clock className="h-5 w-5" />
                                    </div>
                                    <span className="font-black uppercase tracking-widest text-xs">Immediate Next</span>
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="pt-4 pb-8">
                                <div className="space-y-4">
                                    <div>
                                        <h3 className="text-3xl font-black">{stats.nextPatient.name}</h3>
                                        <p className="text-primary-foreground/70 font-medium flex items-center gap-2 mt-1">
                                            Scheduled for <span className="text-white bg-white/20 px-2 py-0.5 rounded-md">{stats.nextPatient.time}</span>
                                        </p>
                                    </div>
                                    <div className="flex gap-3">
                                        <span className="px-4 py-1.5 rounded-full bg-white/20 backdrop-blur-sm text-xs font-bold border border-white/10 uppercase tracking-wider">
                                            {stats.nextPatient.status}
                                        </span>
                                        <Button
                                            size="sm"
                                            variant="secondary"
                                            onClick={() =>
                                                router.push(
                                                    `/prescriptions?appointmentId=${stats.nextPatient?.appointmentId}&patientId=${stats.nextPatient?.patientId}`
                                                )
                                            }
                                        >
                                            Start Case
                                        </Button>
                                    </div>
                                </div>
                            </CardContent>
                            {/* Decorative background circle */}
                            <div className="absolute -bottom-10 -right-10 w-40 h-40 bg-white/10 rounded-full blur-2xl group-hover:scale-125 transition-transform duration-500" />
                        </Card>
                    ) : (
                        <Card className="border-border/40 bg-muted/20 rounded-3xl p-8 flex flex-col items-center justify-center text-center shadow-inner">
                            <TrendingUp className="w-12 h-12 text-primary/30 mb-4" />
                            <h3 className="text-lg font-bold">Daily Insight</h3>
                            <p className="text-sm text-muted-foreground mt-2 px-4 italic opacity-80">
                                "Your patient throughput is 12% higher than last Tuesday. Keep up the great pace!"
                            </p>
                        </Card>
                    )}

                    {/* Quick Support / Links */}
                    <div className="grid grid-cols-2 gap-4">
                        <div className="p-4 rounded-2xl bg-muted/30 border border-border/50 flex flex-col items-center justify-center gap-2 hover:bg-muted/50 transition-colors cursor-pointer group">
                            <div className="w-10 h-10 rounded-xl bg-background shadow-sm flex items-center justify-center group-hover:scale-110 transition-transform">
                                <Users className="w-5 h-5 text-primary" />
                            </div>
                            <span className="text-xs font-bold uppercase tracking-tighter">Directory</span>
                        </div>
                        <div className="p-4 rounded-2xl bg-muted/30 border border-border/50 flex flex-col items-center justify-center gap-2 hover:bg-muted/50 transition-colors cursor-pointer group">
                            <div className="w-10 h-10 rounded-xl bg-background shadow-sm flex items-center justify-center group-hover:scale-110 transition-transform">
                                <Calendar className="w-5 h-5 text-primary" />
                            </div>
                            <span className="text-xs font-bold uppercase tracking-tighter">Schedule</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
