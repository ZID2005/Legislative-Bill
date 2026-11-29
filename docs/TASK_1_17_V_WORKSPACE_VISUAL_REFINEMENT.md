# TASK 1.17-V — LEGISLATIVE WORKSPACE VISUAL REFINEMENT REPORT
## Full-Screen Space Utilisation, Dynamic Balanced Layout & Scroll-Triggered Mercury Animations

**Project:** Seance — Legislative Intelligence and Decision Support Platform  
**Target Route:** `/workspace`  
**Parent Task:** Task 1.17 (Unified, Persona-Aware, Progressive Disclosure Workspace Redesign)  
**Verification Date:** 2026-11-28  
**Verification Method:** Live Chromium Playwright inspection across 6 viewports (`1920×1080`, `1600×900`, `1440×900`, `1280×800`, `768×1024`, `375×812`), live DOM scroll-reveal telemetry, reduced-motion verification, continuous walkthrough video recording, TypeScript compilation, full Vitest regression suite, Next.js production build, and backend API + analytical firewall verification.

---

## 1. Executive Summary

Task 1.17-V visually refines the Task 1.17 `/workspace` redesign without removing any functionality, adding artificial filler widgets, or modifying backend calculations, authentication, tenant boundaries, or statutory firewalls.

### Key Outcomes Achieved
1. **Dynamic Full-Screen Space Utilisation:** Expanded the workspace shell from a fixed `max-w-[1360px]` box (which used only `70.0%` of a `1920px` display and suffered cramped `8px` outer gutters at `1280px` due to Tailwind v4 spacing tokens) to a responsive `max-w-[1800px]` shell with balanced viewport-scaled gutters (`16px → 24px → 36px → 44px → 56px`), achieving **`87.9%` usable content width at `1920px`** (`93.8%` outer shell) and **`93.0%–93.9%` usable width across `1600px`, `1440px`, `1280px`, and `768px`**.
2. **Elimination of the Empty Space Below Recent Activity & Alerts:** Restructured the page into a balanced upper 12-column band (`lg:col-span-8` Important Developments alongside `lg:col-span-4 lg:sticky` Ask Seance + Recent Activity & Alerts) followed by full-width continuations for **My Watchlist** (2-column institutional entity grid) and **Risk & Anticipation Intelligence** (3-column analytical grid). Trailing sidebar dead space dropped by **86.6%–93.5%** across all desktop/laptop viewports (`935px → 125px` at `1920px`, `935px → 72px` at `1440px`, `972px → 63px` at `1280px`), while Watchlist and Risk sections gained **`+43.1%` to `+90.3%`** more horizontal breathing room.
3. **Visible, Verified Mercury Scroll-Triggered Animation System:** Implemented `ScrollRevealSection` (`IntersectionObserver`, `threshold: 0.08`, `rootMargin: "0px 0px -36px 0px"`, settle-once stability, loading-ready gating, SSR/JSDOM safety) paired with Mercury CSS choreography: `540–740ms` ease-out entrances (`cubic-bezier(0.16, 1, 0.3, 1)`), `16–20px` vertical rise, `5–6px → 0px` blur-to-sharp reveals, `75–80ms` child staggers, animated timeline rail & dot markers, scroll-drawn SVG risk-intensity gauges (`stroke-dashoffset: 100px → 53px` on factual Central risk scores, strictly omitted on firewalled State cards), smooth `.ws-expand-grid` height+opacity disclosures, reversible `ContextDrawer` exit animation with focus restoration, and full `prefers-reduced-motion: reduce` support.
4. **Zero Regressions & Firewall Integrity Preserved:** `0` console errors, `0` page errors, `0` horizontal overflow on all 6 viewports, `tsc --noEmit` (`0` errors), Vitest (`56/56` files, `528/528` tests passed), `next build` (`31/31` routes clean), backend `pytest` (`10/10` workspace API & analytical firewall tests passed), and frozen production baseline SHA-256 verified unchanged (`50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7`).

