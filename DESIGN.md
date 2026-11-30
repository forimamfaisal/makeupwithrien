---
name: byriendiaa
description: Contemporary Beauty Campaign Lookbook for bridal, graduation, and occasion makeup artistry and Studio operations.
colors:
  carmine-lacquer: "#B81D3A"
  carmine-lacquer-deep: "#94152E"
  gallery-alabaster: "#FAF9F7"
  pure-white: "#FFFFFF"
  cool-stone: "#ECEAE5"
  lacquer-black: "#0E0D0C"
  lacquer-charcoal: "#262422"
  ink-band-surface: "#181716"
  ink-band-border: "#2C2A27"
  ink-band-muted: "#C7C3BC"
  slate-taupe: "#4A4743"
  hairline-stone: "#D8D4CC"
  control-umber: "#6E6A63"
  pine-confirmed: "#1F5E3B"
  pine-tint: "#EBF5EE"
  amber-pending: "#7A4E0D"
  amber-tint: "#FBF3E4"
  crimson-error: "#A31B2E"
  crimson-tint: "#FCECEE"
typography:
  display:
    fontFamily: "\"Bodoni Moda\", Georgia, serif"
    fontSize: "clamp(2.5rem, 4.1vw, 3.75rem)"
    fontWeight: 400
    lineHeight: 1.02
    letterSpacing: "-0.028em"
  headline:
    fontFamily: "\"Bodoni Moda\", Georgia, serif"
    fontSize: "clamp(1.875rem, 2.6vw, 2.375rem)"
    fontWeight: 400
    lineHeight: 1.04
    letterSpacing: "-0.025em"
  title:
    fontFamily: "\"Hanken Grotesk\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  body:
    fontFamily: "\"Hanken Grotesk\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0em"
  label:
    fontFamily: "\"Hanken Grotesk\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "0.04em"
rounded:
  frame: "0px"
  control: "2px"
  surface: "4px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "40px"
components:
  button-primary:
    backgroundColor: "{colors.lacquer-black}"
    textColor: "{colors.gallery-alabaster}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "12px 22px"
  button-primary-hover:
    backgroundColor: "{colors.lacquer-charcoal}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.lacquer-black}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "12px 22px"
  filter-tab-active:
    backgroundColor: "{colors.lacquer-black}"
    textColor: "{colors.gallery-alabaster}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
  input-field:
    backgroundColor: "{colors.pure-white}"
    textColor: "{colors.lacquer-black}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "11px 12px"
  surface-card:
    backgroundColor: "{colors.pure-white}"
    textColor: "{colors.lacquer-black}"
    rounded: "{rounded.surface}"
    padding: "20px"
---

# Design System: byriendiaa

## Overview

**Creative North Star: "Contemporary Beauty Campaign Lookbook"**

byriendiaa is built around uncropped campaign portraiture, sharp architectural hairlines, and crisp tonal pacing across both its public booking lookbook and its private Studio workspace. Public surfaces (Persuade, Experience, and Read modes) lead with 4:5 portrait plates on Gallery Alabaster, pair editorial Bodoni Moda display titles with Hanken Grotesk tabular pricing, and alternate cleanly between Gallery Alabaster, Cool Stone, and a full-bleed Lacquer Black portfolio and footer band.

Private Studio routes and interactive booking dialogs (Operate mode) share the exact same token vocabulary while shifting display headings out of editorial serif into crisp Hanken Grotesk operational headings so schedules, IDR totals, payment history, and client details stay immediately scannable.

**Key Characteristics:**
- Uncropped 4:5 and 2:3 makeup campaign photography with zero rounded corners (`0px`) and zero decorative overlays obscuring faces.
- Self-hosted local WOFF2 typography (`Bodoni Moda` for display headings and wordmarks; `Hanken Grotesk` for UI, dialogs, forms, and tabular figures) with zero external font CDN calls.
- Tonal band architecture alternating Gallery Alabaster (`#FAF9F7`), Pure White (`#FFFFFF`), Cool Stone (`#ECEAE5`), and Lacquer Black (`#0E0D0C`), accented sparingly by Carmine Lacquer (`#B81D3A`).
- Flat `1px` hairline separation (`#D8D4CC`) across cards, ledger rows, and tables, reserving elevation shadows strictly for modals, toasts, and the mobile navigation drawer.
- Tactile, interruptible motion (`140ms` press, `100ms` release, `200ms` dialog `@starting-style`) that disables immediately on keyboard navigation (`data-input="keyboard"`) and respects `prefers-reduced-motion: reduce`.

