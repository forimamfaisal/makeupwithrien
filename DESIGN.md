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
  studio-ground: "#FFFAF7"
  studio-plum: "#35202E"
  studio-action: "#704059"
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
    fontFamily: "Neue Montreal, sans-serif"
    fontSize: "clamp(3.25rem, 7.5vw, 6.75rem)"
    fontWeight: 500
    lineHeight: 0.98
    letterSpacing: "-0.04em"
  headline:
    fontFamily: "Neue Montreal, sans-serif"
    fontSize: "clamp(2.5rem, 5.55vw, 5rem)"
    fontWeight: 400
    lineHeight: 1.04
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Neue Montreal, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Neue Montreal, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0em"
  label:
    fontFamily: "Neue Montreal, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "0em"
  emphasis:
    fontFamily: "Editorial New, Georgia, serif"
    fontStyle: "italic"
    fontWeight: 400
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

A light, photographic system for Rien's makeup artistry. Wine, cream and stone frame supplied portraits. Neue Montreal carries the public campaign and genuine Editorial New italic supplies selected emphasis, using the font files supplied by Faisal. Neue Montreal also carries operational Studio text.

Studio shares the Rose Gold palette of Orbit and Vitra. The sign-in screen pairs Rien's finishing-touch portrait with the FLOW gradient. Inside the workspace, the gradient fades behind the title. Keep financial and client records on opaque surfaces.

**Key Characteristics:**
- Real portraits and original package artwork.
- Wine actions on warm, light fields.
- Sans typography with selected italic serif emphasis.
- Rounded, flat surfaces and compact operational layouts.
- Expressive desktop motion with lightweight mobile feedback.

## Colors

Wine is the primary accent; cream and stone form the neutral structure.

### Primary
- **Wine** (`#A22041`): actions and selected filters in the original public campaign.
- **Rose Gold**: ivory `#FFF4E8`, peach `#FBC9AC`, rose `#E79BA7` and mauve `#8E5A74`. Studio actions use `#704059`, with `#512B42` for hover, and plum `#35202E` for text and navigation. Status colours keep their operational meaning.
- **Deep Wine** (`#801733`): primary hover and pressed states.

### Neutral
- **Near White** (`#FBFBFB`): page field, invoice paper and foreground on wine.
- **White** (`#FFFFFF`): cards, fields and workspace surfaces.
- **Cream** (`#EAE3D9`): original public navigation and supporting bands.
- **Stone** (`#D3CFC7`): dividers and the detailed service-menu field.
- **Ink** (`#2A211A`): primary text and dark photographic regions.
- **Muted Ink** (`#61564D`): secondary text on light surfaces.
- **Control Stone** (`#81776D`): interactive outlines.
- **Studio Ground** (`#FFFAF7`): workspace background, with `#F9EFEF` for inset controls.
- **Ink Surface / Border / Muted / Text**: `#181716`, `#2C2A27`, `#C7C3BC`, `#FAF9F7` support existing dark regions.

### Semantic
Confirmed uses `#1F5E3B` on `#EBF5EE`; pending uses `#7A4E0D` on `#FBF3E4`; errors use `#A31B2E` on `#FCECEE`. Keep readable status text rather than relying on color alone.

**The Readable Accent Rule.** Wine marks actions, not every status. Normal text needs 4.5:1 contrast and large text 3:1. The transparent desktop menu sits over a dark-to-transparent photographic scrim: 88% ink at the top, 76% at 6rem and transparent at 22rem. This protects the light menu text without covering the bride with a solid bar.

## Typography

**Public Campaign Font:** Neue Montreal, with system sans fallbacks.
**Studio Font:** Neue Montreal for controls, inputs, calendar, financial data and section headings. Use Editorial New regular for the page title and italic for the sign-in greeting's emphasis.
**Emphasis Font:** Editorial New italic, with Georgia and serif fallbacks. Faisal explicitly replaced Playfair with his supplied Editorial New. The latest supplied family includes genuine regular and italic faces; both are converted to WOFF2 without changing outlines or metrics. Bridal package labels use its upright regular face.

All are self-hosted WOFF2 fonts with `font-display: swap`. The public entry preloads Neue Montreal Medium and Editorial New italic. Neue Montreal Regular, Bold and Italic and Editorial New Regular load on demand. Public controls use Neue Montreal, never the italic serif.

Eligible desktop visitors have one persistent, keyboard-accessible pause/resume control for both the hero photographs and looping silk. It is absent on mobile, touch-only, save-data and reduced-motion contexts, where the bride and supplied silk still remain.

