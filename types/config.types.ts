/**
 * TypeScript types for centralized application configuration
 */

// ============================================================================
// App Configuration Types
// ============================================================================

export interface AppConfig {
    name: string;
    shortName: string;
    description: string;
    version: string;
    author: string;
    logo: {
        light: string;
        dark: string;
        icon: string;
        favicon: string;
    };
    contact: {
        email: string;
        phone: string;
        address: string;
    };
    social: {
        website?: string;
        twitter?: string;
        linkedin?: string;
    };
    legal: {
        termsUrl: string;
        privacyUrl: string;
    };
}

// ============================================================================
// Theme Configuration Types
// ============================================================================

export interface ColorPalette {
    primary: string;
    'primary-foreground': string;
    secondary: string;
    'secondary-foreground': string;
    accent: string;
    'accent-foreground': string;
    destructive: string;
    'destructive-foreground': string;
    muted: string;
    'muted-foreground': string;
    card: string;
    'card-foreground': string;
    popover: string;
    'popover-foreground': string;
    border: string;
    input: string;
    ring: string;
    background: string;
    foreground: string;
}

export interface SemanticColors {
    success: string;
    warning: string;
    error: string;
    info: string;
}

export interface Typography {
    fontFamily: {
        sans: string[];
        mono: string[];
    };
    fontSize: {
        xs: string;
        sm: string;
        base: string;
        lg: string;
        xl: string;
        '2xl': string;
        '3xl': string;
        '4xl': string;
        '5xl': string;
    };
    fontWeight: {
        normal: string;
        medium: string;
        semibold: string;
        bold: string;
    };
    lineHeight: {
        tight: number;
        normal: number;
        relaxed: number;
    };
    letterSpacing: {
        tight: string;
        normal: string;
        wide: string;
    };
}

export interface Spacing {
    0: string;
    1: string;
    2: string;
    3: string;
    4: string;
    5: string;
    6: string;
    8: string;
    10: string;
    12: string;
    16: string;
    20: string;
    24: string;
    32: string;
    40: string;
    48: string;
    56: string;
    64: string;
}

export interface ZIndex {
    base: number;
    dropdown: number;
    sticky: number;
    fixed: number;
    modalBackdrop: number;
    modal: number;
    popover: number;
    tooltip: number;
}

export interface ThemeConfig {
    colors: {
        light: ColorPalette;
        dark: ColorPalette;
    };
    semantic: SemanticColors;
    typography: Typography;
    spacing: Spacing;
    zIndex: ZIndex;
    opacity: {
        disabled: number;
        hover: number;
        active: number;
    };
}

// ============================================================================
// Design Tokens Types
// ============================================================================

export interface BorderRadius {
    none: string;
    sm: string;
    md: string;
    lg: string;
    xl: string;
    '2xl': string;
    full: string;
}

export interface Shadows {
    none: string;
    sm: string;
    md: string;
    lg: string;
    xl: string;
    '2xl': string;
    inner: string;
}

export interface Animations {
    duration: {
        fast: string;
        normal: string;
        slow: string;
    };
    easing: {
        linear: string;
        easeIn: string;
        easeOut: string;
        easeInOut: string;
    };
    transition: {
        all: string;
        colors: string;
        opacity: string;
        transform: string;
    };
}

export interface Sizes {
    icon: {
        xs: string;
        sm: string;
        md: string;
        lg: string;
        xl: string;
    };
    avatar: {
        sm: string;
        md: string;
        lg: string;
        xl: string;
    };
    input: {
        sm: string;
        md: string;
        lg: string;
    };
}

export interface DesignTokens {
    borderRadius: BorderRadius;
    shadows: Shadows;
    animations: Animations;
    sizes: Sizes;
}

// ============================================================================
// Breakpoints Types
// ============================================================================

export interface Breakpoint {
    min: number;
    max?: number;
    container?: number;
}

export interface BreakpointConfig {
    xs: Breakpoint;
    sm: Breakpoint;
    md: Breakpoint;
    lg: Breakpoint;
    xl: Breakpoint;
    '2xl': Breakpoint;
}

// ============================================================================
// Routes Types
// ============================================================================

export interface RouteMetadata {
    title: string;
    description?: string;
    icon?: string;
    requiresAuth: boolean;
    allowedRoles?: string[];
}

export interface RouteConfig {
    path: string;
    metadata: RouteMetadata;
}

export interface RoutesConfig {
    public: Record<string, RouteConfig>;
    protected: Record<string, RouteConfig>;
}

// ============================================================================
// Features Types
// ============================================================================

export interface FeatureFlags {
    [key: string]: boolean;
}

export interface ApiEndpoints {
    base: string;
    auth: string;
    patients: string;
    appointments: string;
    billing: string;
    prescriptions: string;
    encounters: string;
    services: string;
    dashboard: string;
}

export interface FeatureConfig {
    flags: FeatureFlags;
    api: ApiEndpoints;
    pagination: {
        defaultPageSize: number;
        maxPageSize: number;
    };
    cache: {
        defaultTTL: number;
        maxTTL: number;
    };
    rateLimit: {
        defaultLimit: number;
        defaultWindow: number;
    };
}

// ============================================================================
// Unified Config Type
// ============================================================================

export interface Config {
    app: AppConfig;
    theme: ThemeConfig;
    designTokens: DesignTokens;
    breakpoints: BreakpointConfig;
    routes: RoutesConfig;
    features: FeatureConfig;
}
