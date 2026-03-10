import { clearMemoryResponseCache, createMemoryResponseCache } from "@/lib/server-response-cache";

export const DASHBOARD_RESPONSE_CACHE_TTL_MS = 5000;
export const APPOINTMENT_LIST_RESPONSE_CACHE_TTL_MS = 3000;
export const DOCTOR_DIRECTORY_RESPONSE_CACHE_TTL_MS = 30000;

export const dashboardResponseCache = createMemoryResponseCache<unknown>();
export const appointmentListResponseCache = createMemoryResponseCache<unknown>();
export const doctorDirectoryResponseCache = createMemoryResponseCache<unknown>();

export function invalidateDashboardResponseCache() {
    clearMemoryResponseCache(dashboardResponseCache);
}

export function invalidateAppointmentListResponseCache() {
    clearMemoryResponseCache(appointmentListResponseCache);
}

export function invalidateDoctorDirectoryResponseCache() {
    clearMemoryResponseCache(doctorDirectoryResponseCache);
}

export function invalidateSchedulingResponseCaches() {
    invalidateAppointmentListResponseCache();
    invalidateDashboardResponseCache();
}

export function invalidateUserDirectoryResponseCaches() {
    invalidateDoctorDirectoryResponseCache();
    invalidateAppointmentListResponseCache();
    invalidateDashboardResponseCache();
}