## Colors

The palette pairs cool-clean editorial alabaster and stone grounds against high-contrast lacquer black ink, using a single saturated carmine accent for focal links and active selections.

### Primary
- **Carmine Lacquer** (`#B81D3A`) and **Carmine Lacquer Deep** (`#94152E`): Reserved for focal booking links, active date/time selections, keyboard focus rings (`2px solid`), text selection highlight, browser `accent-color` / `caret-color`, and balance-due highlights.
- **Lacquer Black** (`#0E0D0C`) and **Lacquer Charcoal** (`#262422`): Primary action fill (`button-primary`), primary ink across light grounds, and full-bleed dark editorial surface for the portfolio rail (`#the-looks`), footer band, and toast notifications.

### Neutral
- **Gallery Alabaster** (`#FAF9F7`): Default page ground (`--bg`), primary button foreground (`--primary-action-fg`), and light ink on dark bands (`--ink-band-text`).
- **Pure White** (`#FFFFFF`): Elevated card, modal, invoice paper, and input field ground (`--surface`).
- **Cool Stone** (`#ECEAE5`): Secondary editorial band ground (`--surface-subtle`) for Rien's pricelists section, booking summary blocks, and Studio note surfaces.
- **Ink Band Surface** (`#181716`), **Ink Band Border** (`#2C2A27`), and **Ink Band Muted** (`#C7C3BC`): Dark surface plates, structural borders, and supporting secondary copy inside Lacquer Black sections.
- **Slate Taupe** (`#4A4743`): Secondary body text, durations, timestamps, and helper captions (`--text-muted`).
- **Hairline Stone** (`#D8D4CC`) and **Control Umber** (`#6E6A63`): `1px` structural dividers (`--border`) and higher-contrast interactive input/secondary-button borders (`--control-border`).

### Semantic
- **Pine Confirmed** (`#1F5E3B` on `#EBF5EE`): Confirmed bookings, open calendar dates, paid invoices, and active services.
- **Amber Pending** (`#7A4E0D` on `#FBF3E4`): Pending confirmation requests, part-paid balances, and unpaid invoice tags.
- **Crimson Error** (`#A31B2E` on `#FCECEE`): Cancelled/overdue badges, form validation alerts, and destructive action labels.

### Named Rules
**The Accent Restraint Rule.** Carmine Lacquer is reserved for interactive booking links, selected date/time states, focus outlines, and critical totals; primary CTA buttons use solid Lacquer Black so the crimson accent stays sharp and uncrowded.
**The Ground-Specific Ink Rule.** Secondary text on dark Lacquer Black bands uses tinted warm-stone Ink Band Muted (`#C7C3BC`) rather than generic gray, maintaining greater than 10:1 contrast.

## Typography

**Display Font:** `"Bodoni Moda", Georgia, serif` (self-hosted Latin + Latin-Ext WOFF2, weights `400` and `500`)
**Body Font:** `"Hanken Grotesk", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` (self-hosted Latin + Latin-Ext WOFF2, weights `400`, `500`, `600`, `700`)

**Character:** High-contrast modern Didone display letterforms establish fashion-lookbook authority in public headlines and the `byriendiaa` wordmark, while geometric humanist grotesque keeps bilingual Indonesian/English pricing, booking controls, and Studio operations crisp and tabular.

### Hierarchy
- **Display** (`400`, `clamp(2.5rem, 4.1vw, 3.75rem)`, `line-height: 1.02`, `letter-spacing: -0.028em`): Public hero opening headline (`#gallery-heading`) and pricelist reader title (`clamp(2.25rem, 8vw, 4rem)`).
- **Headline** (`400`, `clamp(1.875rem, 2.6vw, 2.375rem)`, `line-height: 1.04`, `letter-spacing: -0.025em`): Public section headings (`Our services`, `Rien's pricelists`, `The looks`, `How to book`), Studio login title (`32px`), and lookbook card titles (`1.625rem` to `2.125rem`).
- **Title** (`600`, `1.25rem` to `1.5rem`, `line-height: 1.25`, `letter-spacing: -0.02em`): Modal dialog headings (`.modal-head h2` strictly in Hanken Grotesk, never Bodoni Moda) and Studio workspace section headings (`1.75rem` to `2.25rem` in Operate mode).
- **Body** (`400`, `0.875rem` to `1rem`, `line-height: 1.55` to `1.65`, `max-width: 60ch` on descriptions): Service descriptions, preparation guides, booking terms, and Studio row details.
- **Label** (`600`, `0.75rem` to `0.8125rem`, `tabular-nums`): Buttons, category filter tabs, date/time cells, status tags, and IDR currency columns.