---

## 2. Before-and-After Viewport Measurements

All measurements below were collected empirically on live Chromium instances rendering `http://localhost:3000/workspace` against the live FastAPI backend.

### 2.1 Space Utilisation & Container Geometry

| Viewport | Metric | Before (Task 1.17) | After (Task 1.17-V) | Delta / Improvement |
|---|---|---:|---:|---|
| **`1920 × 1080`** | Outer Container Width | `1360 px` (`70.8%`) | **`1800 px`** (`93.8%`) | `+440 px` (`+32.4%`) |
| | Usable Content Width | `1344 px` (`70.0%`) | **`1688 px`** (`87.9%`) | **`+344 px` (`+25.6%`)** |
| | Horizontal Gutters (L+R) | `16 px` inside fixed cap | `112 px` (`56 px` each side) | Balanced ultra-wide framing |
| | Horizontal Overflow | `PASS` (`1920`) | **`PASS` (`1920`)** | Zero overflow |
| **`1600 × 900`** | Outer Container Width | `1360 px` (`85.0%`) | **`1600 px`** (`100.0%`) | Full viewport container |
| | Usable Content Width | `1344 px` (`84.0%`) | **`1488 px`** (`93.0%`) | **`+144 px` (`+9.0 pts`)** |
| | Horizontal Overflow | `PASS` (`1600`) | **`PASS` (`1600`)** | Zero overflow |
| **`1440 × 900`** | Outer Container Width | `1360 px` (`94.4%`) | **`1440 px`** (`100.0%`) | Dynamic container |
| | Usable Content Width | `1344 px` (`93.3%`, cramped `8px` pad) | **`1352 px`** (`93.9%`, clean `44px` margins) | Target `90–94%` achieved cleanly |
| | Horizontal Overflow | `PASS` (`1440`) | **`PASS` (`1440`)** | Zero overflow |
| **`1280 × 800`** | Outer Container Width | `1280 px` | **`1280 px`** | Responsive |
| | Usable Content Width | `1264 px` (`98.8%`, cramped `8px` pad) | **`1192 px`** (`93.1%`, clean `44px` margins) | Eliminated cramped edge bleed |
| | Horizontal Overflow | `PASS` (`1280`) | **`PASS` (`1280`)** | Zero overflow |
| **`768 × 1024`** | Usable Content Width | `720 px` (`93.8%`) | **`720 px`** (`93.8%`, `24px` margins) | Stacked 1-col tablet layout |
| | Horizontal Overflow | `PASS` (`768`) | **`PASS` (`768`)** | Zero overflow |
| **`375 × 812`** | Usable Content Width | `367 px` (`97.9%`, cramped `4px` pad) | **`343 px`** (`91.5%`, clean `16px` margins) | Readable mobile gutters |
| | Horizontal Overflow | `PASS` (`375`) | **`PASS` (`375`)** | Zero overflow |

### 2.2 Grid Proportions, Sidebar Void Elimination & Lower-Section Expansion

