# Vitra pricing

Open `/?hero=orbit&pricing=vitra#services` for the combined preview or `/?pricing=vitra&lang=en#services` for English with the original hero. The default `/` keeps the existing rate menu. No Studio setting or migration is required.

## How the preview works

`src/vitra-catalog.jsx` adapts Code and Chill's Vitra glass panes to the public catalog. Each category defaults to its lowest-priced active service. Radio buttons select the actual service ID. Price, duration, description and the booking modal use that same service. Changing category resets the comparison. The selected date still requires a request and studio confirmation.

`src/components/ui/vitra-glass-pricing.tsx` exports the shared grid and card, plus the standalone monthly/yearly `VitraPricing` example. The example in `src/components/ui/vitra/demo.tsx` uses a [local Unsplash landscape](https://images.unsplash.com/photo-1470770841072-f978cf4d019e?w=1600&q=80&fm=webp) to respect the site's image policy. This keeps Orbit's `demo.tsx` intact. Demo rates, the billing switch and popularity labels do not appear on the booking site.

Cards use `motion/react` springs for pointer tilt and glare, with no tilt on touch or reduced motion. The price changes immediately, without rolling through fake prices. `water` enables the SVG backdrop on fine pointers with a CSS blur fallback. The mobile row uses native scroll snap. `lucide-react` supplies the check, chevron and arrow. No new context provider is required.

## Map artwork

The two `public/jaksel-*.webp` backgrounds are local illustrations derived from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL, not addresses or service boundaries. Keep the visible credit when restyling them. The Overpass extract covers `-6.354,106.733,-6.208,106.89` and includes roads, waterways and railways. The matching PNGs, rendering script and Nano Banana 3 prompts are in the sibling `Review byriendiaa/Vitra Jaksel` design folder. Use a 16:10 desktop and 9:16 mobile image; keep the header area dark.

## Setup

Use `npm ci` then `npx tsc --noEmit`. TypeScript, React types, `motion` and `lucide-react` are declared. For a separate Vite project use `npm install motion lucide-react` and `npm install -D typescript @types/react @types/react-dom`.

Vite and TypeScript resolve `@/components/ui` to `src/components/ui`. Keeping registry components under this one directory prevents duplicate imports and lets the shadcn CLI find them. Global styles live in `src/styles.css`; the catalog adds `src/homepage.css` and `src/campaign.css`. Vitra's own CSS sits next to its component and needs no Tailwind compiler. For optional Tailwind v4 and `npx shadcn@latest init` instructions, see [Project setup](orbit-hero.md#project-setup). Do not introduce a second global reset into the catalog or Studio.
