import type { AppConfig } from '@/types/config.types';

/**
 * Application Configuration
 * Single source of truth for app metadata and branding
 */
export const appConfig: AppConfig = {
    name: 'MediFlow',
    shortName: 'MediFlow',
    description: 'Modern Clinic Management System',
    version: '1.0.0',
    author: 'MediFlow Team',

    logo: {
        light: '/logo-light.svg',
        dark: '/logo-dark.svg',
        icon: '/icon.svg',
        favicon: '/favicon.ico',
    },

    contact: {
        email: 'support@mediflow.com',
        phone: '+1 (555) 123-4567',
        address: '123 Healthcare Ave, Medical District, NY 10001',
    },

    social: {
        website: 'https://mediflow.com',
        twitter: 'https://twitter.com/mediflow',
        linkedin: 'https://linkedin.com/company/mediflow',
    },

    legal: {
        termsUrl: '/terms',
        privacyUrl: '/privacy',
    },
};
