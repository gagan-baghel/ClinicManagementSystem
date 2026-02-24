import type { BreakpointConfig } from '@/types/config.types';

/**
 * Breakpoint Configuration
 * Responsive breakpoints for mobile, tablet, and desktop views
 */
export const breakpointsConfig: BreakpointConfig = {
    xs: {
        min: 0,
        max: 639,
        container: 100, // percentage
    },
    sm: {
        min: 640,
        max: 767,
        container: 640,
    },
    md: {
        min: 768,
        max: 1023,
        container: 768,
    },
    lg: {
        min: 1024,
        max: 1279,
        container: 1024,
    },
    xl: {
        min: 1280,
        max: 1535,
        container: 1280,
    },
    '2xl': {
        min: 1536,
        container: 1536,
    },
};

/**
 * Media query helpers
 */
export const mediaQueries = {
    xs: `(min-width: ${breakpointsConfig.xs.min}px)`,
    sm: `(min-width: ${breakpointsConfig.sm.min}px)`,
    md: `(min-width: ${breakpointsConfig.md.min}px)`,
    lg: `(min-width: ${breakpointsConfig.lg.min}px)`,
    xl: `(min-width: ${breakpointsConfig.xl.min}px)`,
    '2xl': `(min-width: ${breakpointsConfig['2xl'].min}px)`,
} as const;
