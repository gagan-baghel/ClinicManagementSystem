/**
 * Configuration Hooks
 * Type-safe hooks to access centralized configuration
 */

import { useCallback } from 'react';
import { config } from '@/config';
import type {
    AppConfig,
    ThemeConfig,
    DesignTokens,
    BreakpointConfig,
    RoutesConfig,
    FeatureConfig,
} from '@/types/config.types';

/**
 * Hook to access app configuration
 */
export function useAppConfig(): AppConfig {
    return config.app;
}

/**
 * Hook to access theme configuration
 */
export function useThemeConfig(): ThemeConfig {
    return config.theme;
}

/**
 * Hook to access design tokens
 */
export function useDesignTokens(): DesignTokens {
    return config.designTokens;
}

/**
 * Hook to access breakpoints configuration
 */
export function useBreakpoints(): BreakpointConfig {
    return config.breakpoints;
}

/**
 * Hook to access routes configuration
 */
export function useRoutes(): RoutesConfig {
    return config.routes;
}

/**
 * Hook to access features configuration
 */
export function useFeatures(): FeatureConfig {
    return config.features;
}

/**
 * Hook to check if a feature is enabled
 */
export function useFeatureFlag(flag: keyof FeatureConfig['flags']): boolean {
    return config.features.flags[flag] ?? false;
}

/**
 * Hook to get an API endpoint
 */
export function useApiEndpoint(endpoint: keyof FeatureConfig['api']): string {
    return config.features.api[endpoint];
}

/**
 * Hook to get a route path
 */
export function useRoute(key: string): string {
    const routes = config.routes;
    const publicRoute = routes.public[key as keyof typeof routes.public];
    const protectedRoute = routes.protected[key as keyof typeof routes.protected];

    return publicRoute?.path || protectedRoute?.path || '/';
}

/**
 * Hook to check route access for a user role
 */
export function useRouteAccess() {
    const routes = config.routes;

    const hasAccess = useCallback((routeKey: string, userRole: string): boolean => {
        const route = routes.protected[routeKey as keyof typeof routes.protected];

        if (!route) return false;
        if (!route.metadata.allowedRoles) return true;

        return route.metadata.allowedRoles.includes(userRole);
    }, [routes]);

    return hasAccess;
}

/**
 * Hook to get current breakpoint (client-side only)
 */
export function useCurrentBreakpoint(): string {
    if (typeof window === 'undefined') return 'md';

    const width = window.innerWidth;
    const breakpoints = config.breakpoints;

    if (width >= breakpoints['2xl'].min) return '2xl';
    if (width >= breakpoints.xl.min) return 'xl';
    if (width >= breakpoints.lg.min) return 'lg';
    if (width >= breakpoints.md.min) return 'md';
    if (width >= breakpoints.sm.min) return 'sm';
    return 'xs';
}

/**
 * Hook to check if current viewport matches a breakpoint
 */
export function useMediaQuery(breakpoint: keyof BreakpointConfig): boolean {
    if (typeof window === 'undefined') return false;

    const width = window.innerWidth;
    const breakpoints = config.breakpoints;

    return width >= breakpoints[breakpoint].min;
}
