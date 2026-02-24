import { z } from "zod";

// User Validation Schemas
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const createUserSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email address"),
  password: z.string().min(8, "Password must be at least 8 characters")
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter")
    .regex(/[0-9]/, "Password must contain at least one number"),
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  role: z.enum(["doctor", "receptionist"]),
  clinicId: z.string().trim().optional(),
});

// Patient Validation Schemas
export const createPatientSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  age: z.coerce.number().int().min(0).max(150, "Invalid age"),
  gender: z.enum(["Male", "Female", "Other"]),
  phone: z.string().trim().min(10, "Phone number must be at least 10 characters"),
  address: z.string().optional(),
  email: z.string().trim().toLowerCase().email("Invalid email address").optional(),
  notes: z.string().optional(),
  bloodGroup: z.enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]).optional(),
  allergies: z.array(z.string()).optional().default([]),
  emergencyContact: z.object({
    name: z.string(),
    phone: z.string(),
    relationship: z.string(),
  }).optional(),
  insuranceInfo: z.object({
    provider: z.string(),
    policyNumber: z.string(),
    validUntil: z.string().or(z.date()).optional(),
  }).optional(),
});

export const updatePatientSchema = createPatientSchema.partial();

// Appointment Validation Schemas
export const createAppointmentSchema = z.object({
  patientId: z.string().min(1, "Patient ID is required"),
  doctorId: z.string().min(1, "Doctor ID is required"),
  date: z.string().or(z.date()),
  time: z.string().min(1, "Time is required"),
  type: z.enum(["Check-up", "Consultation", "Follow-up"]),
  reason: z.string().optional(),
  priority: z.enum(["Normal", "Urgent"]).default("Normal"),
});

export const updateAppointmentStatusSchema = z.object({
  status: z.enum(["Scheduled", "Arrived", "InQueue", "InProgress", "OnHold", "NoShow", "Completed", "Cancelled"]),
  cancellationReason: z.string().optional(),
});

// Encounter Validation Schemas
export const createEncounterSchema = z.object({
  appointmentId: z.string().min(1, "Appointment ID is required"),
  patientId: z.string().min(1, "Patient ID is required"),
  doctorId: z.string().min(1, "Doctor ID is required"),
  chiefComplaint: z.string().min(1, "Chief complaint is required"),
  vitalSigns: z.object({
    bp: z.string().optional(),
    heartRate: z.number().optional(),
    temperature: z.number().optional(),
    weight: z.number().optional(),
    height: z.number().optional(),
    spo2: z.number().optional(),
  }).optional(),
  examination: z.string().optional(),
  diagnosis: z.string().min(1, "Diagnosis is required"),
  treatment: z.string().optional(),
  notes: z.string().optional(),
});

export const updateEncounterSchema = createEncounterSchema.partial().extend({
  status: z.enum(["InProgress", "Completed"]).optional(),
});

// Prescription Validation Schemas
export const prescriptionItemSchema = z.object({
  medicine: z.string().min(1, "Medicine name is required"),
  dosage: z.string().min(1, "Dosage is required"),
  frequency: z.string().min(1, "Frequency is required"),
  duration: z.string().min(1, "Duration is required"),
});

export const createPrescriptionSchema = z.object({
  encounterId: z.string().min(1, "Encounter ID is required"),
  patientId: z.string().min(1, "Patient ID is required"),
  doctorId: z.string().min(1, "Doctor ID is required"),
  diagnosis: z.string().min(1, "Diagnosis is required"),
  instructions: z.string().optional(),
  pharmacyNotes: z.string().optional(),
  followUpDate: z.string().or(z.date()).optional(),
  items: z.array(prescriptionItemSchema).min(1, "At least one medicine is required"),
});

// Bill Validation Schemas
export const billItemSchema = z.object({
  description: z.string().min(1, "Description is required"),
  amount: z.number().positive("Amount must be positive"),
});

export const createBillSchema = z.object({
  patientId: z.string().min(1, "Patient ID is required"),
  items: z.array(billItemSchema).min(1, "At least one item is required"),
  tax: z.number().min(0, "Tax cannot be negative"),
  discount: z.number().min(0, "Discount cannot be negative"),
  paymentMethod: z.enum(["Cash", "UPI", "Card", "NetBanking", "Insurance"]),
  encounterId: z.string().optional(),
  paidAmount: z.number().min(0, "Paid amount cannot be negative").optional(),
});

// Audit Log Schema
export const createAuditLogSchema = z.object({
  userId: z.string().min(1, "User ID is required"),
  action: z.enum(["CREATE", "UPDATE", "DELETE", "LOGIN", "LOGOUT"]),
  entityType: z.string().min(1, "Entity type is required"),
  entityId: z.string().optional(),
  changes: z.any().optional(),
  ipAddress: z.string().optional(),
  userAgent: z.string().optional(),
});

// Type exports
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type CreatePatientInput = z.infer<typeof createPatientSchema>;
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;
export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type UpdateAppointmentStatusInput = z.infer<typeof updateAppointmentStatusSchema>;
export type CreateEncounterInput = z.infer<typeof createEncounterSchema>;
export type UpdateEncounterInput = z.infer<typeof updateEncounterSchema>;
export type CreatePrescriptionInput = z.infer<typeof createPrescriptionSchema>;
export type CreateBillInput = z.infer<typeof createBillSchema>;
export type CreateAuditLogInput = z.infer<typeof createAuditLogSchema>;
