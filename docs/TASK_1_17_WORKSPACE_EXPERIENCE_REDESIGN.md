# TASK 1.17 — LEGISLATIVE WORKSPACE EXPERIENCE REDESIGN
## Unified, Persona-Aware, Progressive Disclosure & Intelligent Workspace (`/workspace`)

**Project:** Seance — Legislative Intelligence and Decision Support Platform  
**Target Route:** `/workspace`  
**Status:** Complete — Verified & Ready for Visual Review  
**Production Baseline SHA-256:** `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` (VERIFIED UNCHANGED)

---

## 1. Existing Workspace Audit

Prior to making code changes, the complete `/workspace` route (`frontend/app/workspace/page.tsx`), its child components (`AIWorkspaceAssistant.tsx`, `PersonalizedPersonaHero.tsx`, `FirstRunGuidance.tsx`), onboarding persistence (`lib/onboarding/handoff.ts`), API clients (`lib/api/workspace.ts`, `watchlists.ts`, `alerts.ts`, `notifications.ts`, `bills.ts`, `companies.ts`, `ai.ts`), and backend router (`api/routers/workspace.py`) were audited alongside live Playwright captures (`00_before_workspace_fold.png` and `00_before_workspace_full.png`).

### Section-by-Section Audit of the Prior `/workspace` Implementation

| # | Existing Section | Component / Data Source | Observed Friction & Duplication | Audit Disposition |
|---|---|---|---|---|
| 1 | Workspace heading & top-level actions | `app/workspace/page.tsx` | 6 competing buttons (`Portfolio Exposure`, `Manage Watchlists`, `Alerts Center`, `Overview`, `Guidance`, `Refresh`) wrapped onto two uneven rows and duplicated `TopNavbar` links. | Rebuilt into compact Section A (`WorkspaceHeader`) with Persona Selector, Search (`⌘K`), Notification drawer trigger, ONE Cobalt primary CTA per persona, and a clean `More` menu. |
| 2 | Platform Discovery Guide | `FirstRunGuidance.tsx` | Permanent ~250px blue banner pushed real content below the fold until explicitly dismissed. | Preserved verbatim and relocated into contextual `GuidanceDrawer`, accessible via `More → Platform Discovery Guide`, header `Platform Guide`, and new-user empty state. |
| 3 | Organization & First-Run Workbench | `PersonalizedPersonaHero.tsx` | ~450px card displaying org badges, persona metadata, statutory notices, and key focus pills consumed the entire first 900px viewport. | Replaced on the main canvas by the compact 4-persona selector and persona-driven layout prioritization. `PersonalizedPersonaHero` preserved intact inside `GuidanceDrawer → Onboarding Setup` and unit tests. |
| 4 | Recommended Starting Actions | Inside `PersonalizedPersonaHero.tsx` | 4 large cards duplicating existing top-level navigation destinations (`/bills`, `/bills/compare`, `/predictions`, `/ai-analyst`, `/portfolio`, `/monitoring`). | Mapped to persona-specific Primary CTA, `More` dropdown, `GuidanceDrawer`, and restrained destination footer bar. |
| 5 | Workspace Statistics Strip | `workspaceApi.getSummary()` | 6 cramped cards mostly displaying `0` (`Notifications: 0`, `Active Alerts: 0`, `Watched Companies: 0`, `Industries: 0`, `Recent Changes: 0`) and visually diverging from `Monitored Entities` (`5 total items: 3 Bills, 2 Companies`). | Rebuilt into Section B (`PersonalizedOverview`) harmonizing watched counts faithfully from `summary` and `grouped`, displaying ONLY non-zero persona-ordered metrics, or rendering an actionable welcome card for zero-entity users. |
| 6 | Personalized Legislative Intelligence | `getDecisionIntelligence()` & `getChangeFeed()` | Rendered an empty container with 4 monospace badges (`MODELLED`, `KNOWLEDGE ONLY`, `LIVE`, `VERIFIED`) and a duplicate `Open Portfolio Exposure →` button whenever `decision-intelligence` was slow (>30s cold) or user had no portfolio holdings. | Rebuilt into Section C (`ImportantDevelopments`), placed immediately above the fold, merging `decisionIntel`, watched bills, and live verified bills from `billsApi.listBills` with plain-language explanations, epistemic tags, `[Understand this Bill]` drawer trigger, and progressive disclosure. |
| 7 | Monitored Entities | `getWatchlistActivity()` | Read-only list without quick add or remove-with-confirmation flows; duplicated attention metric navigation. | Rebuilt into Section D (`UnifiedWatchlist`) with `Bills / Companies / Industries / States` tabs, Intelligence Firewall labeling (`Quant Eligible` vs `Qualitative Intel Only`), inline remove confirmation (`watchlistsApi.removeItem`), and `+ Add Item` drawer. |
| 8 | Recent Activity Feed | `getActivity()` | Basic 3-button filter (`All / Alerts / Monitoring`) without alert acknowledgement or company/legislative filtering. | Rebuilt into Section E (`ActivityAndAlerts`) with compact timeline, 5 filters (`All`, `Legislative updates`, `Company exposure`, `Alerts`, `Monitoring`), `Mark read` acknowledgement (`alertsApi.markAsRead`), and calm empty state. |
| 9 | Risk & Anticipation Analytics Snapshot | `getAnalyticsSnapshot()` | Displayed all items at once with raw `NOT_FLAGGED` strings and broken blank `Direction:` / `Confidence:` labels on BILL cards (where backend `prediction_record` contains `{model, status}` rather than `{direction, confidence}`). | Rebuilt into Section F (`RiskAnticipationOverview`) displaying top 3 findings initially, plain-language anticipation statuses, fixed bill coverage readout, contextual glossary popovers, mandatory State/Intelligence firewalls, expandable remaining items, and `AdvancedAnalyticsDrawer`. |
| 10 | Workspace AI Assistant | `AIWorkspaceAssistant.tsx` | Large full-width bottom card with 6 verbose prompt chips and an unsynced 3-option Perspective selector. | Redesigned into Section G (`Ask Seance`) in the secondary column: compact header, 3–4 persona-synced prompts, expandable grounded chat thread, collapsible grounding sources, and non-advisory disclaimer. |

