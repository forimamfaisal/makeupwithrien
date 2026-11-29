# byriendiaa Design System

## Identity & Surface Modes

- **Brand:** `byriendiaa` (makeup artistry by Rien, South & Central Jakarta, by appointment).
- **Public storefront (`/` and `/pricelists/*`):** Service showcase and appointment request flow (**Persuade / Experience**). Defaults to Indonesian (`lang="id"`), supports `?lang=en`. Light theme only (`color-scheme: light`).
- **Private Studio (`/studio`):** Owner workspace for bookings, invoices, payments, expenses, services, availability, and settings (**Operate**). English only, light theme.
- **Private client documents (`/booking/:token`, `/invoice/:token`):** Status, change requests, and printable/PDF invoice views.

## Brand Icon

- **Motif & style:** Custom `melati` (Indonesian bridal jasmine blossom) brand mark built in the Kubai Icons Layered Animated style (`src/brand-icon.jsx`, rendered inside `Logo` in `src/ui-shared.jsx`). Intentionally hidden in `.client-app .client-header` (wordmark-only storefront header in `src/homepage.css`) and shown in `.client-footer`, Studio sidebar and login, `PublicBooking`, and `InvoicePaper`.
- **Layers (`viewBox="0 -2 31 29"`):**
  - **Back corolla:** 6-petal outer jasmine silhouette filled with a smooth vertical gradient derived from `#7a3028` (`#AB7D78` to `#9C645F`), warm drop shadow (`dy="2"`, `stdDeviation="2"`, `#A5736D` at `0.21` opacity), top inner glow (`dy="0.7"`, `stdDeviation="0.35"`, white overlay at `0.5` opacity), and a masked 1-unit `#7A3028` outside stroke (`stroke-width="2"` clipped by a `userSpaceOnUse` knockout mask so the stroke never cuts into the petal fill).
  - **Inner petals:** Pure white (`#FFFFFF`) 6-petal blossom with no stroke.
  - **Front heart:** Blush-pearl center circle (`#D8C2BF` to `#C09B99`), top inner glow, and masked 1-unit `#7A3028` outside stroke.
- **Palette derivation & isolation:** All gradient stops, outside strokes, and shadow color derive programmatically from `--accent` (`#7a3028`) via the Kubai tint formula. Each mounted `<BrandIcon>` generates sanitized per-instance `useId()` IDs for its `<defs>` gradients, filters, and masks so multiple logos on a page never collide.
- **Interactive hover motion & reduced motion:** Pointer hover on `.logo` (gated on `e.pointerType !== "touch"` to avoid sticky hover on touch devices) runs an interruptible `460ms` `cubic-bezier(0.22, 1, 0.36, 1)` `requestAnimationFrame` interpolation directly on SVG group refs (`rot: 0` to `30deg`, outer scale `1` to `1.05`, inner petal scale `1` to `1.08`, heart scale `1` to `0.94`, vertical lift `dy: 0` to `-0.5` with heart parallax `dy * 1.4`). Under `(prefers-reduced-motion: reduce)`, transforms snap straight to the target state without running `rAF`. Decorative SVG markup sets `aria-hidden="true"` and `focusable="false"`. In `@media print`, shadow and overlay glow filters are disabled so printed invoices render as crisp vectors.
- **Static favicon & PWA assets:** `public/icon.svg` (192x192 rounded Blush Porcelain tile `#FFFDFC -> #F8F2F1 -> #EFE1DE`, `rx="42"`, `#DFCECA` hairline border framing the layered `melati` blossom), `public/icon-192.png` (192x192), and `public/icon-512.png` (512x512), linked from `home.html`, `index.html`, and `public/manifest.webmanifest`.

## Color Tokens

Palette: **Blush Porcelain & Terracotta Mahogany**. Defined in `:root` inside `src/styles.css`. Zero hard-coded hex colors appear in stylesheets outside `:root`, except 8 critical-paint `var(..., fallback)` values in `src/homepage.css` that mirror `:root` before `src/styles.css` loads.

