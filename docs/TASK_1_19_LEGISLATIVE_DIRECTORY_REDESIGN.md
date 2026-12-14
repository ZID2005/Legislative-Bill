# TASK 1.19 — SEANCE LEGISLATIVE DIRECTORY REDESIGN & NAVIGATION CLEANUP
## Editorial Legislative Discovery, Dual-Theme Mercury Calibration & Navigation Cleanup

**Project:** Seance — Legislative Intelligence Platform  
**Target Route:** `/bills` (Bills Directory) & Main `TopNavbar` Legislation Dropdown  
**Verification Date:** 2026-11-30  
**Production Baseline SHA-256:** `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` (**VERIFIED UNCHANGED**)  
**Screenshots Directory:** [`docs/screenshots/task_1_19/`](file:///d:/Legislative-bill/docs/screenshots/task_1_19/)  
**Continuous Walkthrough Video:** [`docs/recordings/task_1_19_bills_directory_walkthrough.webm`](file:///d:/Legislative-bill/docs/recordings/task_1_19_bills_directory_walkthrough.webm) (`9.99 MB`)

---

## 1. Design Changes & Visual Transformation

The Bills Directory (`/bills`) has been redesigned from a cramped, generic database table with hardcoded dark-navy surfaces into a modern, high-clarity legislative research and discovery index built on the Seance Mercury design language with full Light and Dark theme parity.

### Key Visual & Experience Improvements
1. **Editorial Header (`DirectoryHeader`):**
   - Replaced the basic heading and decorative `[FACT]` epistemic badge with an editorial header featuring the `LEGISLATIVE INTELLIGENCE` eyebrow, crisp `Bills Directory` display heading, clear supporting copy, and a tabular authoritative record readout (`66 Indexed Enactments`).
   - Automatically distinguishes filtered result counts from the full canonical registry when filters or search queries are active (e.g., `44 Matching Enactments` · `Showing filtered view of 66 total indexed records`).
2. **Modern Segmented Jurisdiction Navigation (`JurisdictionSegmentedNav`):**
   - Redesigned `All Legislation`, `Central Parliament`, and `State Assemblies` as a tactile segmented control with a smooth sliding **Mercury Cobalt (`#5266eb`)** active pill, full `ArrowLeft` / `ArrowRight` / `Home` / `End` keyboard navigation, and URL query synchronization (`?jurisdiction=central|state`).
   - Paired cleanly with a vector-icon `Table` / `Cards` layout switcher (`?view=cards`).
3. **Prominent Legislative Discovery Search & Real-Data Filter Popover (`DirectorySearchAndFilters`):**
   - Replaced the narrow `w-80` search input (which previously truncated its own placeholder at `"or mini"`) with a full-width `44px`-tall discovery bar supporting title, bill number, ministry, and canonical identifier queries, `/` keyboard focus shortcut, `180ms` debounced typing, immediate `Enter` / `Clear` actions, and an inline refresh spinner.
   - Added a clean `Sort` selector (`Newest Introduced`, `Year`, `Title`) and an accessible `Filters` popover exposing **only** attributes backed by real data and `GET /api/v1/bills`:
     - **Legislative Status** (`Passed Both Houses`, `Introduced`, `In Committee`, `Draft`)
     - **Modeling Eligibility** (`Level 1 · Market Modelled`, `Level 2 · State Statutory (Conditional)`, `Level 2 · Statutory Intelligence Only`)
     - **State Assembly** (`Andhra Pradesh`, `Karnataka`, `Kerala`, `Telangana`)
     - **Corporate Exposure** (`With Corporate Exposures`, `Zero Mapped Exposures`)
   - Avoids redundant active-filter chip bars below the search field since jurisdiction switching is handled directly by the segmented navigation above, search clearing is inline inside the search input, and secondary filters display a live count badge on `Filters` with an in-popover `Reset filters` action.
4. **Redesigned Table View (`DirectoryTableView`):**
   - Eliminated single-line title truncation (`line-clamp-1 max-w-md`), multi-line wrapping `L2 · Legislative Intelligence` badges, raw underscore status strings (`passed_both`), emoji jurisdiction pills (`🏛` / `🗺`), and tiny `Dossier ↗` links.
   - Displays full legislative titles with generous width alongside high-legibility `12.5px` secondary metadata (`DirectorySecondaryMeta`: crisp `--bd-meta-text` monospace bill numbers/identifiers & years paired with framed `--bd-category-*` policy-domain category pills).
   - Features a subtle `190ms` `.bd-table-row` hover transition (Obsidian/Cobalt-wash surface shift + `2px` left-edge Mercury Cobalt hairline accent) with zero layout shift and zero continuously moving elements.
   - Visually distinguishes `Central Parliament` from `State` enactments while prominently displaying the actual State name (`Telangana`, `Kerala`, `Karnataka`, `Andhra Pradesh`).
   - Uses aligned tabular numerals for `Exposures` (highlighting non-zero corporate exposures while visually muting `0` so zero never implies an exposure), crisp single-line `L1 Market Modelled` / `L2 Statutory Intel` indicators with hover/focus tooltips and a header `ModelingTierInfoPopover`, and a keyboard-accessible `View Dossier →` action.
5. **Redesigned Cards View (`DirectoryCardsView`):**
   - Rebuilt the 3-column desktop / 2-column tablet / 1-column mobile card presentation with a short, restrained `260ms` `.bd-card-enter` entrance (`6px` rise, `20ms` stagger capped at 6 items, zero continuous motion), full titles, high-legibility bill number & framed category metadata, actual State names, restrained status pills, concise 2-line statutory summaries, modeling tier indicators, conditional exposure pills (shown only when `company_exposure_count > 0`), and `View Dossier →` actions.
   - Fixed a critical pre-existing Light Mode defect where `BillCard` hardcoded `bg-[#0c1322]` (dark navy) behind dark `#0f172a` text, rendering card titles unreadable in Light theme.

### Before vs. After Visual Comparisons (`1440 × 900`)

#### Dark Theme — Table View
| Before Redesign | After Redesign (Mercury Dark) |
|---|---|
| ![Before Dark Table](screenshots/task_1_19/00a_before_bills_table_dark_1440x900.png) | ![After Dark Table](screenshots/task_1_19/01_bills_directory_dark_1440x900.png) |

#### Light Theme — Table View
| Before Redesign (Washed-out Badges & Truncated Titles) | After Redesign (Calibrated Daytime Contrast) |
|---|---|
| ![Before Light Table](screenshots/task_1_19/00d_before_bills_light_1440x900.png) | ![After Light Table](screenshots/task_1_19/02_bills_directory_light_1440x900.png) |

#### Light Theme — Cards View
| Before Redesign (Hardcoded Dark Navy Card Bug) | After Redesign (Clean Semantic Daytime Cards) |
|---|---|
| ![Before Light Cards](screenshots/task_1_19/00e_before_bills_cards_light_1440x900.png) | ![After Light Cards](screenshots/task_1_19/02b_bills_cards_light_1440x900.png) |

#### Dark Theme — Cards View
| Before Redesign (Missing State Names & Raw `passed_both`) | After Redesign (Balanced 3-Column Editorial Cards) |
|---|---|
| ![Before Dark Cards](screenshots/task_1_19/00b_before_bills_cards_dark_1440x900.png) | ![After Dark Cards](screenshots/task_1_19/08_cards_view_dark_1440x900.png) |

---

## 2. Component & File Changes

| File | Action | Purpose |
|---|---|---|
| [`frontend/app/globals.css`](file:///d:/Legislative-bill/frontend/app/globals.css) | Modified | Added scoped `--bd-*` dual-theme semantic tokens (Mercury Onyx/Graphite/Obsidian/Slate/Ash/Ivory/Cobalt in dark mode; existing Seance semantic tokens in light mode) and `.bd-*` motion + `prefers-reduced-motion` rules. |
| [`frontend/components/layout/TopNavbar.tsx`](file:///d:/Legislative-bill/frontend/components/layout/TopNavbar.tsx) | Modified | Removed redundant standalone `State Assemblies` entry from `NAV_GROUPS` (`legislation` dropdown) while retaining all 7 legitimate links and preserving active-group highlighting on `/states`. |
| [`frontend/app/bills/page.tsx`](file:///d:/Legislative-bill/frontend/app/bills/page.tsx) | Modified | Wrapped `<BillsContent />` in a `<Suspense>` boundary with a theme-aware route skeleton for Next.js 16 App Router URL search-param synchronization. |
| [`frontend/app/bills/BillsContent.tsx`](file:///d:/Legislative-bill/frontend/app/bills/BillsContent.tsx) | Modified | Rebuilt directory orchestrator preserving `billsApi.listBills`, pagination, sorting, debounced search, URL synchronization, State boundary notice, and Table/Cards switching. |
| [`frontend/components/bills/directory/DirectoryHeader.tsx`](file:///d:/Legislative-bill/frontend/components/bills/directory/DirectoryHeader.tsx) | Created | Editorial header with `LEGISLATIVE INTELLIGENCE` eyebrow, heading, description, and filtered-vs-total count distinction. |
| [`frontend/components/bills/directory/JurisdictionSegmentedNav.tsx`](file:///d:/Legislative-bill/frontend/components/bills/directory/JurisdictionSegmentedNav.tsx) | Created | Accessible 3-option segmented jurisdiction control with sliding Mercury Cobalt active indicator and `Table` / `Cards` switcher. |
| [`frontend/components/bills/directory/DirectorySearchAndFilters.tsx`](file:///d:/Legislative-bill/frontend/components/bills/directory/DirectorySearchAndFilters.tsx) | Created | `44px` search discovery control (`/` shortcut, clear button, refresh spinner), sort selector, and real-data filter popover with active filter count badge. |
| [`frontend/components/bills/directory/DirectoryIndicators.tsx`](file:///d:/Legislative-bill/frontend/components/bills/directory/DirectoryIndicators.tsx) | Created | Restrained status pills, Central vs. State + State-name indicators, secondary metadata formatter, `L1`/`L2` modeling tier badges + tooltips, `ModelingTierInfoPopover`, and `View Dossier` action links. |
| [`frontend/components/bills/directory/DirectoryTableView.tsx`](file:///d:/Legislative-bill/frontend/components/bills/directory/DirectoryTableView.tsx) | Created | Semantic, sticky-header 6-column legislative table with deterministic sorting and mobile stacked list adaptation. |
| [`frontend/components/bills/directory/DirectoryCardsView.tsx`](file:///d:/Legislative-bill/frontend/components/bills/directory/DirectoryCardsView.tsx) | Created | Responsive 3/2/1-column legislative card grid with accurate metadata and conditional exposure pills. |
| [`frontend/components/bills/directory/DirectorySupportViews.tsx`](file:///d:/Legislative-bill/frontend/components/bills/directory/DirectorySupportViews.tsx) | Created | Tabular pagination, actionable empty state, loading skeletons, and restrained State statutory boundary notice with expandable `<StatePredictionFirewall />`. |
| [`frontend/__tests__/pages/task-1-19-bills-directory-redesign.test.tsx`](file:///d:/Legislative-bill/frontend/__tests__/pages/task-1-19-bills-directory-redesign.test.tsx) | Created | Dedicated unit & integration test suite verifying Task 1.19 header, segments, keyboard nav, search/filters, table/cards, dossier links, and navbar cleanup. |
| [`frontend/__tests__/pages/task-1-7a-global-navigation-and-dashboards.test.tsx`](file:///d:/Legislative-bill/frontend/__tests__/pages/task-1-7a-global-navigation-and-dashboards.test.tsx) | Modified | Updated `TopNavbar` Legislation dropdown assertion to confirm `State Assemblies` removal and retention of all 7 remaining entries. |
| [`scripts/browser_validation_task_1_19.js`](file:///d:/Legislative-bill/scripts/browser_validation_task_1_19.js) | Created | Automated Playwright visual verification, overflow audit, theme telemetry, and continuous `.webm` walkthrough recorder. |

**Strictly Untouched Scope:** Landing page (`/` and `MercuryNavbar.tsx`), `/workspace`, `/onboarding`, `/states` and `/states/[state]` pages, backend FastAPI routers/services, statutory firewalls, and `docs/production_baseline.json`.

---

## 3. Theme Verification (Dark & Light Parity)

Zero Bills Directory components inspect `useTheme()` or hardcode dark-only hex colors. All surfaces, borders, text levels, status pills, jurisdiction tags, search inputs, popovers, and hover states consume semantic `--bd-*` CSS custom properties in `globals.css`:

- **Dark Theme (Mercury Tokens):**
  - Canvas: Onyx `#171721` (`rgb(23, 23, 33)`)
  - Table / Card / Popover Surfaces: Graphite `#1e1e2a`
  - Elevated Controls & Row Hover: Obsidian `#272735`
  - Structural Borders & Muted Glyphs: Slate `#70707d`
  - Supporting Copy: Ash `#c3c3cc`
  - Primary Headings & Titles: Ivory `#ededf3` (`rgb(237, 237, 243)`)
  - Active Jurisdiction Pill & Focus Halo: Cobalt `#5266eb`
- **Light Theme (Seance Semantic Daytime Tokens):**
  - Canvas: `var(--bg-base)` (`#f2f4f8` / `rgb(242, 244, 248)`)
  - Table / Card / Popover Surfaces: `var(--bg-surface)` (`#ffffff` / `rgb(255, 255, 255)`)
  - Elevated Controls: `var(--bg-secondary)` (`#f1f5f9`) & `var(--ws-surface-elevated)` (`#eaedf4`)
  - Primary Text: `var(--text-primary)` (`#0f172a` — `16.1:1` WCAG AAA contrast)
  - Secondary Text: `var(--text-secondary)` (`#334155` — `9.5:1` contrast)
  - Active Jurisdiction Pill: Mercury Cobalt `#5266eb` with crisp `#ffffff` text (`4.71:1` WCAG AA contrast)

---

## 4. Navigation Cleanup Verification

- Removed **only** the redundant standalone `State Assemblies` entry from the main `TopNavbar` `Legislation` dropdown (`frontend/components/layout/TopNavbar.tsx`).
- Verified live in Playwright (`10_legislation_dropdown_cleaned_1440x900.png`) that the `Legislation` mega-menu renders cleanly (`7 views`) above the Bills Directory with all 7 legitimate links intact:
  1. `Bills Directory` (`/bills`)
  2. `Legislative Explorer` (`/explorer`)
  3. `Latest Enactments` (`/latest-bills`)
  4. `Upcoming Calendar` (`/upcoming-legislation`)
  5. `Live Intake Feed` (`/live-discovery`)
  6. `Bill Comparison` (`/bills/compare`)
  7. `Platform Overview` (`/overview`)
- Users access State Assembly enactments seamlessly via **`Legislation → Bills Directory → State Assemblies`** (`/bills?jurisdiction=state`), while `/states` and `/states/[state]` routes remain completely intact (`states.test.tsx` passing).

![Cleaned Legislation Dropdown](screenshots/task_1_19/10_legislation_dropdown_cleaned_1440x900.png)

---

## 5. Data Integrity & Frozen Baseline Verification

Verified against the live FastAPI backend (`http://localhost:8000/api/v1/bills`) and automated regression suites:
- **Total Indexed Enactments:** `66` (`All Legislation`) — zero records removed, truncated, or mocked.
- **Central Parliament Enactments:** `22` (`20` `ELIGIBLE` Level 1 Market Modelled production acts + `2` `NOT_ELIGIBLE` Level 2 auxiliary records).
- **State Assembly Enactments:** `44` (`12` Andhra Pradesh, `11` Karnataka, `11` Kerala, `10` Telangana) — all classified accurately under Level 2 Statutory Intelligence with `0` stock predictions.
- **Search, Filters, Sorting, Pagination & Dossier Routing:** Verified live (`"Banking"` returns `9` matching enactments; Filter popover refines by stage/tier/state/exposure; `Exposures` and `Title` column sorting update `aria-sort` and row order; pagination advances across pages `1–3`; clicking `View Dossier` navigates cleanly to `/bills/[billId]`).
- **Frozen Production Baseline Manifest (`docs/production_baseline.json`):**
  - Expected SHA-256: `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7`
  - Verified SHA-256: `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` (**EXACT MATCH**)

| Central Parliament Filter (`22` of `66`) | State Assemblies Filter (`44` of `66`) |
|---|---|
| ![Central Filter](screenshots/task_1_19/04_filter_central_parliament_1440x900.png) | ![State Filter](screenshots/task_1_19/05_filter_state_assemblies_1440x900.png) |

| Search Discovery (`"Banking"` → `9` of `66`) | Filter Popover & Modeling Tier Info Popover |
|---|---|
| ![Search Interaction](screenshots/task_1_19/06_search_interaction_1440x900.png) | ![Filter Popover](screenshots/task_1_19/06b_filter_popover_1440x900.png) |

| Modeling Tier Explanatory Popover | Bill Dossier Navigation (`/bills/[billId]`) |
|---|---|
| ![Modeling Tier Popover](screenshots/task_1_19/07b_modeling_tier_popover_1440x900.png) | ![Bill Dossier Navigation](screenshots/task_1_19/09_bill_dossier_navigation_1440x900.png) |

---

## 6. Responsive Verification Results

Validated live in Chromium across all five required viewport sizes with **zero horizontal overflow (`scrollWidth === innerWidth`)** in every layout:

| Viewport | Mode(s) Tested | Measured Width (`scrollWidth / innerWidth`) | Overflow Status | Screenshot(s) |
|---|---|---|---|---|
| **Desktop (`1920 × 1080`)** | Table | `1920 / 1920` | **PASS** | `11a_desktop_1920x1080.png` |
| **Desktop (`1440 × 900`)** | Table & Cards (Dark + Light) | `1440 / 1440` | **PASS** | `01`, `02`, `02b`, `08` |
| **Laptop (`1280 × 800`)** | Table | `1280 / 1280` | **PASS** | `11b_laptop_1280x800.png` |
| **Tablet (`768 × 1024`)** | Adapted Table & 2-Column Cards | `768 / 768` | **PASS** | `12a`, `12b` |
| **Mobile (`375 × 812`)** | Adapted Stacked List & 1-Column Cards | `375 / 375` | **PASS** | `13a`, `13b` |

| Desktop (`1920 × 1080`) | Laptop (`1280 × 800`) |
|---|---|
| ![Desktop 1920x1080](screenshots/task_1_19/11a_desktop_1920x1080.png) | ![Laptop 1280x800](screenshots/task_1_19/11b_laptop_1280x800.png) |

| Tablet (`768 × 1024` — Adapted Table) | Tablet (`768 × 1024` — 2-Column Cards) |
|---|---|
| ![Tablet Table](screenshots/task_1_19/12a_tablet_768x1024_table.png) | ![Tablet Cards](screenshots/task_1_19/12b_tablet_768x1024_cards.png) |

| Mobile (`375 × 812` — Adapted List) | Mobile (`375 × 812` — Cards View) |
|---|---|
| ![Mobile List](screenshots/task_1_19/13a_mobile_375x812_list.png) | ![Mobile Cards](screenshots/task_1_19/13b_mobile_375x812_cards.png) |

---

## 7. Accessibility & Reduced-Motion Verification

- **Keyboard Navigation:**
  - Jurisdiction segmented control implements WAI-ARIA `role="tablist"` / `role="tab"` / `aria-selected` with roving `tabIndex` and `ArrowLeft`, `ArrowRight`, `Home`, and `End` key bindings.
  - `/` focuses the discovery search input; `Escape` clears active search text or closes open popovers (`Filter` dialog, `Modeling Tier` info dialog, and `TopNavbar` menus).
  - All sortable `<th>` headers expose keyboard-focusable `<button>` triggers and update `aria-sort="ascending" | "descending" | "none"`.
  - Every `View Dossier` link exposes a descriptive accessible name (`aria-label="View Dossier for <Bill Title>"`) and visible Cobalt `focus-visible` ring.
- **Reduced Motion (`prefers-reduced-motion: reduce`):**
  - Verified live under Chromium `reducedMotion: "reduce"` emulation (`14_reduced_motion_1440x900.png`): `window.matchMedia("(prefers-reduced-motion: reduce)").matches === true`, `headerAnimationName === "none"`, and `headerOpacity === "1"` immediately on mount.

![Reduced Motion Mode](screenshots/task_1_19/14_reduced_motion_1440x900.png)

---

## 8. Playwright Visual Verification Summary

Executed `node scripts/browser_validation_task_1_19.js` against live Next.js (`http://localhost:3000`) + FastAPI (`http://localhost:8000`):
- **Exit Code:** `0` (**ALL 14 MANDATORY CHECKS PASSED**)
- **Console Errors:** `0`
- **Uncaught Page Errors:** `0`
- **Screenshots Generated:** `20` PNG captures (5 pre-redesign baselines + 15 post-redesign states/themes/viewports) in `docs/screenshots/task_1_19/`
- **Walkthrough Video:** `docs/recordings/task_1_19_bills_directory_walkthrough.webm` (`9.99 MB`)

---

## 9. Regression, TypeScript & Production Build Results

| Verification Gate | Command | Result |
|---|---|---|
| **TypeScript Typecheck** | `cd frontend && npm run typecheck` (`tsc --noEmit`) | **PASS** (`0` errors) |
| **ESLint (Task 1.19 Files)** | `npx eslint app/bills/page.tsx app/bills/BillsContent.tsx components/bills/directory components/layout/TopNavbar.tsx __tests__/pages/task-1-19-bills-directory-redesign.test.tsx` | **PASS** (`0` errors, `0` warnings) |
| **Frontend Unit & Integration Suite** | `cd frontend && npm test` (`vitest run`) | **PASS — 58 / 58 test files, 543 / 543 tests passed** |
| **Next.js Production Build** | `cd frontend && npm run build` (`Next.js 16.3.5`) | **PASS** — Compiled cleanly, all static & dynamic routes generated |
| **Backend Regression Suite** | `pytest tests/test_unified_legislative_discovery.py tests/test_analytical_firewall_regression.py tests/test_api_endpoints.py tests/test_state_bill_foundation.py tests/test_state_corporate_exposure.py -q` | **PASS — 110 / 110 tests passed** |
| **Frozen Baseline SHA-256** | `(Get-FileHash docs\production_baseline.json -Algorithm SHA256).Hash` | **PASS** (`50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7`) |

---

## 10. Known Issues & Notes

1. **Tailwind v4 `@theme` Spacing Overrides in `globals.css`:** Global landing-page `@theme` tokens define `--spacing-4: 4px`, `--spacing-8: 8px`, `--spacing-12: 12px`, etc. All new Task 1.19 Bills Directory components intentionally use explicit pixel utilities (`h-[44px]`, `px-[20px]`, `gap-[16px]`, numeric SVG icon sizes) so spacing is exact across all viewports without altering landing-page CSS tokens.
2. **Unnumbered Central Enactments:** In the authoritative repository, 22 Central records do not carry a formal parliamentary `bill_number` string; for those records, the secondary metadata row preserves and displays the canonical `bill_id` identifier alongside the legislative year and substantive policy domain.