---

## 2. Before-and-After Information Architecture

### Before (Dense Operational Dashboard)
1. Header + 6 competing action buttons
2. Full-width 6-step `Platform Discovery Guide` (~250px)
3. Full-width `PersonalizedPersonaHero` + 4 `Recommended Starting Actions` cards (~450px)
   *(Entire 1440×900 above-the-fold viewport exhausted before any legislative data appeared)*
4. 6-column static stat strip (mostly zeros)
5. Empty `Your Legislative Intelligence` container with duplicate CTA
6. Two-column `Monitored Entities` (7 cols) + `Recent Activity Feed` (5 cols)
7. Dense 5-card `Risk & Anticipation Analytics Snapshot` with broken blank prediction lines
8. Full-width bottom `Workspace AI Assistant`

### After (Unified Decision-Intelligence Workspace)
1. **Section A — Clean Workspace Header (`WorkspaceHeader`)**: Editorial heading, persona-relevant plain-language subtitle, clean 4-stakeholder Persona Selector, Search (`⌘K`), Notification Drawer bell, ONE Mercury Cobalt primary CTA, and a clean `More` actions menu.
2. **Section B — Personalized Overview (`PersonalizedOverview`)**: Compact, spacious bar displaying only non-zero persona-ordered metrics with tabular numerals (or an actionable empty-state welcome card for brand-new users).
3. **Balanced 12-Column Decision Grid**:
   - **Primary Column (8 cols)**:
     - **Section C — Important Developments** *(Primary focus, immediately above the fold)*: Plain-language legislative updates, Central/State badges, stage labels, epistemic badges, `[Understand this Bill]` drawer trigger, and expandable disclosure for additional bills.
     - **Section D — My Watchlist**: Unified `Bills / Companies / Industries / States` tabs with View details, inline Remove confirmation, and `+ Add Item` drawer.
     - **Section F — Risk & Anticipation Intelligence**: Simplified top-3 overview with contextual glossary help popovers, strict State/Intelligence firewalls, `Inspect Detailed Analysis` drawer, expandable additional items, and `View Advanced Analytics →` (`/predictions`).
   - **Secondary Column (4 cols)**:
     - **Section G — Ask Seance**: Compact contextual AI assistant synced to the active persona with 3–4 tailored prompts, expandable multi-turn chat, and collapsible grounding evidence.
     - **Section E — Recent Activity & Alerts**: Compact chronological timeline with 5 filters (`All`, `Legislative updates`, `Company exposure`, `Alerts`, `Monitoring`), alert acknowledgement, and calm empty state.
