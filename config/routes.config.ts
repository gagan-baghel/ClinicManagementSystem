import type { RoutesConfig } from '@/types/config.types';

/**
 * Routes Configuration
 * Centralized route definitions with metadata
 */
export const routesConfig: RoutesConfig = {
    public: {
        login: {
            path: '/login',
            metadata: {
                title: 'Login',
                description: 'Sign in to MediFlow',
                requiresAuth: false,
            },
        },
        register: {
            path: '/register',
            metadata: {
                title: 'Register',
                description: 'Create a new account',
                requiresAuth: false,
            },
        },
    },

    protected: {
        dashboard: {
            path: '/dashboard',
            metadata: {
                title: 'Dashboard',
                description: 'Overview of clinic operations',
                icon: 'LayoutDashboard',
                requiresAuth: true,
                allowedRoles: ['admin', 'doctor', 'receptionist'],
            },
        },
        patients: {
            path: '/patients',
            metadata: {
                title: 'Patients',
                description: 'Manage patient records',
                icon: 'Users',
                requiresAuth: true,
                allowedRoles: ['admin', 'doctor', 'receptionist'],
            },
        },
        appointments: {
            path: '/appointments',
            metadata: {
                title: 'Appointments',
                description: 'Schedule and manage appointments',
                icon: 'Calendar',
                requiresAuth: true,
                allowedRoles: ['admin', 'doctor', 'receptionist'],
            },
        },
        queue: {
            path: '/queue',
            metadata: {
                title: 'Queue',
                description: 'Patient queue for consultations',
                icon: 'Clock',
                requiresAuth: true,
                allowedRoles: ['admin', 'doctor', 'receptionist'],
            },
        },
        prescriptions: {
            path: '/prescriptions',
            metadata: {
                title: 'Prescriptions',
                description: 'View and manage prescriptions',
                icon: 'FileText',
                requiresAuth: true,
                allowedRoles: ['admin', 'doctor'],
            },
        },
        billing: {
            path: '/billing',
            metadata: {
                title: 'Billing',
                description: 'Manage bills and payments',
                icon: 'DollarSign',
                requiresAuth: true,
                allowedRoles: ['admin', 'doctor', 'receptionist'],
            },
        },
        reports: {
            path: '/reports',
            metadata: {
                title: 'Reports',
                description: 'View clinic reports and analytics',
                icon: 'BarChart',
                requiresAuth: true,
                allowedRoles: ['admin', 'doctor'],
            },
        },
        settings: {
            path: '/settings',
            metadata: {
                title: 'Settings',
                description: 'Application settings',
                icon: 'Settings',
                requiresAuth: true,
                allowedRoles: ['admin'],
            },
        },
        users: {
            path: '/users',
            metadata: {
                title: 'Users',
                description: 'Manage platform users',
                icon: 'UserCog',
                requiresAuth: true,
                allowedRoles: ['admin'],
            },
        },
    },
};

/**
 * Helper to get route by key
 */
export function getRoute(key: string): string {
    const publicRoute = routesConfig.public[key as keyof typeof routesConfig.public];
    const protectedRoute = routesConfig.protected[key as keyof typeof routesConfig.protected];

    return publicRoute?.path || protectedRoute?.path || '/';
}

/**
 * Helper to check if user has access to route
 */
export function hasRouteAccess(routeKey: string, userRole: string): boolean {
    const route = routesConfig.protected[routeKey as keyof typeof routesConfig.protected];

    if (!route) return false;
    if (!route.metadata.allowedRoles) return true;

    return route.metadata.allowedRoles.includes(userRole);
}
