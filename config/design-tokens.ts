import type { DesignTokens } from '@/types/config.types';

/**
 * Design Tokens
 * Reusable design system tokens for borders, shadows, animations, and sizes
 */
export const designTokens: DesignTokens = {
    borderRadius: {
        none: '0',
        sm: '0.125rem',   // 2px
        md: '0.375rem',   // 6px
        lg: '0.5rem',     // 8px
        xl: '0.75rem',    // 12px
        '2xl': '1rem',    // 16px
        full: '9999px',
    },

    shadows: {
        none: 'none',
        sm: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
        md: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
        lg: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)',
        xl: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
        '2xl': '0 25px 50px -12px rgb(0 0 0 / 0.25)',
        inner: 'inset 0 2px 4px 0 rgb(0 0 0 / 0.05)',
    },

    animations: {
        duration: {
            fast: '150ms',
            normal: '300ms',
            slow: '500ms',
        },
        easing: {
            linear: 'linear',
            easeIn: 'cubic-bezier(0.4, 0, 1, 1)',
            easeOut: 'cubic-bezier(0, 0, 0.2, 1)',
            easeInOut: 'cubic-bezier(0.4, 0, 0.2, 1)',
        },
        transition: {
            all: 'all 300ms cubic-bezier(0.4, 0, 0.2, 1)',
            colors: 'color 300ms cubic-bezier(0.4, 0, 0.2, 1), background-color 300ms cubic-bezier(0.4, 0, 0.2, 1), border-color 300ms cubic-bezier(0.4, 0, 0.2, 1)',
            opacity: 'opacity 300ms cubic-bezier(0.4, 0, 0.2, 1)',
            transform: 'transform 300ms cubic-bezier(0.4, 0, 0.2, 1)',
        },
    },

    sizes: {
        icon: {
            xs: '1rem',     // 16px
            sm: '1.25rem',  // 20px
            md: '1.5rem',   // 24px
            lg: '2rem',     // 32px
            xl: '2.5rem',   // 40px
        },
        avatar: {
            sm: '2rem',     // 32px
            md: '2.5rem',   // 40px
            lg: '3rem',     // 48px
            xl: '4rem',     // 64px
        },
        input: {
            sm: '2rem',     // 32px
            md: '2.5rem',   // 40px
            lg: '3rem',     // 48px
        },
    },
};
