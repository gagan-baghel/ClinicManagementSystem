export type UserRole = "admin" | "receptionist" | "doctor";

export interface User {
  id: string;
  name: string;
  role: UserRole;
  clinicId: string;
}

export interface NavItem {
  id: string;
  label: string;
  icon?: any; // We'll handle the icon type properly with Lucide
  href: string;
}

export interface Patient {
  id: string;
  name: string;
  age: number;
  gender: string;
  phone: string;
  lastVisit: string;
  status: "Active" | "Inactive";
}

export interface Appointment {
  id: string;
  patientId: string;
  patientName: string;
  doctorName: string;
  date: string;
  time: string;
  status: "Scheduled" | "Completed" | "Cancelled";
  type: string;
}
