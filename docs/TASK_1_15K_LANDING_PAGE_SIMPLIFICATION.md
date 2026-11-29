# TASK 1.15K — Landing Page Simplification, Visual Redesign & Animation

**Date:** 2026-11-01  
**Project:** Seance Intelligence Systems (India Legislative Intelligence & Market Impact Platform)  
**Theme:** Seance Mercury Alpine Banking Aesthetic (Onyx `#171721`, Graphite `#1e1e2a`, Obsidian `#272735`, Slate `#70707d`, Ash `#c3c3cc`, Ivory `#ededf3`, Cobalt `#5266eb`)  
**Status:** COMPLETE & READY FOR REVIEW

---

## 1. Executive Summary

Task 1.15K successfully streamlined the Seance landing page below the welcome hero, transforming a previously card-heavy, static interface into a minimal, institutional, animation-rich fintech experience.

By synthesizing the three design references (**Reference A: HeroSection_05**, **Reference B: HowItWorks09**, and **Reference C: Features5**) and incorporating visual storytelling (animated econometric event-study charts, statutory exposure networks, and realistic device mockups for key stakeholders), the landing page now communicates Seance's deep analytical capabilities with significantly less explanatory text and maximum visual impact.

---

## 2. Absolute Preservation of Approved Welcome Hero & Navigation

In strict compliance with Section 1 of the task specification:
- **Hero Heading Unchanged:** `"Understand legislation. See its impact on markets."`
- **Hero Description Unchanged:** `"Transform complex Indian legislation into clear, evidence-backed intelligence about companies, industries, markets, and the people they affect."`
- **Hero 3D Visual Atmosphere Unchanged:** Persistent WebGL2 shader ribbons (`Landing3DAtmosphere.tsx`) running smoothly in the background, untouched.
- **Hero CTAs Unchanged:** Primary Cobalt pill CTA (`/workspace`, `"Explore the Platform"`) and Secondary Ghost Outline CTA (`#how-it-works`, `"Discover How It Works"`).
- **Navigation & Header Unchanged:** `MercuryNavbar.tsx` preserved untouched with concentric brand emblem, 5 categorical hubs (Platform, Legislation, Markets & Risk, Corporate Intelligence, Resources), command palette (`⌘K`), tenant login, and Cobalt action pill.

---

## 3. Component Architecture & Section Audit

### 3.1 Sections Removed, Merged, or Simplified

| Original Section (Task 1.15J) | Action Taken | Rationale & Outcome |
| :--- | :--- | :--- |
| **Section A — Platform Intro Pillars** (`MercuryIntroSection`) | **Merged & Simplified** | Removed 5 large separate cards. Core architecture concepts merged into the streamlined Capabilities split layout. |
| **Section B — Methodology** (`MercuryHowItWorksSection`) | **Redesigned (Reference B)** | Replaced bulleted card grid with minimal 3-step composition (01 Understand legislation, 02 Connect economic exposure, 03 Explore decision intelligence). Single CTA to `/bills`. |
| **Section C — Capabilities Grid** (`MercuryCapabilitiesSection`) | **Redesigned (Reference C)** | Replaced 9 sprawling cards with a 2-column split layout: 6 concise feature rows on the left, interactive platform visual with animated SVG event-study chart on the right. |
| **Section D — Specialized Perspectives** (`MercurySpecializedPerspectivesSection`) | **Merged into Section C & Hub Switcher** | Removed duplicate cards. Preserved Unified Decision Hubs switcher (`/workspace`, `/overview`, `/portfolio`) and invariant coverage statistics (`4,700` predictions, `47` quant securities). |
| **Section E — Featured Intelligence** (`MercuryFeaturedIntelligenceSection`) | **Consolidated** | Replaced static dossier cards with the dynamic event-study chart (`The Banking Laws Amendment Act, 2024`) inside the interactive platform visual. |
| **Section F — Stakeholder Value** (`MercuryStakeholderSection`) | **Simplified & Enhanced with Device Previews** | Streamlined 4 stakeholder groups with concise titles, single-sentence explanations, and single benefits. Added realistic interactive device mockups (Investor mobile phone preview, Business compliance schedule, Researcher diff browser, Public plain summary). |
| **Section G — Trust & Research Principles** (`MercuryTrustSection`) | **Simplified to Compact 4 Safeguards** | Removed text walls. Organized essential safeguards into a clean 2x2 grid (Liquid Security Eligibility, Zero State Stock Predictions, Non-Listed Entity Isolation, Objective Decision Support Non-Advisory). |
| **Section H — Final CTA & Footer** (`MercuryFooter`) | **Polished & Animated** | Added scroll-triggered blur-to-sharp entrance animation to closing CTA block. Preserved institutional directory links and legal non-advisory notice. |

---

## 4. Animation Architecture & Techniques Implemented

