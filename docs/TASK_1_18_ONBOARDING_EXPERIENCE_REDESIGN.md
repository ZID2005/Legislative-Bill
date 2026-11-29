# TASK 1.18 — SEANCE ONBOARDING EXPERIENCE REDESIGN
## Premium Full-Screen Onboarding, Motion Design & Command Center Handoff

**Project:** Seance — Legislative Intelligence Platform  
**Target Route:** `/onboarding` (all eight stages)  
**Verification Date:** 2026-11-29  
**Visual Evidence Directory:** `docs/screenshots/task_1_18/`  
**Walkthrough Recording:** `docs/recordings/task_1_18_onboarding_walkthrough.webm` (`24.58 MB`)

---

## 1. Executive Summary

The Seance eight-stage onboarding experience has been redesigned from a rigid, enclosed 5/7 split dialogue box into an open, full-screen institutional setup journey floating directly above the unmodified full-viewport **GhostFibers** WebGL particle-fiber field.

Key architectural & visual transformations:
- **Absolute Background Preservation:** `GhostFibers.tsx`, `GhostFibers.css`, and `GhostFibersBackground.tsx` remain **100% unmodified** (`0 lines changed`). The giant translucent modal shell (`onboarding-main-shell`) that previously covered ~90% of the viewport was removed so the animated particle-fiber field sweeps freely across the entire screen behind all eight stages.
- **Minimal Header & Confirmed Draft Reset:** Removed `SETUP COMPLETE · 100%`, `STEP X OF 8 · XX%`, and redundant technical status badges. The top header now renders cleanly as `SEANCE / WORKSPACE SETUP` with a subtle secondary `Reset Draft` action backed by an accessible confirmation popover (`Cancel`, `Escape` dismissal, and `Confirm Reset`).
- **Modern Compact Eight-Stage Progress Navigation:** Replaced the mechanical percentage pill stepper with a restrained eight-node horizontal progress rail featuring a smoothly animated Mercury Cobalt track (`#5266eb`) and a quiet current-stage title line (`Step X of 8 · <Stage Title>`) with zero completion percentages.
- **Tailored Full-Screen Compositions Across All Eight Stages:** Replaced the forced identical split panel with content-appropriate layouts for each stage using the Seance Mercury design system (Onyx `#171721`, Graphite `#1e1e2a`, Obsidian `#272735`, Slate `#70707d`, Ash `#c3c3cc`, Ivory `#ededf3`, Cobalt `#5266eb`).
- **Stage 08 Workspace Ready Finale:** Replaced the split-panel Workspace Deployment Matrix (`MODULE 01 ARMED`, `READY FOR DISPATCH`, `100%`) with an editorial completion experience (`"Your workspace is ready."`), animated Cobalt/Ivory confirmation mark, compact real-data workspace summary, `Review Setup` secondary action, and `Enter Command Center` Cobalt primary CTA.
- **Preserved End-to-End Functionality & Persistence:** Preserved all eight stages, validation rules, `seance_onboarding_draft`, `seance_onboarding_completed`, `seance_onboarding_handoff`, backend organization/watchlist/alerts synchronization, keyboard accessibility, and Next.js 16 browser Back/Forward history (`popstate`).

---

## 2. Background Preservation Confirmation

### Source-Level Guarantee
`git diff --stat` confirms **zero modifications** to any background file:
- `frontend/components/onboarding/GhostFibers.tsx` — untouched
- `frontend/components/onboarding/GhostFibers.css` — untouched
- `frontend/components/onboarding/GhostFibersBackground.tsx` — untouched
- `frontend/app/onboarding/layout.tsx` — continues mounting `<GhostFibersBackground />` once at the route layout level (zero remounts across stages).

### Live WebGL2 DOM & Rendering Telemetry (`1440 × 900`)

| Metric | Before Redesign | After Redesign | Status |
|---|---|---|---|
| `ghost-fibers-background` mounted | `true` (`fixed`, `z-index: 0`) | `true` (`fixed`, `z-index: 0`) | **Preserved** |
| `ghost-fibers-canvas` WebGL2 active | `true` (`fallback: false`) | `true` (`fallback: false`) | **Preserved** |
| Canvas dimensions (`width × height`) | `1440 × 900` (`top: 0, left: 0`) | `1440 × 900` (`top: 0, left: 0`) | **Preserved** |
| Opaque / giant dialogue shell covering fibers | Present (`onboarding-main-shell`) | Removed (`oldDialogueShellRemoved: true`) | **Resolved** |
| Mouse hover focus & click pulse | Active | Active (unobstructed open margins) | **Preserved** |

### Before vs. After Background Baseline Comparison