| Viewport | Main Col (`8/12`) | Sidebar (`4/12`) | Trailing Void Below Sidebar (Before → After) | My Watchlist Width (Before → After) | Risk & Anticipation Width (Before → After) |
|---|---|---|---|---|---|
| **`1920 × 1080`** | `1116 px` (`66.1%`) × `768 px` | `544 px` (`32.2%`) × `643 px` | `935 px` → **`125 px` (`-86.6%`)** | `887 px` → **`1688 px` (`+90.3%`)** | `887 px` → **`1688 px` (`+90.3%`)** |
| **`1600 × 900`** | `983 px` (`66.0%`) × `768 px` | `477 px` (`32.1%`) × `676 px` | `935 px` → **`92 px` (`-90.2%`)** | `887 px` → **`1488 px` (`+67.8%`)** | `887 px` → **`1488 px` (`+67.8%`)** |
| **`1440 × 900`** | `892 px` (`66.0%`) × `768 px` | `432 px` (`32.0%`) × `696 px` | `935 px` → **`72 px` (`-92.3%`)** | `887 px` → **`1352 px` (`+52.4%`)** | `887 px` → **`1352 px` (`+52.4%`)** |
| **`1280 × 800`** | `785 px` (`65.9%`) × `791 px` | `379 px` (`31.8%`) × `728 px` | `972 px` → **`63 px` (`-93.5%`)** | `833 px` → **`1192 px` (`+43.1%`)** | `833 px` → **`1192 px` (`+43.1%`)** |
| **`768 × 1024`** | `720 px` (`100%`) stacked | `720 px` (`100%`) stacked | `0 px` → **`0 px`** | `720 px` → **`720 px`** | `720 px` → **`720 px`** (2-col md grid) |
| **`375 × 812`** | `343 px` (`100%`) stacked | `343 px` (`100%`) stacked | `0 px` → **`0 px`** | `343 px` → **`343 px`** | `343 px` → **`343 px`** (1-col stack) |

> **Target Proportion Verification (`1440×900`):**
> - Workspace usable width: **`93.9%`** (target: `90–94%`)
> - Main column share: **`66.0%`** (target: `65–70%`)
> - Sidebar share: **`32.0%`** (target: `30–35%`)
> - Consistent `28 px` column gap (`gap-7`) and `44 px` horizontal margins (`xl:px-[44px]`).
> - Prose line-length cap (`max-w-[74ch]`) enforced on development descriptions to maintain comfortable reading measure on `1600px` and `1920px` displays.

---

## 3. Architectural & Layout Rebalancing Details

### 3.1 Solution Chosen for Empty Sidebar Space (Option B + Option C Hybrid)
Rather than injecting artificial filler widgets or fake statistics into the right sidebar, the layout in `frontend/app/workspace/page.tsx` was re-architected into four harmonious vertical bands:

1. **Band 1 — Full-Width Workspace Header & Persona Selector:** Spans 100% of usable width (`WorkspaceHeader.tsx`), with `relative z-20` ensuring dropdown menus cleanly layer above subsequent bands.
2. **Band 2 — Full-Width Personalized Overview Strip:** Responsive metric tiles (`PersonalizedOverview.tsx`) scaling horizontally across the workspace width.
3. **Band 3 — Balanced 12-Column Primary Operational Band (`data-testid="workspace-primary-band"`):**
   - **Left `lg:col-span-8` (~66%):** `ImportantDevelopments` (default 4 high-priority items, height ~`768 px`).
   - **Right `lg:col-span-4 lg:sticky lg:top-[72px]` (~32%):** Contextual sidebar (`Ask Seance` + `Recent Activity & Alerts`, combined height ~`643–728 px`). Because the sidebar pairs strictly with Important Developments, both columns terminate within `63–125 px` of each other across `1280px–1920px` viewports, and `lg:sticky` keeps Ask Seance & Activity effortlessly reachable when the user expands additional developments.
4. **Band 4 — Full-Width Continuations:**
   - **My Watchlist (`UnifiedWatchlist.tsx`):** Breaks out to 100% workspace width using an institutional 2-column grid (`grid-cols-1 lg:grid-cols-2 gap-3.5`) for monitored Bills, Companies, Industries, and States.
   - **Risk & Anticipation Intelligence (`RiskAnticipationOverview.tsx`):** Breaks out to 100% workspace width using a 3-column analytical grid (`grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5`), eliminating premature bill-title truncation and dangling line wraps on State firewall notices (`State stock predictions remain strictly 0.`).
   - **Governance & Deep-Dive Footer:** Subtle full-width anchor links and non-advisory disclosure.

---

## 4. Scroll-Triggered Mercury Animation System