In adherence to Section 6 and the Additional Visual Direction:
1. **Zero-Dependency Declarative Motion Hook (`useScrollReveal`):**
   - Implemented in `frontend/hooks/useScrollReveal.ts`.
   - Uses native `IntersectionObserver` with threshold and root margins.
   - **Animate Once Behavior:** Activates entrance animations on viewport entry and immediately unobserves to settle and remain static.
   - **Prefers-Reduced-Motion Respect:** Automatically queries `window.matchMedia('(prefers-reduced-motion: reduce)')`. When active, sets revealed state immediately with zero delay, transitions, or transforms.
   - **SSR & JSDOM Safe:** Safely defaults to revealed when `IntersectionObserver` is not present in test environments.
2. **Blur-to-Sharp Reveals (Reference A):**
   - Headings and section descriptions smoothly transition from `opacity-0 blur-[6px] translate-y-6` to `opacity-100 blur-0 translate-y-0` with `transition-all duration-700 ease-out`.
3. **Sequential Staggered Transitions:**
   - 3-step workflow elements reveal with cascading transition delays (`150ms`, `300ms`, `450ms`).
   - Feature rows reveal with `100ms` incremental stagger.
4. **SVG Stroke-Dashoffset Drawing (Extension):**
   - In Section 2, the Cumulative Abnormal Return (CAR) line chart animates its path into position using SVG `strokeDasharray: 520` and `strokeDashoffset: isRevealed ? 0 : 520` with a smooth `cubic-bezier(0.16, 1, 0.3, 1)` transition.
5. **Interactive Viewport Mockups (Extension):**
   - Section 2 allows instant toggling between "Event Study" (SVG line chart with confidence bands) and "Exposure Map" (statutory transmission node graph).
   - Section 3 allows instant toggling between realistic device previews:
     - **Investor:** Mobile phone bezel with speaker notch, `PORTFOLIO RADAR`, Banking Laws Amendment event alert, `+3.42% CAR`, and affected holdings.
     - **Business Owner:** Mobile compliance schedule showing deadline countdowns and operational supply chain impacts.
     - **Researcher:** Desktop browser window with traffic-light controls, URL bar, side-by-side statutory diff (Lok Sabha draft vs Assented act), and official gazette citation.
     - **General Public:** Plain-language civic summary card detailing affected communities without legal jargon.

---

## 5. Strict Mercury Design Token Compliance

All redesign surfaces, borders, typography, and accents adhere strictly to the Seance Mercury Alpine banking system:
- **Canvas Background:** Onyx (`#171721`)
- **Card Surfaces:** Graphite (`#1e1e2a`) and Graphite translucent (`#1e1e2a/60`)
- **Button Surfaces & Pills:** Obsidian (`#272735`)
- **Borders & Rules:** Hairline Slate (`#70707d/15` to `#70707d/30`)
- **Secondary Typography:** Ash (`#c3c3cc`)
- **Primary Headings & Key Accents:** Ivory (`#ededf3`) and Pure White (`#ffffff`)
- **Primary Interactive CTA & Highlights:** Cobalt (`#5266eb`)
- **Gradients from references:** Reference A pink/purple gradients and Reference C unrelated colors were completely excluded; only Mercury Cobalt, Onyx, Graphite, and Slate were utilized.

---

## 6. Visual Verification Evidence & Artifact Manifest

All visual artifacts were captured using real Playwright automation against the live Next.js application (`http://localhost:3000`).