| Before Redesign (Pure Background Baseline) | After Redesign (Pure Background Verification) |
|---|---|
| ![Before Background Baseline](screenshots/task_1_18/00b_before_background_baseline_1440x900.png) | ![After Background Preservation](screenshots/task_1_18/00b_after_background_preservation_1440x900.png) |

---

## 3. Before-and-After Visual Comparisons

### Stage 01 — Welcome & Platform Introduction (`1440 × 900`)

| Before (Rigid Dialogue Box) | After (Open Full-Screen Editorial) |
|---|---|
| ![Before Stage 1](screenshots/task_1_18/00a_before_stage1_1440x900.png) | ![After Stage 1](screenshots/task_1_18/01_stage1_welcome_1440x900.png) |

### Stage 03 — Analytical Persona Selection (`1440 × 900`)

| Before (Cramped Left List + Truncated Text + Emojis) | After (Full-Screen 2×2 Selectable Persona Grid) |
|---|---|
| ![Before Stage 3](screenshots/task_1_18/00d_before_stage3_persona_1440x900.png) | ![After Stage 3](screenshots/task_1_18/03_stage3_persona_1440x900.png) |

### Stage 08 — Workspace Ready (`1440 × 900`)

| Before (`SETUP COMPLETE · 100%` + Deployment Matrix) | After (Immersive Workspace Ready Finale) |
|---|---|
| ![Before Stage 8](screenshots/task_1_18/00c_before_stage8_completed_1440x900.png) | ![After Stage 8](screenshots/task_1_18/08_stage8_workspace_ready_1440x900.png) |

---

## 4. All Eight Redesigned Stages

Every stage uses a composition matched to its purpose while sharing unified Mercury glass surfaces, geometric SVG iconography (zero emojis), clean spacing, and exact `1440 × 900` single-viewport balance:

| Stage | Composition | Key Experience Improvements | Screenshot |
|---|---|---|---|
| **01 — Welcome** | Open centered editorial hero + 3 horizontal translucent pillars | `44px` display heading (`#ededf3`), calm `16px` lead (`#c3c3cc`), three balanced value cards over GhostFibers. | `01_stage1_welcome_1440x900.png` |
| **02 — Organization Profile** | Asymmetric 5/7 editorial narrative + translucent form surface | `44px`-tall Mercury inputs with Cobalt focus rings, styled `<select>`, tactile team-size controls, and crisp inline validation (`02b`). | `02_stage2_org_profile_1440x900.png` |
| **03 — Analytical Persona** | Spacious 2×2 selectable card grid | Full untruncated role titles & descriptions, geometric SVG icons, focus hints, and Cobalt selection checkmarks. | `03_stage3_persona_1440x900.png` |
| **04 — Jurisdiction Coverage** | Featured Central Parliament card + 2×2 State Assemblies grid | Live selection counter (`5 of 5 selected`), quick `Select all`, Space/Enter keyboard toggling, and quiet statutory firewall note. | `04_stage4_jurisdictions_1440x900.png` |
| **05 — Starter Watchlist** | Organized two-group entity grid (Central Legislation + State Enactments) | Clear `Central` vs `State (TS/KA)` scope pills, live selection count, keyboard toggling, and optional `Skip for now`. | `05_stage5_watchlist_1440x900.png` |
| **06 — Alert Preferences** | Centered grouped delivery controls | Three schedule cards with human-readable descriptions + modern Cobalt switch for In-App Alerts + honest `Requires SMTP setup` disabled email row + `Skip for now`. | `06_stage6_alerts_1440x900.png` |
| **07 — Platform Overview** | Balanced 2×2 architectural surface preview | Reflects user's selected persona and tracked jurisdiction count across Command Center, Legislative Explorer, Predictions Engine, and Grounded AI Analyst; footer primary CTA transitions to `Finish Setup`. | `07_stage7_overview_1440x900.png` |
| **08 — Workspace Ready** | Centered editorial finale + compact summary panel | Animated Cobalt/Ivory checkmark ring, `"Your workspace is ready."`, full user-configured summary, truthful readiness confirmation, `Review Setup`, and `Enter Command Center`. | `08_stage8_workspace_ready_1440x900.png` |

### Complete Eight-Stage Gallery

| Stage 02 — Organization Profile | Stage 02b — Validation Feedback |
|---|---|
| ![Stage 2](screenshots/task_1_18/02_stage2_org_profile_1440x900.png) | ![Stage 2 Validation](screenshots/task_1_18/02b_stage2_validation_error_1440x900.png) |

