# MediFlow Configuration System

## Overview

MediFlow uses a **centralized configuration system** that provides a single source of truth for all application settings, design tokens, and theme configuration. This system follows SOLID principles, DRY, and separation of concerns to ensure maintainability and scalability.

## Architecture

```
config/
├── index.ts                    # Main export & aggregation
├── app.config.ts              # App metadata (name, logo, contact)
├── theme.config.ts            # Theme tokens (colors, typography, spacing)
├── design-tokens.ts           # Design system (shadows, borders, animations)
├── breakpoints.config.ts      # Responsive breakpoints
├── routes.config.ts           # Route definitions & RBAC
└── features.config.ts         # Feature flags & API endpoints

lib/
└── use-config.ts             # Configuration hooks

types/
└── config.types.ts           # TypeScript types
```

## Configuration Files

### 1. App Configuration (`app.config.ts`)

Application metadata and branding:

```typescript
import { useAppConfig } from '@/lib/use-config';

function MyComponent() {
  const { name, logo, contact } = useAppConfig();
  
  return (
    <div>
      <img src={logo.light} alt={name} />
      <p>{contact.email}</p>
    </div>
  );
}
```

**Contains:**
- App name, description, version
- Logo paths (light, dark, icon, favicon)
- Contact information
- Social media links
- Legal URLs (terms, privacy)

---

### 2. Theme Configuration (`theme.config.ts`)

Design tokens for theming:

```typescript
import { useThemeConfig } from '@/lib/use-config';

function MyComponent() {
  const { colors, typography, spacing, zIndex } = useThemeConfig();
  
  return (
    <div style={{
      fontFamily: typography.fontFamily.sans.join(', '),
      padding: spacing[4],
      zIndex: zIndex.modal,
    }}>
      Content
    </div>
  );
}
```

**Contains:**
- Color palettes (light & dark themes)
- Semantic colors (success, warning, error, info)
- Typography (fonts, sizes, weights, line heights)
- Spacing scale (4px base)
- Z-index layers
- Opacity values

---

### 3. Design Tokens (`design-tokens.ts`)

Reusable design system tokens:

```typescript
import { useDesignTokens } from '@/lib/use-config';

function MyComponent() {
  const { borderRadius, shadows, animations, sizes } = useDesignTokens();
  
  return (
    <div style={{
      borderRadius: borderRadius.lg,
      boxShadow: shadows.md,
      transition: animations.transition.all,
    }}>
      Content
    </div>
  );
}
```

**Contains:**
- Border radius scale
- Box shadows (elevation system)
- Animation timings & easings
- Transition definitions
- Component sizes (icons, avatars, inputs)

---

### 4. Breakpoints Configuration (`breakpoints.config.ts`)

Responsive breakpoints:

```typescript
import { useBreakpoints, useMediaQuery } from '@/lib/use-config';

function MyComponent() {
  const breakpoints = useBreakpoints();
  const isDesktop = useMediaQuery('lg');
  
  return (
    <div>
      {isDesktop ? <DesktopView /> : <MobileView />}
    </div>
  );
}
```

**Contains:**
- Breakpoint definitions (xs, sm, md, lg, xl, 2xl)
- Container max-widths
- Media query helpers

---

### 5. Routes Configuration (`routes.config.ts`)

Centralized route definitions with RBAC:

```typescript
import { useRoute, useRouteAccess } from '@/lib/use-config';

function Navigation({ userRole }) {
  const dashboardPath = useRoute('dashboard');
  const hasAccess = useRouteAccess();
  
  if (!hasAccess('reports', userRole)) {
    return null; // User doesn't have access
  }
  
  return <Link href={dashboardPath}>Dashboard</Link>;
}
```

**Contains:**
- Public routes (login, register)
- Protected routes (dashboard, patients, etc.)
- Route metadata (title, description, icon)
- Role-based access control

---

### 6. Features Configuration (`features.config.ts`)

Feature flags and environment settings:

```typescript
import { useFeatureFlag, useApiEndpoint } from '@/lib/use-config';

function MyFeature() {
  const isEnabled = useFeatureFlag('enableReports');
  const apiBase = useApiEndpoint('base');
  
  if (!isEnabled) return null;
  
  return <ReportsView apiUrl={apiBase} />;
}
```

**Contains:**
- Feature toggles
- API endpoints
- Pagination settings
- Cache configuration
- Rate limit settings

---

## Available Hooks

### Configuration Hooks

