# Merged Design Language: Clinical Indigo

## Source Blend
- `Hospital-management-system (Community)` contributed:
  - compact admin dashboard density
  - lavender/indigo utility accents
  - form-first operational layouts
- `MEDDICAL - Hospital website template (Community)` contributed:
  - clean white and medical-blue trust palette
  - editorial hero rhythm
  - spacious section framing

## Direction
- Name: `Clinical Indigo`
- Positioning: product-grade hospital operations UI with calm, clinical clarity.
- Tone: trustworthy, orderly, and professional; avoid playful consumer styling.

## Tokens
- Primary: indigo (`hsl(229 48% 42%)`)
- Secondary surfaces: light periwinkle (`hsl(224 68% 95%)`)
- Accent: medical sky (`hsl(196 90% 92%)`)
- Canvas: soft cool background (`hsl(222 71% 98%)`)
- Radius: `0.8rem`
- Typography:
  - Headings: `Poppins`
  - Body/UI: `Manrope`

## UI Rules
- Use white translucent cards over a soft gradient canvas.
- Keep borders subtle and cool-toned.
- Reserve strong indigo fills for hierarchy anchors (sidebar, primary CTA, key status cards).
- Keep spacing predictable: 4/6/8/12/16 rhythm.
- Keep information density high in data surfaces, but avoid visual crowding.

## Implemented in this pass
- Global token + typography system
- Light-mode-first app shell
- Login page visual system
- Dashboard layout header and sidebar
- Dashboard overview cards/activity composition

## Next implementation slices
1. Appointments table + queue cards with the same density/contrast model.
2. Patient details and billing screens with standardized section headers.
3. Reports page charts and KPI cards re-skinned to the same token set.