| Stage 04 — Jurisdiction Coverage | Stage 05 — Starter Watchlist |
|---|---|
| ![Stage 4](screenshots/task_1_18/04_stage4_jurisdictions_1440x900.png) | ![Stage 5](screenshots/task_1_18/05_stage5_watchlist_1440x900.png) |

| Stage 06 — Alert Preferences | Stage 07 — Platform Overview |
|---|---|
| ![Stage 6](screenshots/task_1_18/06_stage6_alerts_1440x900.png) | ![Stage 7](screenshots/task_1_18/07_stage7_overview_1440x900.png) |

| Reset Draft Confirmation Popover | Command Center Handoff (`/workspace`) |
|---|---|
| ![Reset Draft Confirmation](screenshots/task_1_18/09_reset_draft_confirm_1440x900.png) | ![Command Center Handoff](screenshots/task_1_18/10_command_center_handoff_1440x900.png) |

---

## 5. Stage Transition & Motion System Behavior

All foreground onboarding animations are scoped strictly to `.ob-*` rules in `frontend/app/globals.css` so the landing page and workspace are untouched, and every timer is cleaned up on unmount or rapid step switches:

1. **Coordinated Exit → Enter Stage Transitions:** Moving forward or backward fades and shifts the outgoing stage (`135ms`, `translate3d(0, ±8px, 0)`) before revealing the incoming stage (`340–360ms`, `cubic-bezier(0.16, 1, 0.3, 1)`), keeping the GhostFibers background completely stationary with zero flicker and zero wide horizontal sliding.
2. **Blur-to-Sharp Editorial Headings (`.ob-heading-reveal`):** Headings resolve smoothly from `blur(5px)` + `10px` upward travel to crisp focus over `460ms`, followed `65ms` later by supporting copy (`.ob-subtitle-reveal`).
3. **Staggered Surface Entrances (`.ob-item-reveal`):** Cards and grouped fields settle smoothly at `48ms` intervals (`calc(85ms + var(--ob-idx) * 48ms)`).
4. **Selection & Form Feedback:** `.ob-glass-card` transitions border, translucent Cobalt wash, press scale (`0.992`), and check-circle reveal (`.ob-check-reveal`) without bounce; inputs transition smoothly into `#5266eb` focus borders with soft Cobalt halos.
5. **Progress Track Motion:** Continuous Mercury Cobalt fill rail animates `width` over `500ms cubic-bezier(0.16, 1, 0.3, 1)` as steps advance (`0% → 14.29% → ... → 100%`) while completed nodes transition cleanly into filled Cobalt checks.
6. **Stage 08 Confirmation Reveal:** Animated SVG stroke-draw ring (`.ob-confirm-ring`, `680ms`) followed by crisp checkmark stroke draw (`.ob-confirm-check`, `420ms`) paired with blur-to-sharp headline reveal.

| Mid-Transition Stage 08 Reveal (`+190ms`) | Settled Stage 08 Completion (`1440 × 900`) |
|---|---|
| ![Stage 8 Mid-Transition](screenshots/task_1_18/08b_stage8_transition_mid_1440x900.png) | ![Stage 8 Settled](screenshots/task_1_18/08_stage8_workspace_ready_1440x900.png) |

---

## 6. Form, Control & Button Hierarchy Changes

- **Primary Actions (`.ob-btn-primary`):** Mercury Cobalt (`#5266eb`, hover `#6073f0`), crisp white `13.5–14px` semibold typography, consistent `44px–46px` height, subtle top-edge specular highlight, and gentle press feedback (`Continue`, `Finish Setup`, `Enter Command Center`).
- **Secondary Actions (`.ob-btn-secondary`):** Neutral translucent Obsidian glass (`rgba(39, 39, 53, 0.56)`), `1px solid rgba(255, 255, 255, 0.12)`, hover elevation (`Back`, `Review Setup`).
- **Tertiary / Optional Actions:** Quiet text actions (`Skip for now` on optional Stages 5 & 6; `Select all` on Stage 4; subtle `Reset Draft` in header with confirmation popover).
- **Tailwind v4 Spacing Audit:** Resolved an important codebase-specific interaction where `globals.css` `@theme` defines `--spacing-4: 4px`, `--spacing-8: 8px`, `--spacing-12: 12px`, `--spacing-72: 72px` for Mercury tokens; explicit pixel utilities (`w-[16px]`, `h-[46px]`, `w-[288px]`, `gap-[16px]`) were used across onboarding controls so every icon, popover, button, and card gap renders with exact precision without altering global landing-page tokens.

---

## 7. Responsive Verification Results

Verified live in Chromium across all five required viewport classes with **zero horizontal overflow (`scrollWidth === innerWidth`)** on every viewport and single-viewport desktop/laptop fit:

| Viewport | Tested Stage(s) | Measured Dimensions (`W × H`) | Horizontal Overflow | Screenshot |
|---|---|---|---|---|
| **Desktop (`1920 × 1080`)** | Stage 8 | `1920 × 1080` | **PASS** (`1920 / 1920`) | `11a_desktop_1920x1080_stage8.png` |
| **Desktop (`1440 × 900`)** | All Stages 1–8 | `1440 × 900` (all 8 stages) | **PASS** (`1440 / 1440`) | `01_`–`08_..._1440x900.png` |
| **Laptop (`1280 × 800`)** | Stage 3 | `1280 × 800` | **PASS** (`1280 / 1280`) | `11b_laptop_1280x800_stage3.png` |
| **Tablet (`768 × 1024`)** | Stage 3 & Stage 8 | `768 × 1024` | **PASS** (`768 / 768`) | `11c`, `11d` |
| **Mobile (`375 × 812`)** | Stage 1, Stage 3, Stage 8 | `375 × 1251 / 1212 / 1169` (natural stack) | **PASS** (`375 / 375`) | `11e`, `11f`, `11g` |

| Desktop (`1920 × 1080`) | Laptop (`1280 × 800`) |
|---|---|
| ![Desktop 1920x1080](screenshots/task_1_18/11a_desktop_1920x1080_stage8.png) | ![Laptop 1280x800](screenshots/task_1_18/11b_laptop_1280x800_stage3.png) |

| Tablet (`768 × 1024` — Stage 3) | Tablet (`768 × 1024` — Stage 8) |
|---|---|
| ![Tablet Stage 3](screenshots/task_1_18/11c_tablet_768x1024_stage3.png) | ![Tablet Stage 8](screenshots/task_1_18/11d_tablet_768x1024_stage8.png) |

| Mobile (`375 × 812` — Stage 1) | Mobile (`375 × 812` — Stage 3) | Mobile (`375 × 812` — Stage 8) |
|---|---|---|
| ![Mobile Stage 1](screenshots/task_1_18/11e_mobile_375x812_stage1.png) | ![Mobile Stage 3](screenshots/task_1_18/11f_mobile_375x812_stage3.png) | ![Mobile Stage 8](screenshots/task_1_18/11g_mobile_375x812_stage8.png) |

---

## 8. Reduced-Motion Verification (`prefers-reduced-motion: reduce`)

Verified via Chromium `reducedMotion: "reduce"` emulation (`12_reduced_motion_stage8_1440x900.png`):
- `window.matchMedia("(prefers-reduced-motion: reduce)").matches === true`
- Stage transitions bypass exit/enter timers and switch instantaneously.
- All `.ob-*` animations and transitions are disabled via `@media (prefers-reduced-motion: reduce)`:
  - Headline computed `opacity: "1"`, `filter: "none"` immediately on mount.
  - Workspace summary panel computed `opacity: "1"` immediately.
  - Confirmation SVG ring computed `strokeDashoffset: "0px"` immediately.
- GhostFibers follows its existing unmodified reduced-motion static render path.

![Reduced Motion Stage 8](screenshots/task_1_18/12_reduced_motion_stage8_1440x900.png)

---

## 9. Onboarding Persistence, History & API Synchronization Verification

| Mechanism | Verification Result |
|---|---|
| **`seance_onboarding_draft`** | Saved continuously on edits; verified live reload on Stage 5 restores exact step (`5`), org name, persona, jurisdictions, and watchlist selection. Cleared upon completion or confirmed Reset Draft. |
| **`seance_onboarding_completed`** | Persisted via `saveOnboardingHandoff()` on `Enter Command Center`; returning to `/onboarding` restores Stage 08 Workspace Ready without restarting at Stage 01. |
| **`seance_onboarding_handoff`** | Synchronized alongside `seance_onboarding_completed` in `lib/onboarding/handoff.ts`, read as fallback on hydration, and cleared on confirmed Reset Draft. |
| **Backend Organization Sync** | Live `GET /api/v1/account/organization` hydrates tenant organization status/name when no local draft exists; `PATCH /api/v1/account/organization` executes for authorized `OWNER`/`ADMIN` sessions (verified in unit tests and respects RBAC for `MEMBER` sessions). |
| **Watchlist & Alert Sync** | `watchlistsApi.createWatchlist`, `watchlistsApi.addItem` (mapped to verified canonical repository bill IDs with `entity_type: "BILL"`), and `alertsApi.updatePreferences` execute cleanly with `200/201` responses and `0` HTTP errors. |
| **Browser Back / Forward (`popstate`)** | Preserved Next.js 16 App Router internal `history.state` (`__NA`, `__PRIVATE_NEXTJS_INTERNALS_TREE`) while storing `{ step }` in `pushState` / `replaceState`; verified live `page.goBack()` (`3 → 2`) and `page.goForward()` (`2 → 3`). |
| **Review Setup & Command Center Handoff** | `Review Setup` returns to Stage 2 preserving all user entries; `Enter Command Center` routes cleanly to `/workspace`, where the Command Center displays `"Meridian Sovereign Research"` and `"Investor"` persona automatically. |