```typescript
import {
  useAppConfig,       // Access app metadata
  useThemeConfig,     // Access theme tokens
  useDesignTokens,    // Access design tokens
  useBreakpoints,     // Access breakpoints
  useRoutes,          // Access routes
  useFeatures,        // Access features
} from '@/lib/use-config';
```

### Utility Hooks

```typescript
import {
  useFeatureFlag,     // Check if feature is enabled
  useApiEndpoint,     // Get API endpoint URL
  useRoute,           // Get route path by key
  useRouteAccess,     // Check route access for role
  useCurrentBreakpoint, // Get current breakpoint
  useMediaQuery,      // Check if viewport matches breakpoint
} from '@/lib/use-config';
```

---

## Tailwind Integration

The Tailwind configuration automatically imports and uses centralized tokens:

```typescript
// tailwind.config.ts
import { themeConfig } from "./config/theme.config";
import { designTokens } from "./config/design-tokens";
import { breakpointsConfig } from "./config/breakpoints.config";

// All tokens are automatically available in Tailwind classes
```

**Usage in components:**

```tsx
<div className="bg-primary text-primary-foreground rounded-lg shadow-md p-4">
  Content
</div>
```

---

## CSS Variables

Colors are exposed as CSS custom properties in `globals.css`:

```css
:root {
  --background: 0 0% 100%;
  --foreground: 222.2 84% 4.9%;
  --primary: 222.2 47.4% 11.2%;
  /* ... */
}

.dark {
  --background: 222.2 84% 4.9%;
  --foreground: 210 40% 98%;
  --primary: 210 40% 98%;
  /* ... */
}
```

---

## Type Safety

All configuration is fully type-safe:

```typescript
import type { AppConfig, ThemeConfig, DesignTokens } from '@/types/config.types';

// TypeScript will enforce correct usage
const config: AppConfig = {
  name: 'MediFlow', // ✅ Correct
  name: 123,        // ❌ Type error
};
```

---

## Best Practices

### ✅ DO

```typescript
// Use configuration hooks
const { spacing } = useThemeConfig();
<div style={{ padding: spacing[4] }}>Content</div>

// Use Tailwind classes (which use config)
<div className="p-4">Content</div>

// Check feature flags
const isEnabled = useFeatureFlag('enableReports');
if (isEnabled) { /* ... */ }
```

### ❌ DON'T

```typescript
// Don't hardcode values
<div style={{ padding: '16px' }}>Content</div>

// Don't hardcode colors
<div style={{ color: '#000000' }}>Content</div>

// Don't hardcode routes
<Link href="/dashboard">Dashboard</Link>
```

---

## Adding New Configuration

### 1. Add to Type Definition

```typescript
// types/config.types.ts
export interface AppConfig {
  // ... existing fields
  newField: string; // Add new field
}
```

### 2. Add to Configuration File

```typescript
// config/app.config.ts
export const appConfig: AppConfig = {
  // ... existing fields
  newField: 'value',
};
```

### 3. Use in Components

```typescript
const { newField } = useAppConfig();
```

---

## Theme Switching

To add theme switching:

```typescript
import { useTheme } from 'next-themes';

function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  
  return (
    <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
      Toggle Theme
    </button>
  );
}
```

---

## Environment-Specific Overrides

For environment-specific settings:

```typescript
// config/features.config.ts
export const featuresConfig: FeatureConfig = {
  api: {
    base: process.env.NEXT_PUBLIC_API_URL || '/api',
    // ...
  },
};
```

---

## Performance

- **Zero runtime overhead** for static tokens
- **Tree-shakeable** - unused config is not bundled
- **Memoized hooks** - no unnecessary re-renders
- **Type-safe** - compile-time error checking

---

## Migration Guide

### From Hardcoded Values

**Before:**
```typescript
<div style={{ padding: '16px', borderRadius: '8px' }}>
  Content
</div>
```

**After:**
```typescript
const { spacing } = useThemeConfig();
const { borderRadius } = useDesignTokens();

<div style={{ padding: spacing[4], borderRadius: borderRadius.lg }}>
  Content
</div>
```

Or use Tailwind:
```typescript
<div className="p-4 rounded-lg">
  Content
</div>
```

---

## Summary

The centralized configuration system provides:

✅ **Single source of truth** for all settings  
✅ **Type-safe** access to all tokens  
✅ **Environment-agnostic** (works everywhere)  
✅ **Extensible** for future needs  
✅ **Performance optimized** with zero overhead  
✅ **SOLID principles** compliant  
✅ **DRY** - no duplication  
✅ **Separation of concerns**  

All components should consume configuration through hooks or Tailwind classes, never hardcoded values.
