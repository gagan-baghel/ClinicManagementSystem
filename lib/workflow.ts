export type AppointmentStatus =
  | "Scheduled"
  | "Arrived"
  | "InQueue"
  | "InProgress"
  | "OnHold"
  | "NoShow"
  | "Completed"
  | "Cancelled";

export type UserRole = "admin" | "doctor" | "receptionist";

const APPOINTMENT_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  Scheduled: ["Arrived", "InQueue", "InProgress", "NoShow", "Cancelled"],
  Arrived: ["InQueue", "InProgress", "OnHold", "NoShow", "Cancelled"],
  InQueue: ["InProgress", "OnHold", "NoShow", "Cancelled"],
  OnHold: ["InQueue", "InProgress", "NoShow", "Cancelled"],
  InProgress: ["OnHold", "Completed", "Cancelled"],
  NoShow: [],
  Completed: [],
  Cancelled: [],
};

const ROLE_TRANSITIONS: Record<UserRole, Partial<Record<AppointmentStatus, AppointmentStatus[]>>> = {
  admin: APPOINTMENT_TRANSITIONS,
  receptionist: {
    Scheduled: ["Arrived", "InQueue", "NoShow", "Cancelled"],
    Arrived: ["InQueue", "OnHold", "NoShow", "Cancelled"],
    InQueue: ["OnHold", "NoShow", "Cancelled"],
    OnHold: ["InQueue", "NoShow", "Cancelled"],
  },
  doctor: {
    Scheduled: ["InProgress"],
    Arrived: ["InProgress"],
    InQueue: ["InProgress"],
    OnHold: ["InProgress", "InQueue"],
    InProgress: ["OnHold", "Completed", "Cancelled"],
  },
};

export function isAppointmentStatus(value: string): value is AppointmentStatus {
  return value in APPOINTMENT_TRANSITIONS;
}

export function canTransitionAppointmentStatus(
  from: AppointmentStatus,
  to: AppointmentStatus
): boolean {
  return APPOINTMENT_TRANSITIONS[from].includes(to);
}

export function canRoleTransitionAppointmentStatus(
  role: UserRole,
  from: AppointmentStatus,
  to: AppointmentStatus
): boolean {
  const rules = ROLE_TRANSITIONS[role];
  if (!rules) return false;
  const allowed = rules[from] || [];
  return allowed.includes(to);
}