---

## 10. Automated Verification Results

### A. Playwright Live Browser Suite (`scripts/browser_validation_task_1_18.js`)
- **Result:** **17 / 17 checks PASSED** (`exit code 0`)
- **Console errors:** `0`
- **Uncaught page errors:** `0`
- **Artifacts:** `25` screenshots (before + after + responsive + reduced motion) in `docs/screenshots/task_1_18/` + continuous `24.58 MB` walkthrough recording in `docs/recordings/task_1_18_onboarding_walkthrough.webm`.

### B. TypeScript, Unit Tests & Production Build

| Gate | Command | Result |
|---|---|---|
| **ESLint (Onboarding Files)** | `npx eslint app/onboarding/... components/onboarding/... lib/onboarding/handoff.ts` | **PASS** (`0` errors, `0` warnings) |
| **TypeScript Typecheck** | `npm run typecheck` (`tsc --noEmit`) | **PASS** (`0` errors) |
| **Full Frontend Vitest Suite** | `npm test` (`vitest run`) | **PASS** — **57 / 57 test files, 536 / 536 tests passed** (includes new `task-1-18-onboarding-redesign.test.tsx`) |
| **Next.js Production Build** | `npm run build` (`Next.js 16.3.5 Turbopack`) | **PASS** — compiled cleanly, all `31 / 31` static/dynamic routes built |

---

## 11. Files Modified / Added

| File | Purpose |
|---|---|
| `frontend/app/onboarding/layout.tsx` | Open full-viewport foreground wrapper preserving unmodified `<GhostFibersBackground />` |
| `frontend/app/onboarding/page.tsx` | Redesigned 8-stage full-screen orchestration, minimal header, confirmed Reset Draft, smooth exit/enter transitions, Next.js-safe history sync, RBAC-aware backend sync |
| `frontend/components/onboarding/OnboardingConnectedStepper.tsx` | Modern compact 8-stage progress rail with animated Mercury Cobalt track & current stage title (zero percentages) |
| `frontend/components/onboarding/OnboardingStageContent.tsx` | Purpose-built full-screen compositions for all 8 stages, Mercury forms/cards/toggles, geometric SVG icons, and Stage 08 Workspace Ready finale |
| `frontend/lib/onboarding/handoff.ts` | Preserves & synchronizes `seance_onboarding_completed`, `seance_onboarding_draft`, and `seance_onboarding_handoff` |
| `frontend/app/globals.css` | Scoped `.ob-*` Mercury translucent glass surfaces, form/button treatments, stage transitions, and `prefers-reduced-motion` rules |
| `frontend/__tests__/pages/task-1-18-onboarding-redesign.test.tsx` | Dedicated Task 1.18 unit & integration test suite |
| `frontend/__tests__/pages/onboarding.test.tsx` | Updated onboarding flow assertions for confirmed Reset Draft & Stage 08 Workspace Ready |
| `frontend/__tests__/pages/task-1-15h-onboarding-integration.test.tsx` | Updated integration assertions for Task 1.18 Stage 08 & confirmed Reset Draft |
| `frontend/__tests__/components/task-1-15d-ghost-fibers-and-stepper.test.tsx` | Updated stepper assertions verifying stage label display & removal of `100%` badge |
| `scripts/browser_validation_task_1_18.js` | Live Playwright verification, screenshot capture, and walkthrough video recorder |

---

## 12. Known Issues & Notes

- **Organization PATCH RBAC Boundary:** In the local evaluation environment, the default user session (`default_user`) carries the `MEMBER` role while `PATCH /api/v1/account/organization` requires `OWNER` or `ADMIN`. Onboarding inspects `/api/v1/auth/me` and executes `PATCH /api/v1/account/organization` only when the session holds `OWNER`/`ADMIN` privileges, eliminating spurious `403 Forbidden` console errors for standard members while preserving full backend organization synchronization for administrators and preserving local handoff data for all users.
- **No Unrelated Scope Modified:** Landing page, workspace routes, GhostFibers WebGL files, and backend analytical calculations were strictly untouched.