4. **Restrained Destination & Governance Footer**: Single-line navigation preserving access to `/portfolio`, `/overview`, `/bills/compare`, `/monitoring`, and `/coverage`, plus non-advisory & statutory firewall statement.
5. **Contextual Slide-Over Drawers**: `BillDetailDrawer`, `AdvancedAnalyticsDrawer`, `WatchlistManagerDrawer`, `NotificationsDrawer`, `GuidanceDrawer`, and `CommandPalette`.

---

## 3. Persona-Based Content Mapping

Persona selection modifies **presentation, framing, metric priority, development ordering, primary CTA, and suggested AI prompts ONLY**. It never modifies user permissions, analytical eligibility, quantitative predictions, tenant boundaries, or statutory firewalls, and switching personas never clears watchlists or organization metadata.

| Dimension | Investor | Business Owner | Analyst / Researcher | General Public |
|---|---|---|---|---|
| **Primary Header CTA** | `Portfolio Exposure` (`/portfolio`) | `Compliance Monitor` (`/monitoring`) | `Browse Bill Dossiers` (`/bills`) | `Explore Legislation` (`/bills`) |
| **Overview Metric Priority** | Companies Watched → Bills Monitored → Alerts → Notifications | Bills Monitored → Alerts → Sectors → Notifications → Companies | Bills Monitored → Companies → Changes → Alerts → Notifications | Bills Monitored → Changes → Notifications → Alerts |
| **Developments Prioritization** | Watched + Central model-eligible bills with corporate exposure first | Watched + State enactments & sector compliance rules first | Watched + Central/State dossiers with full statutory scope & provenance | Watched + Enacted / passed milestones with stakeholder implications |
| **Plain-Language Framing** | Corporate & sector exposure across eligible Central bills (State marked qualitative) | Statutory compliance & licensing rules across affected sectors | Policy domain, statutory governance & epistemic classification | Affected civic/consumer stakeholder groups in jargon-free language |
| **Risk & Anticipation Emphasis** | Eligible Central securities with direction, confidence & anticipation status first | State statutory firewall & legislative compliance risk bands highlighted | Full risk scores, anticipation diagnostics & horizon drawer access | Clear plain-language significance & strict non-advisory / State firewall clarity |
| **Ask Seance AI Persona Mapping** | `INVESTOR` | `CORPORATE_POLICY` | `POLICY_RESEARCHER` | `GENERAL_PUBLIC` |
| **Ask Seance Suggested Prompts** | Watchlist changes, portfolio bills, unread alerts, watched company exposures | New business regulations, upcoming compliance, State activity, unread alerts | Watchlist changes, analytical evidence, compare statutory provisions, unread alerts | Plain-language bill explanation, who could be affected, watchlist changes, unread alerts |

---

## 4. Feature Relocation Table

