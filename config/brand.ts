export const brandConfig = {
  name: "MediFlow",
  portalTitle: "MediFlow Portal",
  logo: {
    // Company-provided logo can be overridden through env. Fall back to the bundled PNG asset.
    src: process.env.NEXT_PUBLIC_BRAND_LOGO_SRC || "/logo.png",
    alt: "MediFlow logo",
  },
} as const