| Token | Value | Role | Verified Contrast |
|---|---|---|---|
| `--bg` / `--pale` | `#f8f2f1` | Page ground (blush porcelain) | Surface ground |
| `--surface` | `#fffdfc` | Cards, panels, modals, invoice paper | Elevated surface |
| `--soft` | `#efe1de` | Tinted sections, active chips, summary boxes | Tinted surface |
| `--text` | `#2a1d1b` | Primary espresso-mahogany ink | 14.70:1 on `--bg`, 16.05:1 on `--surface`, 12.79:1 on `--soft` |
| `--text-muted` | `#644f4b` | Secondary copy, metadata, placeholders | 6.87:1 on `--bg`, 7.50:1 on `--surface`, 5.97:1 on `--soft` |
| `--accent` | `#7a3028` | Terracotta-mahogany accent, primary CTA fill, focus rings, active borders | 8.31:1 on `--bg`, 9.08:1 on `--surface`, 7.23:1 on `--soft` |
| `--accent-hover` | `#5b211b` | Primary button hover/active state and active inline booking link | 11.30:1 on `--bg`, 12.34:1 on `--surface` |
| `--accent-fg` | `#fdf9f8` | Text on `--accent`, `--accent-hover`, and `--dark` | 8.80:1 on `--accent`, 11.97:1 on `--accent-hover`, 16.02:1 on `--dark` |
| `--control-border` | `#826a65` | Interactive control borders (inputs, selects, filters, secondary buttons) | 4.52:1 on `--bg`, 4.93:1 on `--surface`, 3.93:1 on `--soft` (passes WCAG 1.4.11) |
| `--border` | `#dfceca` | Hairline structural dividers and non-interactive card borders | Structural divider |
| `--warm` | `#bca099` | Header rule, scrollbar thumb | Accent trim |
| `--dark` | `#261b19` | Toast surface and portrait backdrop | Dark surface |
| `--success` / `--success-bg` | `#2e6248` / `#ecf5f0` | Confirmed, paid, open slot indicators | 6.39:1 on `--success-bg`, 7.00:1 on `--surface` |
| `--warning` / `--warning-bg` | `#7a5015` / `#fbf2e2` | Pending, unpaid, part-paid status badges | 6.33:1 on `--warning-bg`, 6.94:1 on `--surface` |
| `--error` / `--error-bg` | `#a82c2c` / `#feeeed` | Validation errors, cancelled, overdue badges | 6.10:1 on `--error-bg`, 6.76:1 on `--surface` |
| `--shadow` / `--overlay` | `0 12px 36px #2a1d1b24` / `#261b19b3` | Elevation shadow and modal backdrop scrim | Depth and scrim |

## Typography

- **Public editorial display (`--home-display`):** `"Newsreader", Georgia, serif` (self-hosted `/fonts/newsreader-latin.woff2`, weight `425`, `font-display: optional`) on `.client-app` and `#catalog-startup` display headings (`h1`, `h2`, `h3` in service ledger, brand wordmark).
- **Operational display (`--display`):** `Georgia, serif` for dialogs (`BookingModal`), Studio workspace, invoices, and pricelist reader headings.
- **Body & UI (`--font`):** `-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`, `14px` base (`16px` on inputs at `<= 600px` and coarse pointers to prevent iOS zoom).
- **Numerals:** `font-variant-numeric: tabular-nums` on all prices, invoice tables, stat cards, and payment summaries.

## Layout, Breakpoints & Touch Targets

- **Stylesheet architecture:**
  - `src/styles.css`: base tokens, shared primitives, header, portfolio, pricelist cards, booking modal.
  - `src/homepage.css`: approved B2 portrait gallery and editorial service ledger.
  - `src/studio.css`: lazy-loaded with `Studio` (`src/studio.jsx`).
  - `src/documents.css`: lazy-loaded with `InvoicePaper`, `PublicInvoice`, `PublicBooking`, and `Studio` (including `@media print`).
  - `src/price-guide.css`: lazy-loaded with `PriceGuide`.
  - `src/motion.css`: `@starting-style` arrivals, pointer micro-interactions, reduced-motion fallbacks.
- **Breakpoints:** `max-width` queries are ordered strictly descending (`1200px`, `1100px`, `960px`, `680px`, `640px`, `600px`, `480px`, `390px`, `370px`, `360px`, `359px`).
- **Touch targets:** All interactive controls enforce `min-height: 44px` (`24x24px` checkboxes inside `44px` label rows). Base layer sets `cursor: pointer` on enabled interactive elements and `cursor: not-allowed` on disabled controls.

## Motion & Accessibility

- **Input-aware motion:** `src/main.jsx` sets `data-input="pointer"` or `"keyboard"` on `<html>`. Keyboard actions suppress transitions (`transition: none`).
- **Reduced motion:** `@media (prefers-reduced-motion: reduce)` limits entrance to a `120ms` opacity fade and disables pointer press/hover transforms.
- **Semantics:** Native `<dialog>` for modals with opener focus restoration, `<a href>` for all route transitions, `aria-hidden="true"` on all decorative Lucide SVGs, and native CSS `scroll-snap-type: x mandatory` on `#portrait-rail`.
