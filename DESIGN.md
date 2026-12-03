---
name: byriendiaa
description: Wine, silk and Nova-inspired components for Rien's artistry and daily Studio work.
colors:
  wine: "#A22041"
  wine-deep: "#801733"
  near-white: "#FBFBFB"
  white: "#FFFFFF"
  cream: "#EAE3D9"
  stone: "#D3CFC7"
  ink: "#2A211A"
  muted-ink: "#61564D"
  control-stone: "#81776D"
  studio-ground: "#F4F0EB"
  ink-surface: "#181716"
  ink-border: "#2C2A27"
  ink-muted: "#C7C3BC"
  ink-text: "#FAF9F7"
  confirmed: "#1F5E3B"
  confirmed-tint: "#EBF5EE"
  pending: "#7A4E0D"
  pending-tint: "#FBF3E4"
  error: "#A31B2E"
  error-tint: "#FCECEE"
typography:
  display:
    fontFamily: "Hanken Grotesk, sans-serif"
    fontSize: "clamp(3.25rem, 5.5vw, 5.5rem)"
    fontWeight: 400
    lineHeight: 1.02
    letterSpacing: "-0.04em"
  headline:
    fontFamily: "Hanken Grotesk, sans-serif"
    fontSize: "clamp(2.25rem, 3.5vw, 3.5rem)"
    fontWeight: 400
    lineHeight: 1.04
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Hanken Grotesk, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Hanken Grotesk, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0em"
  label:
    fontFamily: "Hanken Grotesk, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "0em"
rounded:
  control: "12px"
  frame: "16px"
  surface: "20px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  compact: "12px"
  md: "16px"
  lg: "24px"
  xl: "40px"
  section: "72px"
components:
  button-primary:
    backgroundColor: "{colors.wine}"
    textColor: "{colors.near-white}"
    rounded: "{rounded.pill}"
    padding: "12px 22px"
  button-primary-hover:
    backgroundColor: "{colors.wine-deep}"
    textColor: "{colors.near-white}"
    rounded: "{rounded.pill}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "12px 22px"
  button-hero:
    backgroundColor: "{colors.near-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "16px 24px"
  input:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "12px 13px"
  service-card:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.surface}"
    padding: "28px"
  filter-active:
    backgroundColor: "{colors.wine}"
    textColor: "{colors.near-white}"
    rounded: "{rounded.pill}"
---

# Design System: byriendiaa

## Overview

**Creative North Star: "Nova-inspired bridal studio"**

A light, photographic system for Rien's makeup artistry. Wine, cream and stone frame supplied portraits. Hanken Grotesk carries spacious public headlines and clear interface text; Bodoni Moda italic supplies selected emphasis.

Nova informs rounded surfaces, pill actions and generous public spacing. Studio shares the materials at operational density: compact sans headings, readable dates and amounts, and familiar controls. Its fields, input steps and save behavior are unchanged.

**Key Characteristics:**
- Real portraits and original package artwork.
- Wine actions on warm, light fields.
- Sans typography with selected italic serif emphasis.
- Rounded, flat surfaces and compact operational layouts.
- Expressive desktop motion with lightweight mobile feedback.

## Colors

Wine is the primary accent; cream and stone form the neutral structure.

### Primary
- **Wine** (`#A22041`): actions, selected filters, active Studio text and key amounts.
- **Deep Wine** (`#801733`): primary hover and pressed states.

### Neutral
- **Near White** (`#FBFBFB`): page field, invoice paper and foreground on wine.
- **White** (`#FFFFFF`): cards, fields and workspace surfaces.
- **Cream** (`#EAE3D9`): navigation, sidebar and supporting bands.
- **Stone** (`#D3CFC7`): dividers and the detailed service-menu field.
- **Ink** (`#2A211A`): primary text and dark photographic regions.
- **Muted Ink** (`#61564D`): secondary text on light surfaces.
- **Control Stone** (`#81776D`): interactive outlines.
- **Studio Ground** (`#F4F0EB`): workspace field and inset surfaces.
- **Ink Surface / Border / Muted / Text**: `#181716`, `#2C2A27`, `#C7C3BC`, `#FAF9F7` support existing dark regions.

### Semantic
Confirmed uses `#1F5E3B` on `#EBF5EE`; pending uses `#7A4E0D` on `#FBF3E4`; errors use `#A31B2E` on `#FCECEE`. Keep readable status text rather than relying on color alone.

**The Readable Accent Rule.** Wine marks actions, not every status. Normal text needs 4.5:1 contrast and large text 3:1. Retain sufficient scrims over photographs.

## Typography

**Display and UI Font:** Hanken Grotesk, with system sans fallbacks.
**Emphasis Font:** Bodoni Moda italic, with Georgia and serif fallbacks.

Both are local WOFF2 fonts with `font-display: swap`. The public entry preloads Hanken and Latin Bodoni italic; extended glyph subsets load on demand.

