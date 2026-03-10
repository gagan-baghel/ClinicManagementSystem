import {
    Home,
    Users,
    Calendar,
    CreditCard,
    BarChart3,
    Settings,
    UserPlus,
    Clock,
    FileText,
    UserCog,
    HeartPulse,
} from "lucide-react";
import { UserRole } from "@/types";

export const ROLE_ROUTES: Record<UserRole, string[]> = {
    admin: [
        "/dashboard",
        "/add-patient",
        "/users",
        "/settings",
        "/reports",
        "/patients",
        "/admissions",
        "/appointments",
        "/queue",
        "/prescriptions",
        "/billing",
    ],
    receptionist: ["/dashboard", "/patients", "/add-patient", "/appointments", "/queue", "/billing", "/admissions"],
    doctor: ["/dashboard", "/queue", "/prescriptions", "/patients", "/reports", "/appointments", "/admissions"],
};

export const ROLE_LIMITS: Record<Exclude<UserRole, "admin">, number | null> = {
    doctor: null,
    receptionist: null,
};

export const MENU_ITEMS = {
    admin: [
        { id: "dashboard", label: "Command Center", shortLabel: "Home", section: "Overview", icon: Home, href: "/dashboard" },
        { id: "appointments", label: "Appointments", shortLabel: "Visits", section: "Operations", icon: Calendar, href: "/appointments" },
        { id: "queue", label: "Patient Queue", shortLabel: "Queue", section: "Operations", icon: Clock, href: "/queue" },
        { id: "patients", label: "Patients", shortLabel: "Patients", section: "Operations", icon: Users, href: "/patients" },
        { id: "admissions", label: "Admissions", shortLabel: "Admit", section: "Operations", icon: HeartPulse, href: "/admissions" },
        { id: "prescriptions", label: "Prescriptions", shortLabel: "Rx", section: "Operations", icon: FileText, href: "/prescriptions" },
        { id: "billing", label: "Billing", shortLabel: "Billing", section: "Operations", icon: CreditCard, href: "/billing" },
        { id: "users", label: "Users", shortLabel: "Users", section: "Administration", icon: UserCog, href: "/users" },
        { id: "settings", label: "Settings", shortLabel: "Settings", section: "Administration", icon: Settings, href: "/settings" },
        { id: "reports", label: "Reports", shortLabel: "Reports", section: "Administration", icon: BarChart3, href: "/reports" },
    ],
    receptionist: [
        { id: "dashboard", label: "Workspace", shortLabel: "Home", section: "Front Desk", icon: Home, href: "/dashboard" },
        { id: "patients", label: "Patient Records", shortLabel: "Patients", section: "Registration", icon: Users, href: "/patients" },
        { id: "add-patient", label: "Register Patient", shortLabel: "New", section: "Registration", icon: UserPlus, href: "/add-patient" },
        { id: "appointments", label: "Check-In & Visits", shortLabel: "Visits", section: "Visit Flow", icon: Calendar, href: "/appointments" },
        { id: "admissions", label: "Admissions", shortLabel: "Admit", section: "Visit Flow", icon: HeartPulse, href: "/admissions" },
        { id: "queue", label: "Doctor Queue", shortLabel: "Queue", section: "Visit Flow", icon: Clock, href: "/queue" },
        { id: "billing", label: "Payments", shortLabel: "Pay", section: "Collections", icon: CreditCard, href: "/billing" },
    ],
    doctor: [
        { id: "dashboard", label: "Workspace", shortLabel: "Home", section: "Clinical Work", icon: Home, href: "/dashboard" },
        { id: "appointments", label: "Today's Schedule", shortLabel: "Visits", section: "Clinical Work", icon: Calendar, href: "/appointments" },
        { id: "queue", label: "Consultations", shortLabel: "Queue", section: "Clinical Work", icon: Clock, href: "/queue" },
        { id: "admissions", label: "Admitted Patients", shortLabel: "Admit", section: "Clinical Work", icon: HeartPulse, href: "/admissions" },
        { id: "patients", label: "Patient History", shortLabel: "Patients", section: "Clinical Work", icon: Users, href: "/patients" },
        { id: "prescriptions", label: "Prescriptions", shortLabel: "Rx", section: "Clinical Work", icon: FileText, href: "/prescriptions" },
        { id: "reports", label: "Clinical Reports", shortLabel: "Reports", section: "Review", icon: BarChart3, href: "/reports" },
    ],
};
