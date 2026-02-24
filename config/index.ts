/**
 * Centralized Configuration Export
 * Single source of truth for all application configuration
 */

import { appConfig } from './app.config';
import { themeConfig } from './theme.config';
import { designTokens } from './design-tokens';
import { breakpointsConfig, mediaQueries } from './breakpoints.config';
import { routesConfig, getRoute, hasRouteAccess } from './routes.config';
import { featuresConfig, isFeatureEnabled, getApiEndpoint } from './features.config';
import type { Config } from '@/types/config.types';

/**
 * Unified configuration object
 */
export const config: Config = {
    app: appConfig,
    theme: themeConfig,
    designTokens,
    breakpoints: breakpointsConfig,
    routes: routesConfig,
    features: featuresConfig,
};

/**
 * Re-export individual configs for convenience
 */
export { appConfig, themeConfig, designTokens, breakpointsConfig, routesConfig, featuresConfig };

/**
 * Re-export helper functions
 */
export { mediaQueries, getRoute, hasRouteAccess, isFeatureEnabled, getApiEndpoint };

/**
 * Default export
 */
export default config;
