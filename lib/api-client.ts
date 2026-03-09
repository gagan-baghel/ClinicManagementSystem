/**
 * Centralized API client with automatic token handling, error handling, and retries
 */

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

interface RequestOptions {
    method?: HttpMethod;
    body?: any;
    headers?: Record<string, string>;
    retries?: number;
    retryDelay?: number;
    timeoutMs?: number;
}

export interface ApiResponse<T> {
    data?: T;
    error?: string;
    status: number;
}

class ApiClient {
    private baseUrl: string;
    private defaultRetries: number = 2;
    private defaultRetryDelay: number = 1000;

    constructor(baseUrl: string = '') {
        this.baseUrl = baseUrl;
    }

    private emitBackendStatus(online: boolean, message?: string) {
        if (typeof window === 'undefined') return;
        window.dispatchEvent(
            new CustomEvent('app:backend-status', {
                detail: {
                    online,
                    message: message || (online ? 'Connected' : 'Backend unavailable'),
                    at: new Date().toISOString(),
                },
            })
        );
    }

    /**
     * Make an HTTP request with automatic retries and error handling
     */
    private async request<T>(
        endpoint: string,
        options: RequestOptions = {}
    ): Promise<ApiResponse<T>> {
        const {
            method = 'GET',
            body,
            headers = {},
            retries = this.defaultRetries,
            retryDelay = this.defaultRetryDelay,
            timeoutMs = 15000,
        } = options;

        const url = `${this.baseUrl}${endpoint}`;
        const baseConfig: RequestInit = {
            method,
            headers: {
                'Content-Type': 'application/json',
                ...headers,
            },
            credentials: 'include', // Include cookies for JWT
        };

        if (body && method !== 'GET') {
            baseConfig.body = JSON.stringify(body);
        }

        let lastError: Error | null = null;

        // Retry logic
        for (let attempt = 0; attempt <= retries; attempt++) {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), timeoutMs);
            const config: RequestInit = { ...baseConfig, signal: controller.signal };
            try {
                const response = await fetch(url, config);
                const requestId = response.headers.get("x-request-id") || undefined;

                // Parse response
                let data: any;
                const contentType = response.headers.get('content-type');

                if (contentType?.includes('application/json')) {
                    try {
                        data = await response.json();
                    } catch {
                        data = {};
                    }
                } else {
                    const text = await response.text();
                    data = text ? { message: text } : {};
                }

                // Handle HTTP errors
                if (!response.ok) {
                    // Don't retry on client errors (4xx)
                    if (response.status >= 400 && response.status < 500) {
                        if (response.status !== 401 && response.status !== 403) {
                            this.emitBackendStatus(true);
                        }
                        const details =
                            data?.details && Array.isArray(data.details)
                                ? data.details.map((d: any) => `${d.field}: ${d.message}`).join(", ")
                                : "";
                        return {
                            error: [data.error || data.message || 'Request failed', details, requestId ? `requestId=${requestId}` : ""].filter(Boolean).join(" - "),
                            status: response.status,
                        };
                    }

                    // Don't retry service unavailable errors
                    if (response.status === 503) {
                        this.emitBackendStatus(false, data.error || data.message || 'Service unavailable');
                        clearTimeout(timeout);
                        return {
                            error: [data.error || data.message || 'Service unavailable', requestId ? `requestId=${requestId}` : ""].filter(Boolean).join(" - "),
                            status: response.status,
                        };
                    }

                    // Retry on server errors (5xx)
                    throw new Error(data.error || data.message || 'Server error');
                }

                clearTimeout(timeout);
                this.emitBackendStatus(true);
                return {
                    data,
                    status: response.status,
                };
            } catch (error) {
                clearTimeout(timeout);
                lastError = error as Error;
                if ((error as any)?.name === 'AbortError') {
                    this.emitBackendStatus(false, `Request timed out after ${timeoutMs}ms`);
                    return {
                        error: `Request timed out after ${timeoutMs}ms`,
                        status: 0,
                    };
                }

                // Don't retry on last attempt
                if (attempt < retries) {
                    // Exponential backoff
                    await this.sleep(retryDelay * Math.pow(2, attempt));
                    continue;
                }
            }
        }

        // All retries failed
        this.emitBackendStatus(false, lastError?.message || 'Network error');
        return {
            error: lastError?.message || 'Network error',
            status: 0,
        };
    }

    /**
     * Sleep utility for retry delays
     */
    private sleep(ms: number): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    /**
     * GET request
     */
    async get<T>(endpoint: string, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<ApiResponse<T>> {
        return this.request<T>(endpoint, { ...options, method: 'GET' });
    }

    /**
     * POST request
     */
    async post<T>(endpoint: string, body?: any, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<ApiResponse<T>> {
        return this.request<T>(endpoint, { ...options, method: 'POST', body });
    }

    /**
     * PATCH request
     */
    async patch<T>(endpoint: string, body?: any, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<ApiResponse<T>> {
        return this.request<T>(endpoint, { ...options, method: 'PATCH', body });
    }

    /**
     * PUT request
     */
    async put<T>(endpoint: string, body?: any, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<ApiResponse<T>> {
        return this.request<T>(endpoint, { ...options, method: 'PUT', body });
    }

    /**
     * DELETE request
     */
    async delete<T>(endpoint: string, options?: Omit<RequestOptions, 'method'>): Promise<ApiResponse<T>> {
        return this.request<T>(endpoint, { ...options, method: 'DELETE' });
    }
}

// Export singleton instance
export const apiClient = new ApiClient('/api');

// Type-safe API methods for specific endpoints
export const api = {
    // Auth
    auth: {
        login: (email: string, password: string, expectedRole?: 'admin' | 'doctor' | 'receptionist') =>
            apiClient.post('/auth/login', { email, password, expectedRole }),
        logout: () => apiClient.post('/auth/logout'),
        me: () => apiClient.get('/auth/me'),
    },

    // Patients
    patients: {
        getAll: (params?: { status?: string; search?: string; page?: number; limit?: number }) => {
            const query = new URLSearchParams();
            if (params?.status) query.append('status', params.status);
            if (params?.search) query.append('search', params.search);
            if (params?.page) query.append('page', params.page.toString());
            if (params?.limit) query.append('limit', params.limit.toString());
            return apiClient.get(`/patients?${query.toString()}`);
        },
        getById: (id: string) => apiClient.get(`/patients/${id}`),
        create: (data: any) => apiClient.post('/patients', data),
        update: (id: string, data: any) => apiClient.patch(`/patients/${id}`, data),
    },

    // Appointments
    appointments: {
        getAll: (params?: { status?: string; date?: string; doctorId?: string; view?: string; page?: number; limit?: number }) => {
            const query = new URLSearchParams();
            if (params?.status) query.append('status', params.status);
            if (params?.date) query.append('date', params.date);
            if (params?.doctorId) query.append('doctorId', params.doctorId);
            if (params?.view) query.append('view', params.view);
            if (params?.page) query.append('page', params.page.toString());
            if (params?.limit) query.append('limit', params.limit.toString());
            return apiClient.get(`/appointments?${query.toString()}`);
        },
        getById: (id: string) => apiClient.get(`/appointments/${id}`),
        create: (data: any) => apiClient.post('/appointments', data),
        update: (id: string, data: any) => apiClient.patch(`/appointments/${id}`, data),
        updateStatus: (
            id: string,
            status: string,
            expectedCurrentStatus?: string,
            allowNoPrescription?: boolean
        ) => apiClient.patch('/appointments', { id, status, expectedCurrentStatus, allowNoPrescription }),
        cancel: (id: string, reason?: string) => apiClient.delete(`/appointments/${id}`, { body: { reason } }),
    },

    // Billing
    billing: {
        getAll: (params?: { patientId?: string; status?: string; startDate?: string; endDate?: string; page?: number; limit?: number }) => {
            const query = new URLSearchParams();
            if (params?.patientId) query.append('patientId', params.patientId);
            if (params?.status) query.append('status', params.status);
            if (params?.startDate) query.append('startDate', params.startDate);
            if (params?.endDate) query.append('endDate', params.endDate);
            if (params?.page) query.append('page', params.page.toString());
            if (params?.limit) query.append('limit', params.limit.toString());
            return apiClient.get(`/billing?${query.toString()}`);
        },
        getById: (id: string) => apiClient.get(`/billing/${id}`),
        create: (data: any) => apiClient.post('/billing', data),
        update: (id: string, data: any) => apiClient.patch(`/billing/${id}`, data),
        checkout: (appointmentId: string) => apiClient.post('/billing/checkout', { appointmentId }),
        void: (id: string, reason: string) => apiClient.post(`/billing/${id}/void`, { reason }),
    },

    payments: {
        refund: (id: string, reason: string, amount?: number) => apiClient.post(`/payments/${id}/refund`, { reason, amount }),
    },

    // Prescriptions
    prescriptions: {
        getAll: (params?: { patientId?: string; doctorId?: string; appointmentId?: string; startDate?: string; endDate?: string }) => {
            const query = new URLSearchParams();
            if (params?.patientId) query.append('patientId', params.patientId);
            if (params?.doctorId) query.append('doctorId', params.doctorId);
            if (params?.appointmentId) query.append('appointmentId', params.appointmentId);
            if (params?.startDate) query.append('startDate', params.startDate);
            if (params?.endDate) query.append('endDate', params.endDate);
            return apiClient.get(`/prescriptions?${query.toString()}`);
        },
        getById: (id: string) => apiClient.get(`/prescriptions/${id}`),
        create: (data: any) => apiClient.post('/prescriptions', data),
        update: (id: string, data: any) => apiClient.patch(`/prescriptions/${id}`, data),
    },

    // Encounters
    encounters: {
        getById: (id: string) => apiClient.get(`/encounters/${id}`),
        create: (data: any) => apiClient.post('/encounters', data),
        update: (id: string, data: any) => apiClient.patch(`/encounters/${id}`, data),
    },

    // Services
    services: {
        getAll: (params?: { active?: 'all' | 'active' }) => {
            const query = new URLSearchParams();
            if (params?.active) query.append('active', params.active);
            const queryString = query.toString();
            return apiClient.get(`/services${queryString ? `?${queryString}` : ''}`);
        },
        create: (data: any) => apiClient.post('/services', data),
        update: (id: string, data: any) => apiClient.patch(`/services/${id}`, data),
    },

    admissions: {
        getAll: (params?: {
            doctorId?: string;
            patientId?: string;
            status?: string;
            severity?: string;
            search?: string;
        }) => {
            const query = new URLSearchParams();
            if (params?.doctorId) query.append("doctorId", params.doctorId);
            if (params?.patientId) query.append("patientId", params.patientId);
            if (params?.status) query.append("status", params.status);
            if (params?.severity) query.append("severity", params.severity);
            if (params?.search) query.append("search", params.search);
            const queryString = query.toString();
            return apiClient.get(`/admissions${queryString ? `?${queryString}` : ""}`);
        },
        getById: (id: string) => apiClient.get(`/admissions/${id}`),
        create: (data: any) => apiClient.post("/admissions", data),
        update: (id: string, data: any) => apiClient.patch(`/admissions/${id}`, data),
        addUpdate: (id: string, data: any) => apiClient.post(`/admissions/${id}/updates`, data),
    },

    // Users
    users: {
        getAll: (params?: { role?: 'admin' | 'doctor' | 'receptionist'; status?: 'active' | 'inactive' }) => {
            const query = new URLSearchParams();
            if (params?.role) query.append('role', params.role);
            if (params?.status) query.append('status', params.status);
            const queryString = query.toString();
            return apiClient.get(`/users${queryString ? `?${queryString}` : ''}`);
        },
        update: (id: string, data: any) => apiClient.patch(`/users/${id}`, data),
    },

    ai: {
        getPatientInsights: (data: {
            patientId: string;
            appointmentId?: string;
            admissionId?: string;
            forceRefresh?: boolean;
        }) => apiClient.post("/ai/patient-insights", data, { timeoutMs: 30000 }),
        getConfig: () => apiClient.get("/admin/ai-config"),
        updateConfig: (data: any) => apiClient.patch("/admin/ai-config", data),
    },

    // Dashboard
    dashboard: {
        getStats: <T>() => apiClient.get<T>('/dashboard/stats'),
    },

    // Doctors
    doctors: {
        getAll: () => apiClient.get('/auth/doctors'),
    },
};
