---
version: 1
slug: "home-html"
primary_target: "home.html"
related_targets: ["src/main.jsx","src/studio.jsx"]
---

# Surface Brief: byriendiaa

- **Scope & Mode:** Public campaign lookbook, service catalog, and booking flow (`home.html`, `src/main.jsx`) in `Persuade` / `Experience` mode, unified with `Read` pricelist guides and `Operate` Studio workspace (`src/studio.jsx`).
- **Audience & Task:** Clients in Jakarta exploring makeup packages (The Bride, Engagement & Family, The Graduate, The Companion, The Guest, The Moments), checking live availability, and submitting booking requests; Rien managing requests, invoices, payments, and availability in Studio.
- **Constraints:** Preserve `byriendiaa` branding, bilingual Indonesian/English public UI, supplied portraits and original PDFs, self-hosted fonts, zero em dashes in new copy, zero eyebrow pills above headings, and accurate manual-confirmation/deposit language. The app loads fonts locally; the current asset and API CSPs still permit Google's stylesheet and font origins.

## Design read

Reading this as: a makeup artist campaign for Jakarta clients, in Faisal's Nova-inspired photographic style, dial ENERGY 2 / RHYTHM 3 / MOTION 2 desktop, MOTION 1 mobile and Studio. The supplied silk is the signature desktop motion; mobile keeps its still and lightweight feedback. Public ivory/wine surfaces alternate with photographic and dark portfolio regions; Studio remains compact and predictable.

## Direction contract

THESIS: Rien's bride fills the opening, with Nova-inspired sans and italic serif type, followed by a silk introduction and photographic package tiles. Preserve all real content and booking behavior, not the old staggered lookbook.

OWN-WORLD: Near-white #FBFBFB, cream #EAE3D9, stone #D3CFC7, wine #A22041 and ink #2A211A. Faisal supplied Neue Montreal and Editorial New after the font comparisons. Neue Montreal carries the public campaign and sans-only Studio. Genuine Editorial New italic supplies public headline emphasis; its regular face labels the bridal package. Rounded white tiles, generous spacing, pill actions and warm stone fields extend into Studio, without editorial-scale operational headings.

STORY: Visitors see Rien's real bridal and occasion artistry alongside live starting prices, filter the service menu by occasion, read preparation guides or download original PDFs, and request an available date while understanding that requests require manual confirmation and a 50% deposit.

FIRST VIEWPORT: Transparent navigation overlays a viewport-filling bridal portrait on desktop, with a 108px headline and 40px insets at 1440px, based on Nova's measured reference. Touch navigation starts transparent over the hero with a readability gradient, becomes solid cream after scrolling beyond it, and stays cream while the menu is open. The transition is 160ms and disabled with reduced motion. A mixed-type headline sits left on desktop and below the face on mobile; a direct bridal date action and live starting price sit within the photograph. The next silk band has large left-aligned editorial copy and uses the supplied animation only on motion-capable desktop, with its exact still on phones and reduced motion.

FORM: seed: none (pinned). Faisal selected "switch the red", "animated on the web and still for mobile", "the bride", "everything", "Nova's sans + italic serif mix" and "for the studio use component like on the https://nova-dental-dev.webflow.io". Code-led implementation of those approved choices; no new concept round.

TYPE: Neue Montreal pairs with genuine Editorial New italic in the hero, 60px introduction, 80px desktop section titles and public booking dialog titles. Phone section titles remain below the hero scale. Inputs, controls and every operational Studio heading stay sans-only. Preserve existing bilingual copy.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