### 4.1 `ScrollRevealSection` (`frontend/components/workspace/ScrollRevealSection.tsx`)
- **Viewport Triggering:** Uses native `IntersectionObserver` (`threshold = 0.08`, `rootMargin = "0px 0px -36px 0px"`) to toggle `data-reveal-state="hidden" → "visible"` only when a below-the-fold section scrolls into the viewport.
- **Loading-Ready Gating (`ready={!loading}`):** Below-the-fold sections (`My Watchlist`, `Risk & Anticipation Intelligence`, `Governance Footer`) defer observer arming until live workspace data finishes initial hydration so they do not prematurely reveal while short loading skeletons occupy less vertical height.
- **Settle-Once Stability:** Once triggered, the observer disconnects (`unobserve` + `disconnect`), guaranteeing zero flickering or disappearing content on upward scrolling.
- **Above-the-Fold Continuity (`immediate`):** Header, Overview, Important Developments, Ask Seance, and Recent Activity use `immediate` mode to trigger crisp on-mount choreography without waiting for scroll.
- **SSR, Hydration & JSDOM Safety:** Initializes consistently across SSR and browser hydration (`isJsdomEnv()`), evaluates `window.matchMedia("(prefers-reduced-motion: reduce)")` client-side in `useEffect`, and cleans up all observers, `requestAnimationFrame` handles, and timeouts on unmount.

### 4.2 CSS Choreography (`frontend/app/globals.css`)

| Section / Surface | CSS Class(es) | Motion Profile | Reduced-Motion Behavior |
|---|---|---|---|
| **Workspace Header** | `.ws-header-enter`, `.ws-header-stagger` | `580ms` / `540ms` (`90ms` delay) `cubic-bezier(0.16, 1, 0.3, 1)`, `16px` rise, `blur(6px) → 0` | Instant `opacity: 1`, `filter: none`, `transform: none` |
| **Overview Metrics** | `.ws-metric-reveal` | `540ms` ease-out, sequential stagger `120ms + index × 80ms`, `16px` rise, `blur(6px) → 0` | Instant, zero movement |
| **Below-Fold Section Containers** | `.ws-reveal-block` | `600ms` opacity, `640ms` `translate3d(0, 20px, 0) → 0`, `560ms` `blur(6px) → 0` | Instant `opacity: 1`, `filter: none`, `transform: none` |
| **Staggered Cards / Bills / Prompts / Watchlist Items** | `.ws-reveal-item` | `540ms` opacity, `580ms` `translate3d(0, 16px, 0) → 0`, `500ms` `blur(5px) → 0`, `index × 75ms` stagger | Instant, zero blur/movement |
| **Legislative Stage & Evidence Pills** | `.ws-reveal-stage` | `460–480ms` (`90ms` delay), `6px` subtle micro-rise | Instant |
| **Activity Timeline Rail & Dots** | `.ws-timeline-rail::before`, `.ws-timeline-dot` | `640ms` vertical `scaleY(0 → 1)` rail draw + `460ms` staggered `scale(0.4 → 1)` indicator reveal (`100ms + index × 80ms`) | Full rail (`scaleY(1)`), instant dots |
| **Risk Intensity & Anticipation SVG Gauges** | `.ws-svg-draw-path` | `740ms` (`180ms` delay) `stroke-dashoffset: 100 → var(--svg-target-offset)` drawn strictly from real Central numeric risk/diffusion values (omitted on State/Intelligence firewalled cards) | Drawn immediately to final offset |
| **Expandable Panels & Ask Seance Chat** | `.ws-expand-grid` / `.ws-expand-inner` | Smooth `360ms` `grid-template-rows: 0fr → 1fr` + `320ms` opacity transition | Instant height switch |
| **Slide-Over Drawers (`ContextDrawer.tsx`)** | `.ws-drawer-enter`, `.ws-drawer-exit`, `.ws-backdrop-enter`, `.ws-backdrop-exit` | `300ms` slide-in (`32px → 0`) + reversible `220ms` slide-out (`0 → 32px`) & `200ms` backdrop fade on close; focus moves into panel on open and restores to trigger on `Escape`/close | Instant mount/unmount |

