import type { ThemeConfig } from '@/types/config.types';

/**
 * Theme Configuration
 * Design tokens for colors, typography, spacing, and more
 * Based on shadcn/ui default theme with customizations for MediFlow
 */
export const themeConfig: ThemeConfig = {
    colors: {
        light: {
            primary: '222.2 47.4% 11.2%',
            'primary-foreground': '210 40% 98%',
            secondary: '210 40% 96.1%',
            'secondary-foreground': '222.2 47.4% 11.2%',
            accent: '210 40% 96.1%',
            'accent-foreground': '222.2 47.4% 11.2%',
            destructive: '0 84.2% 60.2%',
            'destructive-foreground': '210 40% 98%',
            muted: '210 40% 96.1%',
            'muted-foreground': '215.4 16.3% 46.9%',
            card: '0 0% 100%',
            'card-foreground': '222.2 84% 4.9%',
            popover: '0 0% 100%',
            'popover-foreground': '222.2 84% 4.9%',
            border: '214.3 31.8% 91.4%',
            input: '214.3 31.8% 91.4%',
            ring: '222.2 84% 4.9%',
            background: '0 0% 100%',
            foreground: '222.2 84% 4.9%',
        },
        dark: {
            primary: '210 40% 98%',
            'primary-foreground': '222.2 47.4% 11.2%',
            secondary: '217.2 32.6% 17.5%',
            'secondary-foreground': '210 40% 98%',
            accent: '217.2 32.6% 17.5%',
            'accent-foreground': '210 40% 98%',
            destructive: '0 62.8% 30.6%',
            'destructive-foreground': '210 40% 98%',
            muted: '217.2 32.6% 17.5%',
            'muted-foreground': '215 20.2% 65.1%',
            card: '222.2 84% 4.9%',
            'card-foreground': '210 40% 98%',
            popover: '222.2 84% 4.9%',
            'popover-foreground': '210 40% 98%',
            border: '217.2 32.6% 17.5%',
            input: '217.2 32.6% 17.5%',
            ring: '212.7 26.8% 83.9%',
            background: '222.2 84% 4.9%',
            foreground: '210 40% 98%',
        },
    },

    semantic: {
        success: '142.1 76.2% 36.3%',
        warning: '38 92% 50%',
        error: '0 84.2% 60.2%',
        info: '221.2 83.2% 53.3%',
    },

    typography: {
        fontFamily: {
            sans: [
                'Inter',
                'system-ui',
                '-apple-system',
                'BlinkMacSystemFont',
                'Segoe UI',
                'Roboto',
                'Helvetica Neue',
                'Arial',
                'sans-serif',
            ],
            mono: [
                'JetBrains Mono',
                'Fira Code',
                'Consolas',
                'Monaco',
                'Courier New',
                'monospace',
            ],
        },
        fontSize: {
            xs: '0.75rem',    // 12px
            sm: '0.875rem',   // 14px
            base: '1rem',     // 16px
            lg: '1.125rem',   // 18px
            xl: '1.25rem',    // 20px
            '2xl': '1.5rem',  // 24px
            '3xl': '1.875rem', // 30px
            '4xl': '2.25rem', // 36px
            '5xl': '3rem',    // 48px
        },
        fontWeight: {
            normal: '400',
            medium: '500',
            semibold: '600',
            bold: '700',
        },
        lineHeight: {
            tight: 1.25,
            normal: 1.5,
            relaxed: 1.75,
        },
        letterSpacing: {
            tight: '-0.025em',
            normal: '0',
            wide: '0.025em',
        },
    },

    spacing: {
        0: '0',
        1: '0.25rem',   // 4px
        2: '0.5rem',    // 8px
        3: '0.75rem',   // 12px
        4: '1rem',      // 16px
        5: '1.25rem',   // 20px
        6: '1.5rem',    // 24px
        8: '2rem',      // 32px
        10: '2.5rem',   // 40px
        12: '3rem',     // 48px
        16: '4rem',     // 64px
        20: '5rem',     // 80px
        24: '6rem',     // 96px
        32: '8rem',     // 128px
        40: '10rem',    // 160px
        48: '12rem',    // 192px
        56: '14rem',    // 224px
        64: '16rem',    // 256px
    },

    zIndex: {
        base: 0,
        dropdown: 1000,
        sticky: 1100,
        fixed: 1200,
        modalBackdrop: 1300,
        modal: 1400,
        popover: 1500,
        tooltip: 1600,
    },

    opacity: {
        disabled: 0.5,
        hover: 0.8,
        active: 0.6,
    },
};