| Existing Functionality | Previous Location | New Destination / Experience | Access Verified |
|---|---|---|---|
| Platform Discovery Guide (`FirstRunGuidance`) | Permanent 250px top banner on `/workspace` | Contextual `GuidanceDrawer` via `More → Platform Discovery Guide`, header `Platform Guide`, and new-user empty state | Verified (Playwright + Vitest) |
| First-Run Workbench (`PersonalizedPersonaHero`) | Permanent 450px top card on `/workspace` | Header Persona Selector + contextual `GuidanceDrawer → Onboarding Setup` via `More → Persona Setup & Focus` | Verified (Vitest + preserved exports) |
| Legislative Dossiers | Competing button + Action cards | Bill Details Drawer (`[Understand this Bill]` → `Open Full Dossier`) + `/bills` & `/bills/[billId]` | Verified (Playwright + Vitest) |
| Cross-Jurisdiction Comparison | Action card inside workbench | `More → Compare Legislation` + Destination Footer → `/bills/compare` + `TopNavbar` | Verified |
| Econometric Methodology & Horizons | Crammed into inline snapshot cards | `AdvancedAnalyticsDrawer` (Event-Study Windows, Pre-Event Anticipation, Methodology accordion) + `View Advanced Analytics →` `/predictions`, `/risk`, `/anticipation` | Verified (Playwright + Vitest) |
| AI Research Analyst | Large full-width bottom card | Compact right-rail `Ask Seance` (`AIWorkspaceAssistant`) + `Full Analyst →` `/ai-analyst` | Verified (Playwright + Vitest) |
| Portfolio Exposure | Duplicated across header, intelligence panel, and workbench | Single Cobalt Primary CTA (Investor persona) + Destination Footer → `/portfolio` + `TopNavbar` | Verified (Vitest + Playwright) |
| System Observatory / Coverage | Competing `Overview` header button | `More → Platform Overview` (`/overview`) & `More → System Coverage & Audit` (`/coverage`) + Destination Footer | Verified (Vitest) |
| Notifications & Alerts | Separate competing header links + duplicate alert counters | Unified Header Bell → `NotificationsDrawer` (with Mark Read / Mark All Read) + `/notifications` & `/alerts` | Verified (Playwright + Vitest) |
| Monitored Entities | Read-only list without add/remove controls | Unified `My Watchlist` with inline Remove confirmation + `WatchlistManagerDrawer` (`+ Add Item`) + `/watchlists` | Verified (Vitest + Playwright) |

---

## 5. Components Modified & Created