---

## 5. Actual Playwright Scroll-Animation & Interaction Evidence

Captured programmatically during `node scripts/browser_validation_task_1_17_v.js` at `1440×900` against the live app:

### 5.1 Initial State at `y = 0` (Before Scrolling)
- `reveal-developments` (above fold): `state: "visible"`, `opacity: "1"`, `filter: "blur(0px)"`, `transform: "matrix(1, 0, 0, 1, 0, 0)"`, `top: 402`
- `reveal-watchlist` (below fold, `top: 1218`): `state: "hidden"`, `opacity: "0"`, `filter: "blur(6px)"`, `transform: "matrix(1, 0, 0, 1, 0, 20)"`
- `reveal-risk` (below fold, `top: 1604`): `state: "hidden"`, `opacity: "0"`, `filter: "blur(6px)"`, `transform: "matrix(1, 0, 0, 1, 0, 20)"`

### 5.2 Mid-Flight Scroll-Triggered Transitions & Settled States
- **My Watchlist (`reveal-watchlist`):**
  - Entry trigger (`top: 736`): transitioned `hidden → visible` from `opacity: 0, blur(6px), translateY(20px)` (visually captured mid-unblur in `05a_scroll_watchlist_entering.png`)
  - Settled (`top: 540`): `state: "visible"`, `opacity: "1"`, `filter: "blur(0px)"`, `transform: "matrix(1, 0, 0, 1, 0, 0)"` (`05b_scroll_watchlist_revealed.png`)
- **Risk & Anticipation Intelligence (`reveal-risk`):**
  - Mid-flight capture (`top: 736`): `state: "visible"`, **`opacity: "0.164124"`**, **`filter: "blur(4.94945px)"`**, **`transform: "matrix(1, 0, 0, 1, 0, 16.9112)"`** (`06a_scroll_risk_entering.png`)
  - Settled (`top: 420`): `state: "visible"`, **`opacity: "1"`**, **`filter: "blur(0px)"`**, **`transform: "matrix(1, 0, 0, 1, 0, 0)"`** (`06b_scroll_risk_revealed.png`)
  - **SVG Risk Gauge Path Draw (State Bank of India, risk score `0.47`):** `strokeDasharray: "100px"`, `strokeDashoffset: "53px"` (`--svg-target-offset: 53`) — matching exact `100 - 47 = 53%` undrawn remainder.

### 5.3 Upward Scroll Stability, Drawer Focus Restoration & Reduced Motion
- **Upward Scroll to `y = 0`:** Both `reveal-watchlist` and `reveal-risk` remained `state: "visible"`, `opacity: "1"`, `filter: "blur(0px)"` — confirming zero flickering or re-hiding.
- **Reversible Drawer Exit & Accessibility:** Bill Detail Drawer and Advanced Analytics Drawer both slid in cleanly, exited smoothly and unmounted cleanly on `Escape`, and restored keyboard focus to the originating button (`drawerFocusRestoredTo: "inspect-analytics-btn-0"`).
- **`prefers-reduced-motion: reduce` Verification:**
  - `window.matchMedia("(prefers-reduced-motion: reduce)").matches === true`
  - At `y = 0` without scrolling: `reveal-watchlist` (`opacity: "1", filter: "none", transform: "none"`) and `reveal-risk` (`opacity: "1", filter: "none", transform: "none"`) rendered immediately visible with zero blur and zero offset (`10_reduced_motion_mode.png`).

---

## 6. Visual Evidence Gallery

All visual artifacts are stored in `docs/screenshots/task_1_17_v/` (with walkthrough video also archived in `docs/recordings/`):