### Named Rules
**The Dialog Sans Rule.** Modal headings (`.modal-head h2`) and Studio workspace headings (`.studio-app :is(h1, h2, h3)`) always render in Hanken Grotesk rather than Bodoni Moda so operational tasks and booking forms stay compact and immediately scannable.
**The Tabular Figures Rule.** All prices, durations, invoice calculations, Studio stat totals, and table columns apply `font-variant-numeric: tabular-nums` so numbers align cleanly across variants and currencies.

## Layout

Public lookbook sections share a centered `85rem` (`1360px`) container with `1.375rem` (`22px`) mobile/tablet gutter and `1.5rem` (`24px`) desktop gutter (`>= 1101px`) so every section header, skip link, and footer aligns along the exact same vertical left edge across `390px`, `768px`, and `1440px`. Shared non-lookbook shells use `1220px` max width (`40px` desktop gutter, `30px` at `<= 1200px`, `22px` at `<= 680px`), pricelist reader articles sit inside `min(100% - 2rem, 44rem)`, and public booking/invoice views use `820px` max width.

On desktop (`> 680px`), the opening lookbook splits into an asymmetric grid pairing the anchor Bridal portrait (`4:5`) against three staggered occasion looks (`2.25rem` and `4.5rem` vertical offsets), followed by a 2-column fashion-house rate ledger (`minmax(0, 1fr) minmax(0, 2.75fr)`), a 4-column pricelist grid (`2` columns at `<= 640px`), a horizontal scroll-snap 8-portrait portfolio strip (`3` columns desktop, `43%` at `<= 960px`, `86%` at `<= 680px`), and vertically stacked booking steps so step titles share one left axis.

The private `/studio` workspace fixes a `240px` left navigation rail (`205px` at `<= 1200px`, `180px` at `<= 960px`, collapsing into a top grid + `<select>` picker at `<= 680px`) beside a fluid `1450px` max-width workspace canvas.

## Elevation & Depth

Surfaces are flat by default (`box-shadow: none`) and establish hierarchy through background contrast (`#FAF9F7`, `#FFFFFF`, `#ECEAE5`, `#0E0D0C`) and crisp `1px solid` hairlines (`#D8D4CC`).

### Shadow Vocabulary
- **Elevated Layer (`--shadow`)** (`box-shadow: 0 20px 48px rgba(14, 13, 12, 0.16)`): Applied exclusively to open modal dialogs (`.modal`), floating toast notifications (`.toast`), and the mobile navigation drawer (`.client-header nav` at `<= 1100px`), paired with `--overlay` (`rgba(14, 13, 12, 0.72)`) backdrop scrims.

### Named Rules
**The Flat-By-Default Rule.** Cards, ledger rows, stat panels, and invoice sheets carry zero drop shadows at rest and zero lift animations on hover; depth is reserved strictly for interruptive overlays and floating menus.

## Shapes

Corner geometry encodes element function across three strict tiers:
- **Zero-Radius Photography Frames (`0px`)**: All hero portraits, lookbook plates, service thumbnails, pricelist covers, and portfolio strip frames use sharp `0px` corners with `object-fit: cover` and top-biased focal framing (`object-position: 50% 10%` on hero/lookbook, `center 24%` on service thumbs).
- **Crisp Interactive Controls (`2px`)**: Buttons, filter tabs, inputs, selects, textareas, date/time slots, icon buttons, and status tags use `2px` corners (`--radius-control`).
- **Editorial Containers (`4px`)**: Modals, Studio panels, stat cards, pricelist cards, booking summary boxes, and invoice paper use subtle `4px` corners (`--radius`).
- **Full-Border Cards**: Rate cards (`.guide-rates > div`) and Studio notes use full `1px solid` perimeter borders rather than one-sided accent stripes.

## Components

