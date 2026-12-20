# Orbit hero

Open `/?hero=orbit` in the running catalog, or `/?hero=orbit&lang=en` for English. `/` still uses the existing campaign. The variant uses the same catalog, current slide, starting price, booking trigger, language picker and offline pricelist fallback as the default. Selecting a category or pausing an animation does not confirm or reserve a date.

## Component and assets

`?hero=orbit` and `?pricing=vitra` share the Rose Gold palette in `src/rose-gold.css`. The hero background `public/rose-gold.webp` is a local render of the supplied `Rose gold.jsx` FLOW export at its starting frame (2048 x 1410). The gallery intro uses the same four stops and FLOW parameters via the existing `SilkFlow` renderer. The full generator is not bundled. The portrait remains a separate masked layer.

On desktop the Orbit ribbon follows the hero's scroll progress and fades before the portrait leaves. Gallery photos settle into place once, leaving price and booking controls stationary. Reduced motion, Save-Data and the pause control disable these effects. The default campaign and Studio do not use the new palette.

The [Orbit Cards Hero by floodesign](https://21st.dev/@floodesign/components/orbit-cards-hero) is the visual reference. The adaptation retains the tilted cylinder, curved card faces, photo tiles and adjustable seconds per turn. It replaces the fixed 1440px stage, HTML injection and per-frame DOM writes with responsive CSS and typed React. Each SVG slice references one card definition. Only the spin container rotates. It stops when paused, out of view or in a hidden tab. Reduced motion has no spinning animation; the booking site also keeps the mobile ring still. The real title, prices and controls do not rotate.

- Import `OrbitHero` from `@/components/ui/orbit-cards-hero`. It accepts the two title lines, subtitle (literal `\n` supported), CTA labels and URLs, portrait, decorative labels and detail photos. `children` replaces the sample content; `playing` delegates playback to the site's existing pause button. `ringSeconds` defaults to 46. No context provider or animation package is required.
- `src/components/ui/demo.tsx` is an isolated usage example with a [verified Unsplash portrait](https://images.unsplash.com/photo-1506794778202-cad84cf45f1d). It isn't imported by the public app. No external image request, new icon library, stock model, embedded font, or fictional endorsement is needed on the booking page. Its actions keep the existing Kubai icons and wordmark.
- The four `public/looks/orbit-*-mask.png` files are alpha mattes made locally with Apple Vision person segmentation. The Moments uses `softly-sculpted-853.webp`; the others use their corresponding `the-*-portrait-853.webp` files. The originals are not retouched. The mask uses the same `cover` sizing and focal point as the responsive photograph; the page's gradient shows through around the subject. `orbit-pearl-detail.webp` and `orbit-final-touch.webp` are narrow crops of the matching supplied 480px images. See `docs/looks-provenance` for source records. New portrait compositions need matching mattes.

## Project setup

This is the existing Vite/React app, not a new shadcn project. The components directory already **is** `src/components/ui`, mapped to `@/components/ui` by Vite and TypeScript. Keep reusable registry components there so demo imports and future CLI additions resolve to one place; don't create a second top-level `components/ui`. Global styles are in `src/styles.css`; the catalog also loads `src/homepage.css` and `src/campaign.css`. The hero's scoped CSS is next to its TSX.

TypeScript and the React types are dev dependencies. Run `npm ci` for a clean installation and `npx tsc --noEmit` to check the client. This component needs React and CSS, not Tailwind utilities. `tailwind-merge` on its own is not a Tailwind compiler.

**Optional: to adopt the full shadcn CLI and Tailwind v4 later**, in this project (not the parent directory):

1. Run `npm install -D tailwindcss @tailwindcss/vite`. Import `tailwindcss` from `@tailwindcss/vite` and add `tailwindcss()` to the existing `plugins` array in `vite.config.js`; preserve the catalog-entry plugin, proxy, alias and both HTML entries.
2. Create `src/shadcn.css` with `@import "tailwindcss";` and import it in the new Tailwind-powered entry. Tailwind Preflight changes global defaults: don't add it to both existing pages without checking forms, Studio and Astryx. To emit utilities without the reset, import `tailwindcss/theme.css` into `layer(theme)` and `tailwindcss/utilities.css` into `layer(utilities)` instead.
3. Run `npx shadcn@latest init` **in the existing Vite project**, choose TypeScript, use `src/shadcn.css` as the stylesheet, and verify `components.json` points `aliases.ui` to `@/components/ui` and `aliases.utils` to `@/lib/utils`. Check the generated diff before adopting its global theme. `npx shadcn@latest add <component>` then writes to the same UI directory. No CLI init or global theme migration is necessary to run this hero.