### Hierarchy
- **Public display:** 500, `clamp(3.25rem, 7.5vw, 6.75rem)`, line-height 0.98, tracking -0.04em. At 1440px this is 108px, with a maximum 48rem measure.
- **Public headline:** 400, `clamp(2.5rem, 5.55vw, 5rem)`, line-height 1.04, with genuine Editorial New italic phrases. At 1440px this is 80px; phone section titles stay 32-38px below the hero scale.
- **Editorial introduction:** sans with an italic occasion phrase, 60px on desktop and 26px on phones.
- **Public booking dialog:** 24-36px mixed sans and italic, with the original bilingual wording. Studio dialog titles remain sans-only.
- **Mobile hero:** `clamp(2.5rem, 10vw, 3.75rem)`, placed below the bride's face.
- **Studio title:** Editorial New, 400, line-height 1.08, tracking -0.035em. Scale from 32px on small phones to 56px on desktop.
- **Body:** 14px / 1.6; public supporting text scales with its section.
- **Controls:** usually 12-14px semibold with at least 44px hit areas.
- **Amounts and schedules:** tabular numerals, with their existing currency and date labels.

**The Selective Serif Rule.** Italic serif emphasizes existing phrases in the public hero, introduction, section titles, booking dialog titles and Studio greeting. Keep form inputs, controls, tables and calendars in sans.

## Layout

Desktop public content uses a 90rem maximum width with 40px insets, matching Nova's measured 1440px rhythm. The bridal photograph fills at least the viewport, with transparent navigation over its top scrim. The introduction is a large, left-aligned editorial paragraph. Below 1101px, fixed navigation starts transparent over the hero with a dark gradient, turns solid cream after the hero, and stays cream while its menu is open. Background and scrim transition in 160ms, with no transition for reduced motion or keyboard input. Content retains responsive 22-24px insets. Major sections generally use 72px vertical spacing, reducing to 48px on phones.

Package photography uses four desktop columns, two tablet columns and a native horizontal snap rail on phones. The detailed service menu uses two columns above 900px and one below. Keep rates visible and prevent page-level horizontal overflow.

Public navigation becomes a dismissible menu below 1100px. Studio uses a desktop sidebar and mobile bottom navigation. Its content has a 1400px maximum width and desktop padding of 40px 36px 24px. The title and primary action share one row where possible.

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
Public navigation starts transparent over the bride with a dark readability gradient and aligned 44px controls. On compact layouts it turns cream after the hero or while the menu is open. The native language picker keeps its decorative chevron inside the control and fills the phone menu row; touch-device selects use at least 16px text. Studio's plum sidebar uses a light active item. Mobile retains bottom navigation and More. Preserve active states and keyboard behavior.

The seven-day strip in Today shows the studio's local dates. An outline marks today, a filled button selects the agenda date and a dot indicates at least one job, not availability. Switching days changes the job list and preselects the date for Add booking. Payment follow-ups and tomorrow's reminders stay relative to the studio's current day.

### Booking, Calendar and Invoices
Retain the existing booking dialog, scheduling calendar and invoice table. Manual confirmation, deposits, transport quotes and payment recording keep their current behavior. Invoice paper uses near-white, stone dividers, wine emphasis and tabular amounts.

Personal invoices, receipts and confirmations share the Rose Gold silk header and Editorial New title. The highlighted pair changes with the document: amount and deadline on a bill, payment and remaining balance or settlement status on a receipt, date and time on a confirmation. Collaboration documents use a plain white header, sans-serif title and separate billing and issuer columns. Keep amounts selectable, align them to the right and repeat the document reference on continuation pages. The direct A4 download is primary; browser printing is a fallback.

### Motion
- Desktop marketing uses a 700ms headline arrival and 1200ms photo settle.
- Eligible desktop hero photographs crossfade every five seconds through The Bride, The Graduate, The Guest and The Moments, with the active package's real starting price and booking action. Engagement and Companion have no supplied photographs and are not substituted. Only the priority bride loads up front; the next photograph decodes while the current one shows. Pausing, opening navigation, leaving the hero or hiding the tab suspends rotation; keyboard focus within the hero pauses it before the booking action can change. Reduced-motion, touch and save-data contexts keep one bride photograph.
- The Graduate and Guest desktop slides use 1920px/2560px responsive WebPs. The Moments uses Rien's gold kebaya portrait (`The_Moment_Alt.JPG`, `softly-sculpted`), with the 853px WebP in the hero and 480px/853px in the package gallery. The brush close-up stays in the portfolio and Studio login. Source records are in `docs/looks-provenance/`.
- The Bride hero uses the supplied 3200x4800 IMG_3662.JPG original, with 1920px/2560px desktop WebPs and one 1365px AVIF on phones. Each desktop portrait is framed to retain the complete face and some shoulders. A 44px circular Kubai line pause/play control sits at the hero's lower right, clear of the package caption, and controls both the slideshow and silk with an accessible label and visible keyboard focus.
- Desktop fine pointers receive scroll parallax and one-time 560ms tile reveals, staggered up to 150ms.
- The supplied silk FLOW recipe loads only near its section on eligible desktop and unmounts offscreen. Its speed is 8/100 and the desktop near-white overlay is 94%, keeping it a faint texture behind the photographs. Mobile, touch-only, save-data and reduced-motion contexts receive its 7KB still instead.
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