### Hierarchy
- **Public display:** 400, `clamp(3.25rem, 5.5vw, 5.5rem)`, line-height 1.02, tracking -0.04em.
- **Public headline:** 400, `clamp(2.25rem, 3.5vw, 3.5rem)`, line-height 1.04.
- **Mobile hero:** `clamp(2.5rem, 10vw, 3.75rem)`, placed below the bride's face.
- **Studio title:** compact sans, 600, line-height 1.25, tracking -0.02em.
- **Body:** 14px / 1.6; public supporting text scales with its section.
- **Controls:** usually 12-14px semibold with at least 44px hit areas.
- **Amounts and schedules:** tabular numerals, with their existing currency and date labels.

**The Selective Serif Rule.** Italic serif is campaign emphasis or a short package label, not the default face for forms, tables, calendars or Studio headings.

## Layout

Public content uses an 85rem maximum width and 1.375rem side gutters; the bridal photograph is full bleed. Major sections generally use 72px vertical spacing, reducing to 48px on phones.

Package photography uses four desktop columns, two tablet columns and a native horizontal snap rail on phones. The detailed service menu uses two columns above 900px and one below. Keep rates visible and prevent page-level horizontal overflow.

Public navigation becomes a dismissible menu below 1100px. Studio retains its desktop sidebar, workspace header and existing mobile bottom navigation. Its content has a 1400px maximum width and desktop padding of 28px 36px 24px.

The scheduling calendar, booking dialog, invoice table and workflow-specific layouts remain intact. Keep all fields and actions reachable at 320px width, short viewports and enlarged text sizes.

## Elevation & Depth

Tonal fields, borders and clipped photography provide most depth. Public cards are flat at rest. Shadows are ambient and reserved for genuinely floating surfaces.

- **Floating surface:** `0 20px 48px rgba(14, 13, 12, 0.16)`.
- **Login sheet:** `0 16px 48px rgb(42 33 26 / 6%)`.
- **Dialog backdrop:** `rgba(14, 13, 12, 0.72)`.

Do not add hard offset shadows, bevels or colored halos to imitate physical material.

## Shapes

Surfaces use 20px corners; framed imagery 16px; fields and compact controls 12px. Action buttons use 999px pill corners. Avatars and step markers remain circular.

Clip photography with its container rather than rounding the same image twice. Tables and calendars keep their useful row and cell geometry.

## Components

### Buttons
Primary actions use wine with near-white text. Secondary actions use ink text, transparent fill and a visible outline. The photographic hero reverses to near-white with ink text. Shared actions have 44px minimum height, 12px 22px padding and semibold 13px type; the hero uses larger spacing.

Pointer press scales to 0.97 over 140ms and releases over 100ms with `cubic-bezier(0.23, 1, 0.32, 1)`. Hover feedback is limited to hover-capable fine pointers. Focus stays visible, light on the dark hero. Keyboard and reduced-motion controls stay immediate.

### Filters and Status
Occasion filters are outlined pills; selection is wine. Status chips retain semantic colors and readable labels.

### Cards and Containers
Service cards are flat white, 20px-rounded surfaces with 28px desktop padding and 20px mobile padding. Package cards combine a supplied portrait, real label, starting price and action. Original guide covers are unaltered.

Studio panels, booking summaries and invoice paper share the surface language without inheriting marketing scale.

### Inputs and Fields
White fields use ink text, visible Control Stone outlines and 12px corners. Preserve labels, errors, busy and disabled states, native input behavior, validation and focus handling. Restyling does not change the number or order of input steps or the data saved.

### Navigation
Public navigation sits on cream with the existing byriendiaa name and links. Studio's cream sidebar uses white active items with wine text. Mobile retains bottom navigation and More. Preserve active states and keyboard behavior.

### Booking, Calendar and Invoices
Retain the existing booking dialog, scheduling calendar and invoice table. Manual confirmation, deposits, transport quotes and payment recording keep their current behavior. Invoice paper uses near-white, stone dividers, wine emphasis and tabular amounts.

### Motion
- Desktop marketing uses a 700ms headline arrival and 1200ms photo settle.
- Desktop fine pointers receive scroll parallax and one-time 560ms tile reveals, staggered up to 150ms.
- The supplied silk FLOW recipe loads only near its section on eligible desktop and unmounts offscreen. Mobile, touch-only, save-data and reduced-motion contexts receive its 7KB still instead.
- Mobile and tablet use a 180ms opacity fade for hero copy and Studio workspace, without parallax or expensive blur.
- Routine Studio operations keep fast, interruptible feedback rather than marketing reveals. Reduced motion removes transforms; keyboard navigation never waits.

## Do's and Don'ts

### Do
- Do use the approved wine, cream, stone and near-white palette.
- Do use supplied portraits, original price guides and live catalog amounts.
- Do reserve italic serif for selected campaign emphasis.
- Do keep Studio compact and its input flow unchanged.
- Do retain visible focus, readable contrast and native scrolling.
- Do keep mobile motion lightweight and respect reduced motion.

### Don't
- Don't reintroduce the superseded red accent or square-edged campaign system.
- Don't invent prices, testimonials or unsupported capabilities.
- Don't replace the sidebar, calendar, booking dialog or invoice table to mimic a marketing template.
- Don't make mobile users download the desktop silk engine.
- Don't animate operational tables or delay keyboard actions.