### Buttons
- **Shape:** Sharp `2px` radius (`--radius-control`), `min-height: 44px`, `600` weight, `13px` (`12px` for `.button.small`), `white-space: nowrap`.
- **Primary:** Solid Lacquer Black (`#0E0D0C`) fill with Gallery Alabaster (`#FAF9F7`) text and `12px 22px` padding; shifts to `#262422` on fine-pointer hover/active.
- **Secondary:** Transparent fill with `1px solid #6E6A63` (`--control-border`) and `#0E0D0C` ink; fills with Cool Stone (`#ECEAE5`) and `#0E0D0C` border on hover/active.
- **Focus & Motion:** Crisp `2px solid #B81D3A` (`--accent`) `:focus-visible` outline with `2px` offset; pointer press scales to `scale(0.97)` in `140ms` (`cubic-bezier(0.23, 1, 0.32, 1)`) and releases in `100ms`, suppressed immediately under `data-input="keyboard"` or `prefers-reduced-motion: reduce`.

### Filter Tabs & Status Tags
- **Filter Tabs:** `2px` radius, `min-height: 44px`, `1px solid #D8D4CC` border; active state inverts to `#0E0D0C` fill with `#FAF9F7` ink (or `#ECEAE5` surface with `#0E0D0C` border on secondary toolbars).
- **Status Tags (`.status`):** Compact `2px` radius tags (`3px 8px` padding, `12px`, `600` weight) with tinted semantic fills and matching subtle `1px` borders in Studio.

### Cards / Containers
- **Corner Style:** `4px` (`--radius`) on standalone panels, stat cards, pricelist cards, and modals; `0px` row-ledger dividers on the public service menu.
- **Border & Background:** `#FFFFFF` (`--surface`) with `1px solid #D8D4CC`; `#ECEAE5` (`--surface-subtle`) for Studio notes and pricelist band backdrop.

### Inputs / Fields
- **Style:** `#FFFFFF` background, `1px solid #6E6A63` (`--control-border`), `2px` radius, `44px` minimum height, `11px 12px` padding; forces `16px` font size on `<= 600px` and `pointer: coarse` viewports to prevent mobile browser auto-zoom.
- **Focus & Browser Surfaces:** `2px solid #B81D3A` focus outline (`1px`–`2px` offset), matching `accent-color`, `caret-color`, `#B81D3A` / `#FAF9F7` text `::selection`, and `scrollbar-color: #6E6A63 transparent`.

### Navigation
- **Public Header:** Single-row `5.5rem` (`4.5rem` at `<= 680px`) architectural bar with `Bodoni Moda` wordmark, `44px`-tall nav links, bilingual Indonesian/English `<select>` picker, and Lacquer Black `Book your moment` action; collapses to an accessible mobile drawer (`box-shadow: var(--shadow)`, `180ms` opacity transition) at `<= 1100px`.
- **Studio Sidebar:** Fixed `240px` white rail with `#0E0D0C` active item, `#B81D3A` alert counter, and bottom utility links; collapses into a full-width `<select>` section picker at `<= 680px`.

## Do's and Don'ts

### Do:
- **Do** keep all font files self-hosted in `public/fonts/` (`Bodoni Moda` and `Hanken Grotesk` WOFF2) with zero external CDN requests.
- **Do** keep photography frames sharp at `0px` radius with natural portrait aspect ratios (`4:5` and `2:3`) and top-biased `object-position`.
- **Do** keep modal dialog headings (`.modal-head h2`) and Studio headings in `Hanken Grotesk` (`var(--font)`).
- **Do** preserve `44px` minimum hit targets on every interactive control, date/time button, and mobile link.
- **Do** preserve bilingual Indonesian/English public copy and accurate manual-confirmation, deposit, and transport-quote policy language.

### Don't:
- **Don't** add eyebrow pills or small tracked labels above headings.
- **Don't** use em dashes (U+2014) in new UI copy or documentation prose.
- **Don't** apply drop shadows, hover scale lifts, or left-stripe accent borders (`border-inline-start`) to cards or content panels.
- **Don't** introduce warm-cream/gold (`#e8e2c4`, `#b7a67f`) or violet/lavender colors back into the palette.
- **Don't** animate `.gallery-caption`, hover-zoom `.pricelist-card`, or trigger transitions when `:root[data-input="keyboard"]` is active.