### New Files Created
- [`frontend/lib/workspace/personaConfig.ts`](file:///d:/Legislative-bill/frontend/lib/workspace/personaConfig.ts) — Canonical 4-persona workspace view config, plain-language formatters (`formatLegislativeStage`, `formatAnticipationStatus`, `formatRiskCategory`), glossary definitions, and localStorage persona persistence.
- [`frontend/components/workspace/TermHelpPopover.tsx`](file:///d:/Legislative-bill/frontend/components/workspace/TermHelpPopover.tsx) — Accessible contextual glossary popover (plain-language explanation + technical definition) with Escape and click-outside dismissal.
- [`frontend/components/workspace/WorkspaceHeader.tsx`](file:///d:/Legislative-bill/frontend/components/workspace/WorkspaceHeader.tsx) — Section A clean header, 4-stakeholder Persona Selector with keyboard Arrow navigation, Search/Command trigger, Notifications trigger, single Cobalt Primary CTA, and `More` dropdown.
- [`frontend/components/workspace/PersonalizedOverview.tsx`](file:///d:/Legislative-bill/frontend/components/workspace/PersonalizedOverview.tsx) — Section B non-zero persona-prioritized overview strip + actionable empty-state welcome card.
- [`frontend/components/workspace/ImportantDevelopments.tsx`](file:///d:/Legislative-bill/frontend/components/workspace/ImportantDevelopments.tsx) — Section C primary above-the-fold developments feed with jurisdiction filter, plain-language relevance, `[Understand this Bill]` trigger, and progressive disclosure expand/collapse.
- [`frontend/components/workspace/UnifiedWatchlist.tsx`](file:///d:/Legislative-bill/frontend/components/workspace/UnifiedWatchlist.tsx) — Section D consolidated `Bills / Companies / Industries / States` watchlist with inline removal confirmation and Intelligence Firewall badges.
- [`frontend/components/workspace/ActivityAndAlerts.tsx`](file:///d:/Legislative-bill/frontend/components/workspace/ActivityAndAlerts.tsx) — Section E compact chronological timeline with 5 filters and alert acknowledgement.
- [`frontend/components/workspace/RiskAnticipationOverview.tsx`](file:///d:/Legislative-bill/frontend/components/workspace/RiskAnticipationOverview.tsx) — Section F simplified top-3 overview with State & Intelligence firewalls, glossary popovers, and progressive disclosure.
- [`frontend/components/workspace/WorkspaceDrawers.tsx`](file:///d:/Legislative-bill/frontend/components/workspace/WorkspaceDrawers.tsx) — Contextual slide-over drawers (`BillDetailDrawer`, `AdvancedAnalyticsDrawer`, `WatchlistManagerDrawer`, `NotificationsDrawer`, `GuidanceDrawer`).
- [`frontend/__tests__/pages/task-1-17-workspace-redesign.test.tsx`](file:///d:/Legislative-bill/frontend/__tests__/pages/task-1-17-workspace-redesign.test.tsx) — Dedicated 8-test Task 1.17 unit & integration suite.
- [`scripts/browser_validation_task_1_17.js`](file:///d:/Legislative-bill/scripts/browser_validation_task_1_17.js) — Playwright E2E, responsive, accessibility, dual-theme, reduced-motion, and video walkthrough verification script.

### Existing Files Modified
- [`frontend/app/workspace/page.tsx`](file:///d:/Legislative-bill/frontend/app/workspace/page.tsx) — Refactored into the unified, persona-aware workspace orchestrator preserving all APIs, onboarding handoff, and routes.
- [`frontend/components/workspace/AIWorkspaceAssistant.tsx`](file:///d:/Legislative-bill/frontend/components/workspace/AIWorkspaceAssistant.tsx) — Compacted into `Ask Seance`, synced with workspace persona, added expandable grounded chat history and collapsible sources while keeping existing `aiApi.ask` contract.
- [`frontend/components/ui/ContextDrawer.tsx`](file:///d:/Legislative-bill/frontend/components/ui/ContextDrawer.tsx) — Enhanced with Mercury surface tokens and smooth slide-in/backdrop animation classes.
- [`frontend/app/globals.css`](file:///d:/Legislative-bill/frontend/app/globals.css) — Added scoped Task 1.17 Mercury workspace tokens (`--ws-*` calibrated for Onyx `#171721`, Graphite `#1e1e2a`, Obsidian `#272735`, Slate `#70707d`, Ash `#c3c3cc`, Ivory `#ededf3`, Cobalt `#5266eb` in dark mode and Mist daytime tokens in light mode) and reduced-motion-safe animation primitives.

### Preserved Untouched
- All backend routers, services, storage repositories, econometric pipelines, and production datasets (`api/`, `services/`, `storage/`, `data/`, `docs/production_baseline.json`).
- `frontend/components/layout/TopNavbar.tsx`, `frontend/components/workspace/FirstRunGuidance.tsx`, `frontend/components/workspace/PersonalizedPersonaHero.tsx`, `frontend/lib/onboarding/handoff.ts`, and all dedicated destination routes.

---

## 6. Features Preserved

- Full authentication, session handling, and multi-tenant isolation boundaries.
- Onboarding handoff persistence (`seance_onboarding_completed`, `seance_onboarding_draft`, `seance_first_run_guidance_dismissed`) and all 4 canonical persona archetypes.
- All watchlist API operations (`listWatchlists`, `createWatchlist`, `addItem`, `removeItem`) and entity categories (`Bills`, `Companies`, `Industries`, `States`).
- All alert and notification APIs (`listAlerts`, `markAsRead`, `markAllAsRead`, `listNotifications`, `archive`).
- Grounded Groq LLaMA 3.3 70B Workspace AI Assistant (`POST /api/v1/ai/ask`, `context_type: "workspace"`, `context_id: "workspace_home"`).
- Command Palette (`⌘K`) global navigation and entity search.
- Central/State statutory firewall (`0` State stock predictions) and Intelligence-only company isolation.
- Strict epistemic classification (`[FACT]`, `[OBSERVED]`, `[DERIVED]`, `[PREDICTION]`) and non-advisory disclosures.

---

## 7. Features Moved to Other Destinations

- **6-step Platform Discovery Tour** → Contextual `GuidanceDrawer` (`More → Platform Discovery Guide` or header `Platform Guide`).
- **Onboarding Org / Focus Orientation Card** → Contextual `GuidanceDrawer → Onboarding Setup` (`More → Persona Setup & Focus`).
- **Deep Event-Study CAR Windows, Anticipation Diffusion Diagnostics & Statistical Methodology** → `AdvancedAnalyticsDrawer` (`Inspect Detailed Analysis`) and dedicated `/predictions`, `/risk`, and `/anticipation` pages.
- **Full Bill Provisions & Official PDF Provenance** → `BillDetailDrawer` (`Understand this Bill`) and dedicated `/bills/[billId]` dossier.
- **Full Watchlist & Alert Rule Management** → `WatchlistManagerDrawer` (`+ Add Item`) and `/watchlists`, `/alerts`, `/notifications`.
- **Bill Comparison, Platform Overview & System Coverage** → `More` menu, Destination Footer, and unchanged `TopNavbar`.

---

## 8. Interaction & Animation Implementation

All workspace motion uses restrained CSS keyframes (`cubic-bezier(0.16, 1, 0.3, 1)`) with `animation-fill-mode: backwards` so settled elements never trap CSS stacking contexts:
- **Header entrance (`.ws-header-enter`)**: 260ms subtle fade + 6px rise on mount.
- **Persona transition (`.ws-persona-swap`)**: 220ms fade + 4px shift keyed on `activePersona` across Overview, Developments, Risk Intelligence, and AI prompts.
- **Metric reveal (`.ws-metric-reveal`)**: Clean reveal of active overview summary figures.
- **Staggered list & timeline entrance (`.ws-list-item-enter`)**: 45ms per-item stagger capped cleanly at 5 items so content settles immediately without sluggishness.
- **Drawer & backdrop transitions (`.ws-drawer-enter`, `.ws-backdrop-enter`)**: 240ms slide-in from right + 180ms backdrop fade.
- **Smooth expand/collapse (`.ws-expand-grid`)**: CSS `grid-template-rows: 0fr → 1fr` transition for Technical Metadata and Statistical Methodology accordions with zero layout jump.
- **Reduced motion**: Every workspace animation and transition is strictly disabled under `@media (prefers-reduced-motion: reduce)`, verified via Playwright (`15_reduced_motion_workspace.png`).

---

## 9. Accessibility Findings & Mitigations

- **Keyboard navigation**: Full Tab traversal, `ArrowLeft` / `ArrowRight` persona tab switching, `Escape` dismissal for all slide-over drawers, `TermHelpPopover`, `More` menu, and `CommandPalette`.
- **Visible focus states**: Consistent `focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]` across all buttons, links, tabs, inputs, and triggers (verified visually in `04_analyst_researcher_workspace.png`).
- **ARIA semantics**: Proper `role="tablist"` / `role="tab"` / `aria-selected` on Persona Selector and Activity filters; `aria-pressed` on Watchlist category toggles; `role="dialog"` + `aria-modal="true"` on drawers and glossary popovers; `aria-expanded` / `aria-controls` on progressive disclosure controls.
- **Stacking-context bug found & fixed during E2E**: CSS `animation-fill-mode: both` on `.ws-header-enter` and `.ws-metric-reveal` initially caused the Overview strip to intercept clicks on the `More` dropdown menu. Adding `relative z-20` to `WorkspaceHeader` and switching keyframes to `backwards` permanently resolved pointer interception.
- **Tailwind v4 `@theme` spacing collision found & fixed during visual review**: Global `@theme` rules (`--spacing-4: 4px`, `--spacing-8: 8px`) squashed `h-8` buttons and `w-4 h-4` icons in initial renders. Switching workspace interactive targets to explicit heights (`h-[34px]` / `h-9`) and explicit numeric icon sizes (`size={15}`, `size={16}`, `size={17}`) restored touch-friendly dimensions across desktop and mobile without altering global landing-page tokens.
- **Plain-language legibility**: Contextual `TermHelpPopover` icons explain *Cumulative Abnormal Return (CAR)*, *Anticipation Bias*, *Confidence Interval*, *Statutory Exposure*, *Model Eligibility*, and *Epistemic Labels* in plain language while retaining full technical definitions.

---

## 10. Responsive Screenshots & Walkthrough Recording

All visual evidence is stored in [`docs/screenshots/task_1_17/`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/):

| Artifact | Description | Viewport / Mode |
|---|---|---|
| [`00_before_workspace_fold.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/00_before_workspace_fold.png) | Pre-redesign above-the-fold capture (dense guidance + workbench pushing all bills off-screen) | 1440×900 (Before) |
| [`00_before_workspace_full.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/00_before_workspace_full.png) | Pre-redesign full-page capture | 1440×900 (Before) |
| [`01_default_workspace_dark_desktop.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/01_default_workspace_dark_desktop.png) | Redesigned default workspace above the fold (Mercury Dark) | 1440×900 Dark |
| [`01b_default_workspace_dark_full.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/01b_default_workspace_dark_full.png) | Redesigned full-page workspace (Sections A–G + Destination Footer) | 1440×900 Dark |
| [`02_investor_workspace.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/02_investor_workspace.png) | Investor persona view (`Portfolio Exposure`, Investor developments & prompts) | 1440×900 Dark |
| [`03_business_owner_workspace.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/03_business_owner_workspace.png) | Business Owner persona view (`Compliance Monitor`, State & regulatory focus) | 1440×900 Dark |
| [`04_analyst_researcher_workspace.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/04_analyst_researcher_workspace.png) | Analyst / Researcher view (keyboard `ArrowRight` transition + `Browse Bill Dossiers`) | 1440×900 Dark |
| [`05_general_public_workspace.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/05_general_public_workspace.png) | General Public view (`Explore Legislation`, plain-language stakeholder framing) | 1440×900 Dark |
| [`06_bill_details_drawer_open.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/06_bill_details_drawer_open.png) | Contextual Bill Details Drawer (`The Banking Laws (Amendment) Bill, 2024` plain-language breakdown) | 1440×900 Dark |
| [`07_expanded_advanced_analytics_drawer.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/07_expanded_advanced_analytics_drawer.png) | Expanded Risk & Anticipation + Advanced Analytics Drawer (live Event-Study CAR windows & anticipation diagnostics for State Bank of India) | 1440×900 Dark |
| [`08_notification_panel_open.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/08_notification_panel_open.png) | Unified Notifications & Alerts Drawer | 1440×900 Dark |
| [`09_guidance_drawer_open.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/09_guidance_drawer_open.png) | Relocated Platform Discovery Guide Drawer (accessible via `More` menu) | 1440×900 Dark |
| [`10_ai_assistant_interaction.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/10_ai_assistant_interaction.png) | Grounded `Ask Seance` AI Assistant response with collapsible sources & disclaimer | 1440×900 Dark |
| [`11_laptop_1280x800.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/11_laptop_1280x800.png) | Laptop responsive verification (0px horizontal overflow) | 1280×800 Dark |
| [`12_tablet_768x1024.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/12_tablet_768x1024.png) | Tablet responsive verification (0px horizontal overflow) | 768×1024 Dark |
| [`13_mobile_375x812.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/13_mobile_375x812.png) | Mobile responsive verification — top fold (0px horizontal overflow) | 375×812 Dark |
| [`13b_mobile_375x812_scrolled.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/13b_mobile_375x812_scrolled.png) | Mobile responsive verification — scrolled content | 375×812 Dark |
| [`14_light_mode_workspace.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/14_light_mode_workspace.png) | Dual-theme Light mode calibration verification | 1440×900 Light |
| [`15_reduced_motion_workspace.png`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/15_reduced_motion_workspace.png) | `prefers-reduced-motion: reduce` verification | 1440×900 Dark |
| [`task_1_17_workspace_walkthrough.webm`](file:///d:/Legislative-bill/docs/screenshots/task_1_17/task_1_17_workspace_walkthrough.webm) | Continuous Playwright walkthrough video (13.0 MB; mirrored at [`docs/recordings/task_1_17_workspace_walkthrough.webm`](file:///d:/Legislative-bill/docs/recordings/task_1_17_workspace_walkthrough.webm)) | 1440×900 → 375×812 |

---

## 11. Playwright Verification Results

Command: `node scripts/browser_validation_task_1_17.js` against live Next.js (`http://localhost:3000/workspace`) + FastAPI (`http://localhost:8000`).

- **Exit Code:** `0` (PASS)
- **Functional & Visual Checks Passed:** 12/12 stages (Default load, Investor/Business Owner/Analyst/Public persona switching + `ArrowRight` keyboard nav, Important Developments expand + Bill Details Drawer + `Escape` dismissal, Unified Watchlist tabs, Risk & Anticipation State Firewall + live Advanced Analytics Drawer, Notifications Drawer + Command Palette + relocated Discovery Guide Drawer, grounded Ask Seance query, Laptop/Tablet/Mobile layout checks, Light mode, `prefers-reduced-motion: reduce`).
- **Console Errors:** `0`
- **Uncaught Page Errors:** `0`
- **Responsive Overflow Audit:**
  - Desktop `1440×900`: `scrollWidth=1440`, `innerWidth=1440` — **PASS**
  - Laptop `1280×800`: `scrollWidth=1280`, `innerWidth=1280` — **PASS**
  - Tablet `768×1024`: `scrollWidth=768`, `innerWidth=768` — **PASS**
  - Mobile `375×812`: `scrollWidth=375`, `innerWidth=375` — **PASS**

---

## 12. Regression Test Results

| Suite | Command | Result |
|---|---|---|
| **TypeScript Typecheck** | `cd frontend && npm run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) |
| **Full Frontend Unit & Integration Suite** | `cd frontend && npm run test` (`vitest run`) | **PASS — 56/56 test files, 528/528 tests passed** (includes `workspace.test.tsx`, `task-1-7a`, `task-1-5b-2`, `task-1-15i`, `StatePredictionFirewall.test.tsx`, `IntelligenceCompanyFirewall.test.tsx`, and new `task-1-17-workspace-redesign.test.tsx`) |
| **Next.js Production Build** | `cd frontend && npm run build` | **PASS** — Compiled cleanly in 50s; 31/31 static & dynamic routes generated including `/workspace` |
| **Backend Regression Suite** | `pytest tests/test_workspace_api.py tests/test_analytical_firewall_regression.py tests/test_watchlist_service.py tests/test_alert_preferences_api.py tests/test_notification_center_service.py tests/test_saas_multitenant_e2e.py tests/test_api_prediction_risk_anticipation.py -q` | **PASS — 90/90 tests passed** |

---

## 13. Baseline & Statutory Firewall Verification

- **Frozen Production Baseline Manifest (`docs/production_baseline.json`) SHA-256:**
  - Expected: `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7`
  - Actual: `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` (**EXACT MATCH**)
- **Zero State Stock Predictions:** Verified in backend regression (`test_analytical_firewall_regression.py`), frontend unit tests (`StatePredictionFirewall.test.tsx`, `workspace.test.tsx`, `task-1-17-workspace-redesign.test.tsx`), and live browser rendering (`State Prediction Firewall Active — State stock predictions remain strictly 0.` on *The Telangana Goods and Services Tax (Second Amendment) Bill, 2026*). State bills are blocked from quantitative prediction fetches inside `AdvancedAnalyticsDrawer`.
- **Intelligence-Only Company Isolation:** Verified in `UnifiedWatchlist` (`Qualitative Intel Only`), `RiskAnticipationOverview`, `AdvancedAnalyticsDrawer`, and `IntelligenceCompanyFirewall.test.tsx`.
- **Epistemic & Non-Advisory Boundaries:** `[FACT]`, `[OBSERVED]`, `[DERIVED]`, and `[PREDICTION]` tags remain cleanly separated with explicit non-advisory disclaimers across Risk Intelligence, Advanced Analytics Drawer, and Ask Seance.

---

## 14. Known Issues & Limitations

1. **Cold latency on `/api/v1/workspace/decision-intelligence` (>30s):** On the current local backend without warm caching, `/api/v1/workspace/decision-intelligence` takes >30 seconds to evaluate cross-portfolio bill exposures. Per Part 11 (backend calculations and APIs preserved unchanged), `/workspace` fetches `decision-intelligence` non-blocking in the background while immediately populating **Important Developments** from the user's watched bills and fast `/api/v1/bills` records, merging `decision-intelligence` results seamlessly whenever available.
2. **Summary count vs. watchlist item count discrepancy in backend `default_user` seed:** The live `/api/v1/workspace/summary` endpoint reports `watched_bills: 1, watched_companies: 0` while `/api/v1/workspace/watchlist-activity` returns 3 bills and 2 companies in `default_watchlist`. Without altering backend calculations, `PersonalizedOverview` harmonizes displayed counts using `Math.max(summary_count, grouped_items_count)` so overview totals remain consistent with the visible `My Watchlist` rows.
3. **Global `@theme` spacing tokens (`--spacing-4`, `--spacing-8`) in `globals.css`:** Existing landing-page `@theme` tokens redefine Tailwind v4 spacing utilities `4` and `8` as `4px` and `8px`. All Task 1.17 workspace components intentionally use explicit sizing (`h-[34px]`, `h-9`, `gap-[16px]`, numeric SVG icon sizes) to avoid collisions while keeping landing-page CSS untouched.