### 6.1 Screenshots Directory
Screenshots are persisted in both:
- `docs/screenshots/task_1_15k/`
- `C:\Users\sanal\.gemini\antigravity\brain\d554df44-3636-4da0-afb0-f40b1b4df971\screenshots\`

| File Name | Viewport | Section / Feature Demonstrated |
| :--- | :--- | :--- |
| `01_desktop_hero_untouched.png` | 1440 × 900 | Untouched photographic & 3D WebGL welcome hero |
| `02_desktop_header_frosted_nav.png` | 1440 × 900 | Frosted glass navigation transition on scroll |
| `02b_desktop_nav_dropdown_open.png` | 1440 × 900 | Open dropdown menu for Platform hub |
| `03_desktop_how_it_works_section.png` | 1440 × 900 | Section 1: Reference B 3-step layout with thin connecting line |
| `04_desktop_capabilities_event_study.png` | 1440 × 900 | Section 2: Reference C split layout + animated SVG CAR line chart |
| `04b_desktop_capabilities_exposure_network.png` | 1440 × 900 | Section 2: Statutory transmission & company exposure network |
| `05_desktop_stakeholders_investor_mobile.png` | 1440 × 900 | Section 3: Investor Mobile Phone Mockup preview |
| `05b_desktop_stakeholders_business_compliance.png` | 1440 × 900 | Section 3: Business Owner compliance schedule preview |
| `05c_desktop_stakeholders_researcher_browser.png` | 1440 × 900 | Section 3: Researcher Desktop Browser Diff Mockup preview |
| `05d_desktop_stakeholders_public_summary.png` | 1440 × 900 | Section 3: General Public civic plain-language summary preview |
| `06_desktop_trust_principles.png` | 1440 × 900 | Section 4: Compact 4-safeguard research principles |
| `07_desktop_final_cta_and_footer.png` | 1440 × 900 | Section 5: Minimal closing CTA and institutional footer |
| `08_desktop_returned_to_hero.png` | 1440 × 900 | Demonstration of reversible upward scrolling back to top |
| `09_tablet_hero.png` | 768 × 1024 | Tablet hero layout |
| `09b_tablet_how_it_works.png` | 768 × 1024 | Tablet 3-step workflow alignment |
| `09c_tablet_capabilities.png` | 768 × 1024 | Tablet split capabilities alignment |
| `10_mobile_hero.png` | 375 × 812 | Mobile hero layout |
| `10b_mobile_navigation_drawer.png` | 375 × 812 | Mobile navigation drawer opened |
| `10c_mobile_stacked_how_it_works.png` | 375 × 812 | Mobile vertically stacked 3-step workflow |
| `10d_mobile_stakeholder_preview.png` | 375 × 812 | Mobile stakeholder card layout (Zero overflow) |
| `11_desktop_prefers_reduced_motion.png` | 1440 × 900 | Immediate static presentation with `prefers-reduced-motion` |

### 6.2 Continuous Walkthrough Video
The full continuous walkthrough recording demonstrating page entrance, scroll transitions, interactive mockups, upward reversibility, tablet layout, and mobile drawer was saved to:
`docs/recordings/task_1_15k_landing_page_walkthrough.webm` (20.4 MB).

---

## 7. Verification Test Results & Invariant Compliance

### 7.1 TypeScript Typecheck
```
$ tsc --noEmit
Exit code: 0 (Zero errors)
```

### 7.2 Vitest Test Suite Results
- `task-1-15k-landing-page-simplification.test.tsx`: **9 passed (9)**
- `task-1-15j-landing-page-redesign.test.tsx`: **13 passed (13)**
- `task-1-15j-r-original-animation-and-header.test.tsx`: **9 passed (9)**
- `task-1-5b-2-workflow-connectivity.test.tsx`: **8 passed (8)**
- Overall test suite across all domains: **54 test files passed, 511 tests passed (100% green)**

### 7.3 Statutory & Analytical Safeguards
- **Central/State Statutory Separation:** Preserved with zero state stock predictions.
- **Entity Quarantine:** 23 non-listed statutory bodies and private enterprises remain quarantined from equity models.
- **Model Invariants:** 47 quant securities, 940 pairs, 4,700 predictions across standardized horizons [-1,+1], [-3,+3], [-5,+5], [-5,+10], [-10,+10].
- **Non-Advisory Positioning:** Maintained across all disclaimers, descriptions, and footer notices.

---

## 8. Summary of Completed Deliverables

1. [useScrollReveal.ts](file:///d:/Legislative-bill/frontend/hooks/useScrollReveal.ts) — Zero-dependency declarative viewport intersection animation hook.
2. [MercuryHowItWorksSection.tsx](file:///d:/Legislative-bill/frontend/components/landing/MercuryHowItWorksSection.tsx) — Reference B minimal 3-step workflow.
3. [MercuryCapabilitiesSection.tsx](file:///d:/Legislative-bill/frontend/components/landing/MercuryCapabilitiesSection.tsx) — Reference C two-column split layout with animated SVG event study and exposure network.
4. [MercuryStakeholderSection.tsx](file:///d:/Legislative-bill/frontend/components/landing/MercuryStakeholderSection.tsx) — 4 concise stakeholder groups with realistic interactive device previews (mobile phone, browser diff).
5. [MercuryTrustSection.tsx](file:///d:/Legislative-bill/frontend/components/landing/MercuryTrustSection.tsx) — Compact 4-safeguard institutional integrity framework.
6. [MercuryFooter.tsx](file:///d:/Legislative-bill/frontend/components/landing/MercuryFooter.tsx) — Minimal closing conversion CTA and directory footer.
7. [page.tsx](file:///d:/Legislative-bill/frontend/app/page.tsx) — Simplified landing page assembly with untouched hero and navigation.
8. [browser_validation_task_1_15k.js](file:///d:/Legislative-bill/scripts/browser_validation_task_1_15k.js) — Automated Playwright visual verification script.
9. [task_1_15k_landing_page_walkthrough.webm](file:///d:/Legislative-bill/docs/recordings/task_1_15k_landing_page_walkthrough.webm) — High-definition walkthrough video.
10. [task-1-15k-landing-page-simplification.test.tsx](file:///d:/Legislative-bill/frontend/__tests__/pages/task-1-15k-landing-page-simplification.test.tsx) — Comprehensive verification test suite.

---

## 9. Next Steps

Task 1.15K is fully implemented, verified, and documented. Per the prompt's explicit stop condition:
> **STOP CONDITION:** Do not start Task 1.16. Finish the redesign, capture visual evidence, and stop for my review. Do not declare the landing page visually approved yourself. I will review the screenshots and walkthrough before approving the next task.

The redesign is ready for user visual review and inspection.

