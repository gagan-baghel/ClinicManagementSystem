import type { FeatureConfig } from '@/types/config.types';

/**
 * Feature Configuration
 * Feature flags, API endpoints, and environment-specific settings
 */
export const featuresConfig: FeatureConfig = {
    flags: {
        // Feature toggles
        enableDarkMode: true,
        enableNotifications: true,
        enableReports: true,
        enableAuditLogs: true,
        enablePatientPortal: false, // Future feature
        enableTelemed: false, // Future feature
        enableSMS: false, // Future feature
        enableEmailReminders: false, // Future feature
    },

    api: {
        base: '/api',
        auth: '/api/auth',
        patients: '/api/patients',
        appointments: '/api/appointments',
        billing: '/api/billing',
        prescriptions: '/api/prescriptions',
        encounters: '/api/encounters',
        services: '/api/services',
        dashboard: '/api/dashboard',
    },

    pagination: {
        defaultPageSize: 10,
        maxPageSize: 100,
    },

    cache: {
        defaultTTL: 300, // 5 minutes in seconds
        maxTTL: 3600, // 1 hour in seconds
    },

    rateLimit: {
        defaultLimit: 100, // requests
        defaultWindow: 60000, // 1 minute in milliseconds
    },
};

/**
 * Helper to check if feature is enabled
 */
export function isFeatureEnabled(feature: keyof typeof featuresConfig.flags): boolean {
    return featuresConfig.flags[feature] ?? false;
}

/**
 * Helper to get API endpoint
 */
export function getApiEndpoint(endpoint: keyof typeof featuresConfig.api): string {
    return featuresConfig.api[endpoint];
}