| Artifact | Description |
|---|---|
| `docs/screenshots/task_1_17_v/00_before_1920x1080_fold.png` | Baseline before Task 1.17-V at `1920×1080` (above fold) |
| `docs/screenshots/task_1_17_v/00_before_1920x1080_full.png` | Baseline before Task 1.17-V at `1920×1080` full page showing `70%` width cap & `935px` right-sidebar void |
| `docs/screenshots/task_1_17_v/01_desktop_1920x1080_fold.png` | Refined `1920×1080` above the fold (`1688px` usable width) |
| `docs/screenshots/task_1_17_v/01b_desktop_1920x1080_full.png` | Refined `1920×1080` full page — balanced upper 8+4 band, full-width 2-col Watchlist & 3-col Risk |
| `docs/screenshots/task_1_17_v/02_desktop_1600x900_fold.png` | Refined `1600×900` desktop (`93.0%` usable width) |
| `docs/screenshots/task_1_17_v/03_desktop_1440x900_fold.png` | Refined `1440×900` primary desktop (`93.9%` usable width, `66% / 32%` columns) |
| `docs/screenshots/task_1_17_v/03b_desktop_1440x900_full.png` | Refined `1440×900` full page — only `72px` sidebar height delta |
| `docs/screenshots/task_1_17_v/04_laptop_1280x800_fold.png` | Refined `1280×800` laptop (`93.1%` usable width, clean `44px` margins) |
| `docs/screenshots/task_1_17_v/05a_scroll_watchlist_entering.png` | Live mid-flight blur-to-sharp entrance of My Watchlist on scroll |
| `docs/screenshots/task_1_17_v/05b_scroll_watchlist_revealed.png` | Settled sharp state of full-width 2-column My Watchlist |
| `docs/screenshots/task_1_17_v/06a_scroll_risk_entering.png` | Live mid-flight blur-to-sharp entrance of Risk & Anticipation (`opacity: 0.16, blur: 4.95px`) |
| `docs/screenshots/task_1_17_v/06b_scroll_risk_revealed.png` | Settled sharp state of full-width 3-column Risk & Anticipation + drawn SVG gauges |
| `docs/screenshots/task_1_17_v/07a_persona_investor.png` | Persona view: Investor |
| `docs/screenshots/task_1_17_v/07b_persona_business_owner.png` | Persona view: Business Owner |
| `docs/screenshots/task_1_17_v/07c_persona_analyst_researcher.png` | Persona view: Analyst / Researcher |
| `docs/screenshots/task_1_17_v/07d_persona_general_public.png` | Persona view: General Public |
| `docs/screenshots/task_1_17_v/08_expanded_developments_and_bill_drawer.png` | Expanded Important Developments + plain-language Bill Detail Drawer |
| `docs/screenshots/task_1_17_v/09_advanced_analytics_drawer.png` | Advanced Analytics Drawer (State Bank of India CAR windows, provenance, `[PREDICTION]`) |
| `docs/screenshots/task_1_17_v/10_reduced_motion_mode.png` | `prefers-reduced-motion: reduce` mode — immediate visibility, zero blur |
| `docs/screenshots/task_1_17_v/11_tablet_768x1024.png` | Responsive tablet layout (`768×1024`, stacked cleanly, zero overflow) |
| `docs/screenshots/task_1_17_v/12_mobile_375x812_top.png` | Responsive mobile layout (`375×812`, above fold, clean `16px` gutters) |
| `docs/screenshots/task_1_17_v/12b_mobile_375x812_scrolled.png` | Responsive mobile layout scrolled (`375×812`, zero horizontal overflow) |
| `docs/screenshots/task_1_17_v/task_1_17_v_workspace_walkthrough.webm` | Continuous `1440×900` top-to-bottom walkthrough recording (also copied to `docs/recordings/task_1_17_v_workspace_walkthrough.webm`) |

---

## 7. Regression, Build & Firewall Verification Results

