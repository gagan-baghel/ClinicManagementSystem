export const brandConfig = {
  name: "MediFlow",
  portalTitle: "MediFlow Portal",
  logo: {
    // Company-provided logo can be dropped in /public/logo.svg or provided through env.
    src: process.env.NEXT_PUBLIC_BRAND_LOGO_SRC || "/logo.svg",
    alt: "MediFlow logo",
  },
} as const

