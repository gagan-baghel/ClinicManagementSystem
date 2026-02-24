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
    UserCog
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
        "/appointments",
        "/queue",
        "/prescriptions",
        "/billing",
    ],
    receptionist: ["/dashboard", "/patients", "/add-patient", "/appointments", "/queue", "/billing"],
    doctor: ["/dashboard", "/queue", "/prescriptions", "/patients", "/billing", "/reports", "/appointments"],
};

export const ROLE_LIMITS: Record<Exclude<UserRole, "admin">, number> = {
    doctor: 3,
    receptionist: 1,
};

export const MENU_ITEMS = {
    admin: [
        { id: "dashboard", label: "Dashboard", icon: Home, href: "/dashboard" },
        { id: "appointments", label: "Appointments", icon: Calendar, href: "/appointments" },
        { id: "queue", label: "Patient Queue", icon: Clock, href: "/queue" },
        { id: "patients", label: "Patients", icon: Users, href: "/patients" },
        { id: "prescriptions", label: "Prescriptions", icon: FileText, href: "/prescriptions" },
        { id: "billing", label: "Billing", icon: CreditCard, href: "/billing" },
        { id: "users", label: "Users", icon: UserCog, href: "/users" },
        { id: "settings", label: "Settings", icon: Settings, href: "/settings" },
        { id: "reports", label: "Reports", icon: BarChart3, href: "/reports" },
    ],
    receptionist: [
        { id: "dashboard", label: "Dashboard", icon: Home, href: "/dashboard" },
        { id: "patients", label: "Patients", icon: Users, href: "/patients" },
        { id: "add-patient", label: "Add Patient", icon: UserPlus, href: "/add-patient" },
        { id: "appointments", label: "Appointments", icon: Calendar, href: "/appointments" },
        { id: "queue", label: "Patient Queue", icon: Clock, href: "/queue" },
        { id: "billing", label: "Billing", icon: CreditCard, href: "/billing" },
    ],
    doctor: [
        { id: "dashboard", label: "Dashboard", icon: Home, href: "/dashboard" },
        { id: "appointments", label: "Appointments", icon: Calendar, href: "/appointments" },
        { id: "queue", label: "Patient Queue", icon: Clock, href: "/queue" },
        { id: "patients", label: "Patient Records", icon: Users, href: "/patients" },
        { id: "prescriptions", label: "Prescriptions", icon: FileText, href: "/prescriptions" },
        { id: "billing", label: "Billing", icon: CreditCard, href: "/billing" },
        { id: "reports", label: "Reports", icon: BarChart3, href: "/reports" },
    ],
};