| Check | Command | Result |
|---|---|---|
| **TypeScript Typecheck** | `cd frontend; npm run typecheck` (`tsc --noEmit`) | **PASS** — `0` errors |
| **Frontend Full Unit & Integration Suite** | `cd frontend; npm run test` (`vitest run`) | **PASS** — **56/56 test files, 528/528 tests passed** |
| **Next.js Production Build** | `cd frontend; npm run build` (`next build`) | **PASS** — Compiled cleanly, `31/31` routes generated |
| **Live Playwright Visual & Animation Suite** | `node scripts/browser_validation_task_1_17_v.js` | **PASS** — `0` console errors, `0` page errors, `0` horizontal overflow across all 6 viewports |
| **Backend Workspace API & Firewall Suite** | `.\.venv\Scripts\python.exe -m pytest tests/test_workspace_api.py tests/test_analytical_firewall_regression.py -q` | **PASS** — **10/10 tests passed** (Central/State statutory firewall & `0` State stock predictions verified) |
| **Frozen Production Baseline Integrity** | `Get-FileHash docs/production_baseline.json -Algorithm SHA256` | **PASS** — Exact match: `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` |

---

## 8. Files Created & Modified for Task 1.17-V

### Created
- `frontend/components/workspace/ScrollRevealSection.tsx` — IntersectionObserver Mercury scroll-reveal wrapper & `RevealContext`
- `scripts/browser_validation_task_1_17_v.js` — Automated multi-viewport layout, scroll-animation telemetry, reduced-motion, and video verification harness
- `docs/TASK_1_17_V_WORKSPACE_VISUAL_REFINEMENT.md` — This report
- `docs/screenshots/task_1_17_v/` — 22 verification screenshots + walkthrough video (mirrored to `docs/recordings/task_1_17_v_workspace_walkthrough.webm`)

### Modified
- `frontend/app/globals.css` — Mercury scroll-reveal transitions, blur-to-sharp keyframes, stagger intervals, timeline rail/dot draw, SVG `stroke-dashoffset` draw, `.ws-expand-grid`, reversible drawer animations, and complete `prefers-reduced-motion: reduce` overrides
- `frontend/app/workspace/page.tsx` — Dynamic `max-w-[1800px]` shell, balanced 12-column primary band with sticky contextual sidebar, full-width continuations for Watchlist and Risk & Anticipation Intelligence wrapped in `ScrollRevealSection`
- `frontend/components/ui/ContextDrawer.tsx` — Reversible exit animation (`220ms` slide-out + backdrop fade), focus transfer on open, and focus restoration to trigger on close
- `frontend/components/workspace/WorkspaceHeader.tsx` — Staggered persona bar reveal (`.ws-header-stagger`) and `z-20` dropdown layering
- `frontend/components/workspace/PersonalizedOverview.tsx` — Sequential metric tile stagger (`--stagger-index`)
- `frontend/components/workspace/ImportantDevelopments.tsx` — `.ws-reveal-item`/`.ws-reveal-stage` entrances, `max-w-[74ch]` readable prose cap, `.ws-expand-grid` disclosure
- `frontend/components/workspace/AIWorkspaceAssistant.tsx` — Staggered suggested prompt reveals and `.ws-expand-grid` smooth height+opacity chat/grounding expansion
- `frontend/components/workspace/ActivityAndAlerts.tsx` — Animated timeline rail (`.ws-timeline-rail`), staggered dot reveals (`.ws-timeline-dot`), and smooth filter transitions
- `frontend/components/workspace/UnifiedWatchlist.tsx` — Full-width 2-column institutional entity grid (`lg:grid-cols-2`), staggered reveals, inline remove confirmation highlight
- `frontend/components/workspace/RiskAnticipationOverview.tsx` — Full-width 3-column analytical grid (`md:grid-cols-2 xl:grid-cols-3`), factual scroll-drawn SVG risk & anticipation bars (`.ws-svg-draw-path`, strictly omitted on firewalled State cards), `.ws-expand-grid` for remaining monitored items
