import type { Config } from "tailwindcss";
import { themeConfig } from "./config/theme.config";
import { designTokens } from "./config/design-tokens";
import { breakpointsConfig } from "./config/breakpoints.config";

/**
 * Tailwind Configuration
 * Integrated with centralized design tokens from config/
 */
const config: Config = {
	darkMode: ["class"],
	content: [
		"./pages/**/*.{js,ts,jsx,tsx,mdx}",
		"./components/**/*.{js,ts,jsx,tsx,mdx}",
		"./app/**/*.{js,ts,jsx,tsx,mdx}",
		"*.{js,ts,jsx,tsx,mdx}"
	],
	theme: {
		// Breakpoints from centralized config
		screens: {
			xs: `${breakpointsConfig.xs.min}px`,
			sm: `${breakpointsConfig.sm.min}px`,
			md: `${breakpointsConfig.md.min}px`,
			lg: `${breakpointsConfig.lg.min}px`,
			xl: `${breakpointsConfig.xl.min}px`,
			'2xl': `${breakpointsConfig['2xl'].min}px`,
		},
		extend: {
			// Colors from centralized theme config (using CSS variables)
			colors: {
				background: 'hsl(var(--background))',
				foreground: 'hsl(var(--foreground))',
				card: {
					DEFAULT: 'hsl(var(--card))',
					foreground: 'hsl(var(--card-foreground))'
				},
				popover: {
					DEFAULT: 'hsl(var(--popover))',
					foreground: 'hsl(var(--popover-foreground))'
				},
				primary: {
					DEFAULT: 'hsl(var(--primary))',
					foreground: 'hsl(var(--primary-foreground))'
				},
				secondary: {
					DEFAULT: 'hsl(var(--secondary))',
					foreground: 'hsl(var(--secondary-foreground))'
				},
				muted: {
					DEFAULT: 'hsl(var(--muted))',
					foreground: 'hsl(var(--muted-foreground))'
				},
				accent: {
					DEFAULT: 'hsl(var(--accent))',
					foreground: 'hsl(var(--accent-foreground))'
				},
				destructive: {
					DEFAULT: 'hsl(var(--destructive))',
					foreground: 'hsl(var(--destructive-foreground))'
				},
				border: 'hsl(var(--border))',
				input: 'hsl(var(--input))',
				ring: 'hsl(var(--ring))',
				// Semantic colors from config
				success: `hsl(${themeConfig.semantic.success})`,
				warning: `hsl(${themeConfig.semantic.warning})`,
				error: `hsl(${themeConfig.semantic.error})`,
				info: `hsl(${themeConfig.semantic.info})`,
				chart: {
					'1': 'hsl(var(--chart-1))',
					'2': 'hsl(var(--chart-2))',
					'3': 'hsl(var(--chart-3))',
					'4': 'hsl(var(--chart-4))',
					'5': 'hsl(var(--chart-5))'
				},
				sidebar: {
					DEFAULT: 'hsl(var(--sidebar-background))',
					foreground: 'hsl(var(--sidebar-foreground))',
					primary: 'hsl(var(--sidebar-primary))',
					'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
					accent: 'hsl(var(--sidebar-accent))',
					'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
					border: 'hsl(var(--sidebar-border))',
					ring: 'hsl(var(--sidebar-ring))'
				}
			},
			// Font family from centralized config
			fontFamily: {
				sans: themeConfig.typography.fontFamily.sans,
				mono: themeConfig.typography.fontFamily.mono,
			},
			// Font sizes from centralized config
			fontSize: themeConfig.typography.fontSize,
			// Font weights from centralized config
			fontWeight: themeConfig.typography.fontWeight,
			// Line heights from centralized config
			lineHeight: themeConfig.typography.lineHeight as any,
			// Letter spacing from centralized config
			letterSpacing: themeConfig.typography.letterSpacing as any,
			// Spacing from centralized config
			spacing: themeConfig.spacing as any,
			// Border radius from centralized design tokens
			borderRadius: {
				...designTokens.borderRadius,
				lg: 'var(--radius)',
				md: 'calc(var(--radius) - 2px)',
				sm: 'calc(var(--radius) - 4px)'
			},
			// Box shadows from centralized design tokens
			boxShadow: designTokens.shadows as any,
			// Z-index from centralized config
			zIndex: themeConfig.zIndex as any,
			// Opacity from centralized config
			opacity: {
				...themeConfig.opacity,
			} as any,
			// Animation durations from centralized design tokens
			transitionDuration: {
				fast: designTokens.animations.duration.fast,
				normal: designTokens.animations.duration.normal,
				slow: designTokens.animations.duration.slow,
			},
			// Animation timing functions from centralized design tokens
			transitionTimingFunction: {
				linear: designTokens.animations.easing.linear,
				in: designTokens.animations.easing.easeIn,
				out: designTokens.animations.easing.easeOut,
				'in-out': designTokens.animations.easing.easeInOut,
			},
			// Keyframes for animations
			keyframes: {
				'accordion-down': {
					from: {
						height: '0'
					},
					to: {
						height: 'var(--radix-accordion-content-height)'
					}
				},
				'accordion-up': {
					from: {
						height: 'var(--radix-accordion-content-height)'
					},
					to: {
						height: '0'
					}
				}
			},
			animation: {
				'accordion-down': 'accordion-down 0.2s ease-out',
				'accordion-up': 'accordion-up 0.2s ease-out'
			}
		}
	},
	plugins: [require("tailwindcss-animate")],
};

export default config;
