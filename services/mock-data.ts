import { Patient, Appointment } from "@/types";

// Re-export what was previously there to minimize breakage
export const mockPatients: Patient[] = [];
export const mockAppointments: Appointment[] = [];
// Note: Direct access to mockPatients/mockAppointments in components will return empty arrays now.
// Components should be relying on the services below.

// API Helper
async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
    const res = await fetch(url, options);
    if (!res.ok) {
        throw new Error(`API Error: ${res.statusText}`);
    }
    return res.json();
}

export const patientService = {
    getAll: async (status?: string): Promise<Patient[]> => {
        const query = status ? `?status=${status}` : "";
        return apiFetch<Patient[]>(`/api/patients${query}`);
    },

    getById: async (id: string): Promise<Patient | undefined> => {
        // Since the API for single patient isn't strictly defined in my plan (I did getAll and create),
        // I need to filter the getAll or better, add a specific endpoint.
        // For now, let's fetch all and find (not efficient but safe) OR assuming generic getAll returns enough info.
        // Actually, I should probably just fetch the list and find it client side or assume id usage is handled.
        // Wait, `getById` is used in PatientDetails which needs history. 

        // I didn't create /api/patients/[id] yet. I should add it or just support query param.
        // For this specific 'getById' legacy support, I'll filter client side for now, 
        // but ideally I should add a specific route.
        const all = await apiFetch<Patient[]>("/api/patients");
        return all.find(p => p.id === id);
    },

    create: async (patient: any): Promise<Patient> => {
        return apiFetch<Patient>("/api/patients", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(patient),
        });
    }
};

export const appointmentService = {
    getAll: async (): Promise<Appointment[]> => {
        return apiFetch<Appointment[]>("/api/appointments");
    },

    getStats: async (): Promise<any> => {
        return apiFetch<any>("/api/dashboard/stats");
    },

    create: async (data: any) => {
        return apiFetch("/api/appointments", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data)
        });
    },

    updateStatus: async (id: string, status: string) => {
        return apiFetch("/api/appointments", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id, status })
        });
    }
};

export const prescriptionService = {
    create: async (data: any) => {
        return apiFetch("/api/prescriptions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data)
        });
    },
    getByPatientId: async (patientId: string) => {
        return apiFetch(`/api/prescriptions?patientId=${patientId}`);
    }
};

export const billingService = {
    getAll: async () => {
        return apiFetch("/api/billing");
    },
    create: async (data: any) => {
        return apiFetch("/api/billing", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data)
        });
    }
};

// Add report service proxy if needed, though components usually call API directly or use this service pattern.
export const reportService = {
    getStats: async () => {
        return apiFetch("/api/dashboard/stats");
    }
};
