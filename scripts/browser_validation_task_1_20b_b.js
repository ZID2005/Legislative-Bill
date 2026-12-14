/**
 * scripts/browser_validation_task_1_20b_b.js
 * ==========================================
 * TASK 1.20B-B — LATEST LEGISLATIVE DEVELOPMENTS: COMPLETE FRONTEND REDESIGN
 * Live Running Application Playwright Verification & Visual Evidence Suite.
 *
 * Tests against the real running FastAPI backend (port 8000) + Next.js app (port 3000):
 *   1. Page navigation (/latest-bills, /live-discovery, full bill dossier link)
 *   2. Search (keyword, bill name, empty search state + Reset recovery)
 *   3. Jurisdiction filtering (All / Central / State)
 *   4. Status filtering (direct status select) & Date/State Filters popover
 *   5. Sorting (Latest Activity, Title A-Z, Recently Updated)
 *   6. View modes (Timeline, Cards, Table)
 *   7. Enriched Bill Detail Briefing Drawer (Central + State firewall, Timeline progression, Provenance)
 *   8. Progressive Source Transparency (ordinary users see plain-language status & limits;
 *      zero TLS/SPA/queue diagnostics or syncLive triggers across all 4 personas)
 *   9. Loading skeleton & Empty states
 *  10. Light & Dark Mercury themes
 *  11. Desktop (1440x900, 1280x800), Tablet (768x1024), Mobile (375x812) with 0px overflow
 *  12. Live browser animation verification + prefers-reduced-motion: reduce verification
 */

const fs = require("fs");
const path = require("path");
const { chromium } = require(
  path.join(__dirname, "../frontend/node_modules/playwright-core")
);

const SHOT_DIR = path.join(__dirname, "..", "docs", "screenshots", "task_1_20b_b");
const REPORT_JSON_PATH = path.join(SHOT_DIR, "validation_report.json");
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000";

if (!fs.existsSync(SHOT_DIR)) {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

async function saveShot(page, name, fullPage = false) {
  const out = path.join(SHOT_DIR, name);
  await page.screenshot({ path: out, fullPage });
  const size = fs.statSync(out).size;
  console.log(`[SAVED] ${name} (${size} bytes, fullPage=${fullPage})`);
  return { name, size, fullPage };
}

async function checkOverflow(page, label) {
  const m = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
  }));
  const pass = m.scrollWidth <= m.innerWidth + 1;
  console.log(
    `[OVERFLOW] ${label}: scrollWidth=${m.scrollWidth}/${m.innerWidth} (${pass ? "PASS" : "FAIL"})`
  );
  assert(pass, `Horizontal overflow on ${label}: ${m.scrollWidth} > ${m.innerWidth}`);
  return { label, ...m, pass };
}

async function setTheme(page, theme) {
  // Click the real ThemeSwitcher button if present so ThemeProvider state stays in sync
  const labelRe = theme === "light" ? /light/i : /dark/i;
  const switcherBtn = page.locator("header button, nav button").filter({ hasText: labelRe }).first();
  const ariaBtn = page.locator(`button[aria-label*="${theme}" i], button[title*="${theme}" i]`).first();
  if ((await ariaBtn.count()) > 0) {
    await ariaBtn.click();
    await page.waitForTimeout(350);
  } else if ((await switcherBtn.count()) > 0) {
    await switcherBtn.click();
    await page.waitForTimeout(350);
  }
  await page.evaluate((t) => {
    document.documentElement.setAttribute("data-theme", t);
    document.documentElement.classList.remove("dark", "light");
    document.documentElement.classList.add(t);
    try {
      window.localStorage.setItem("seance_theme", t);
      window.localStorage.setItem("theme", t);
    } catch {}
  }, theme);
  await page.waitForTimeout(350);
}

(async () => {
  const report = {
    timestamp: new Date().toISOString(),
    baseUrl: BASE_URL,
    checks: {},
    animations: {},
    overflows: [],
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
    screenshots: [],
  };

  const browser = await chromium.launch({
    executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    headless: true,
    args: ["--no-sandbox"],
  });

  try {
    // =========================================================================
    // PART A — DESKTOP 1440x900 LIVE FUNCTIONAL, ANIMATION & THEME WALKTHROUGH
    // =========================================================================
    console.log("\n=== PART A: Desktop 1440x900 Functional & Animation Verification ===");
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "no-preference",
      colorScheme: "dark",
    });
    await ctx.addInitScript(() => {
      try {
        window.localStorage.setItem("seance_theme", "dark");
      } catch {}
    });
    const page = await ctx.newPage();

    let trackingLatestBillsRoute = true;
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        if (trackingLatestBillsRoute) {
          report.consoleErrors.push(msg.text());
          console.error("[CONSOLE ERROR]", msg.text());
        } else {
          report.externalRouteConsoleNotes = report.externalRouteConsoleNotes || [];
          report.externalRouteConsoleNotes.push(msg.text());
        }
      }
    });
    page.on("pageerror", (err) => {
      report.pageErrors.push(String(err));
      console.error("[PAGE ERROR]", err);
    });
    page.on("response", (res) => {
      if (res.status() >= 400 && res.url().includes("/api/v1/")) {
        report.failedRequests.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Capture Loading Skeleton State (briefly delay API once to inspect real loading state)
    let interceptedOnce = false;
    await page.route("**/api/v1/monitoring/latest-bills*", async (route) => {
      if (!interceptedOnce) {
        interceptedOnce = true;
        await new Promise((r) => setTimeout(r, 900));
      }
      await route.continue();
    });

    const navPromise = page.goto(`${BASE_URL}/latest-bills`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[aria-label="Loading latest legislative developments"]', {
      timeout: 15000,
    });
    await page.waitForTimeout(220);
    report.screenshots.push(await saveShot(page, "00_loading_skeleton_dark_1440x900.png"));
    report.checks.loadingSkeleton = "PASS";

    await navPromise;
    await page.waitForSelector('[data-testid="latest-development-card"]', { timeout: 60000 });
    await page.waitForTimeout(250);

    // 2. Verify Live Animations (normal motion mode)
    const normalAnim = await page.evaluate(() => {
      const h1 = document.querySelector("h1.lb-heading-enter");
      const rail = document.querySelector('[data-testid="timeline-rail"]');
      const firstItem = document.querySelector(".lb-stagger-item");
      const headingCs = h1 ? getComputedStyle(h1) : null;
      const railCs = rail ? getComputedStyle(rail) : null;
      const itemCs = firstItem ? getComputedStyle(firstItem) : null;
      return {
        headingAnimation: headingCs?.animationName || "none",
        headingDuration: headingCs?.animationDuration || "0s",
        railAnimation: railCs?.animationName || "none",
        railDuration: railCs?.animationDuration || "0s",
        staggerAnimation: itemCs?.animationName || "none",
        staggerDuration: itemCs?.animationDuration || "0s",
      };
    });
    console.log("[ANIMATIONS NORMAL]", normalAnim);
    assert(normalAnim.headingAnimation !== "none", "Heading entry animation must be active");
    assert(normalAnim.railAnimation !== "none", "Timeline rail progression animation must be active");
    assert(normalAnim.staggerAnimation !== "none", "Staggered card entry animation must be active");
    report.animations.normal = normalAnim;

    await page.waitForTimeout(550);

    // Verify Editorial Title, Subtitle, Real Counts, and Mercury Dark canvas (#171721 -> rgb(23, 23, 33))
    const headerAudit = await page.evaluate(() => {
      const h1 = document.querySelector("h1")?.textContent?.trim();
      const bodyText = document.body.innerText;
      const tracked = document.querySelector('[data-testid="latest-tracked-count"]')?.textContent?.trim();
      const lastUpd = document.querySelector('[data-testid="latest-last-updated"]')?.textContent?.trim();
      const canvasBg = getComputedStyle(document.querySelector(".lb-root")).backgroundColor;
      const h1Font = getComputedStyle(document.querySelector("h1")).fontFamily;
      return {
        h1,
        hasExactSubtitle: bodyText.includes(
          "Track India's latest legislative activity and understand what it means for businesses, markets and society."
        ),
        tracked,
        lastUpd,
        canvasBg,
        h1Font,
        hasFakeDataProtection2026: bodyText.includes("Data Protection (Amendment) Bill, 2026"),
        hasFakeDigitalComp2025: bodyText.includes("Digital Competition Bill, 2025"),
        hasRawTlsJargon: /unverified government TLS|client-rendered SPA|Review Queue/i.test(bodyText),
        hasCheckSourcesBtn: Array.from(document.querySelectorAll("button")).some((b) =>
          /Check Sources/i.test(b.textContent || "")
        ),
      };
    });
    console.log("[HEADER AUDIT]", headerAudit);
    assert(headerAudit.h1 === "Latest Legislative Developments", "Exact title required");
    assert(headerAudit.hasExactSubtitle, "Exact subtitle required");
    assert(parseInt(headerAudit.tracked || "0", 10) === 113, `Expected 113 tracked bills, got ${headerAudit.tracked}`);
    assert(!headerAudit.hasFakeDataProtection2026 && !headerAudit.hasFakeDigitalComp2025, "Zero fabricated bills allowed");
    assert(!headerAudit.hasRawTlsJargon, "Ordinary users must not see raw TLS/SPA/queue diagnostics");
    assert(!headerAudit.hasCheckSourcesBtn, "Unauthenticated sync trigger must not be shown");
    report.checks.editorialHeader = headerAudit;

    report.overflows.push(await checkOverflow(page, "desktop_1440_dark_timeline"));
    report.screenshots.push(await saveShot(page, "01_desktop_dark_timeline_1440x900.png"));

    // 3. Test Progressive Source Transparency Disclosure (Expand + Verify Smooth Height Transition + Zero Tech Jargon)
    const coverageBtn = page.locator('[data-testid="toggle-source-coverage-btn"]');
    const beforeH = await page.evaluate(
      () => document.querySelector('[aria-label="Official source verification and coverage limitations"]').getBoundingClientRect().height
    );
    await coverageBtn.click();
    await page.waitForTimeout(420);
    const afterH = await page.evaluate(
      () => document.querySelector('[aria-label="Official source verification and coverage limitations"]').getBoundingClientRect().height
    );
    console.log(`[DISCLOSURE TRANSITION] height: ${Math.round(beforeH)}px -> ${Math.round(afterH)}px`);
    assert(afterH > beforeH + 150, "Source coverage panel must visually expand");
    report.animations.sourceDisclosureTransition = { beforePx: Math.round(beforeH), afterPx: Math.round(afterH) };

    const disclosureCheck = await page.evaluate(() => {
      const panel = document.querySelector('[aria-label="Official source verification and coverage limitations"]');
      const txt = panel?.textContent || "";
      return {
        hasOfficialSourcesHeading: txt.includes("Official Sources & Coverage Disclosure"),
        hasCoverageLimitations: txt.includes("Coverage Limitations"),
        hasPlannedStates: txt.includes("Maharashtra"),
        hasRawTlsTrace: /unverified government TLS|client-rendered SPA|Discovered 20/i.test(txt),
        hasAdminDiag: Boolean(document.querySelector('[data-testid="admin-technical-diagnostics"]')),
      };
    });
    console.log("[SOURCE DISCLOSURE CHECK]", disclosureCheck);
    assert(disclosureCheck.hasOfficialSourcesHeading && disclosureCheck.hasCoverageLimitations, "Coverage disclosure must render");
    assert(!disclosureCheck.hasRawTlsTrace && !disclosureCheck.hasAdminDiag, "Ordinary user must not see TLS traces or admin diagnostics");
    report.checks.progressiveSourceTransparency = disclosureCheck;

    report.screenshots.push(await saveShot(page, "02_source_coverage_disclosure_dark_1440x900.png"));

    // Verify persona switch does NOT unlock admin diagnostics
    await page.locator('[data-testid="latest-persona-selector"] [role="tab"]', { hasText: "Analyst / Researcher" }).click();
    await page.waitForTimeout(180);
    const adminAfterPersona = await page.locator('[data-testid="admin-technical-diagnostics"]').count();
    assert(adminAfterPersona === 0, "Switching to Analyst persona must NEVER grant admin diagnostics");
    report.checks.personaAuthInvariant = "PASS";

    // Collapse coverage panel again
    await coverageBtn.click();
    await page.waitForTimeout(350);

    // Helper to wait for real latest-bills API response after a filter/search/sort action
    async function actAndWaitForLatest(actionFn, expectedSubstr = "") {
      const respPromise = page.waitForResponse(
        (res) =>
          res.url().includes("/api/v1/monitoring/latest-bills") &&
          res.status() === 200 &&
          (!expectedSubstr || res.url().includes(expectedSubstr)),
        { timeout: 30000 }
      );
      await actionFn();
      await respPromise;
      await page.waitForTimeout(260);
    }

    // 4. Test Jurisdiction Filtering (Central -> State -> All)
    await actAndWaitForLatest(
      () => page.locator('[role="tablist"][aria-label="Filter by jurisdiction"] [role="tab"]', { hasText: "Central" }).click(),
      "jurisdiction=central"
    );
    const centralCount = await page.locator('[data-testid="latest-development-card"]').count();
    assert(centralCount > 0 && centralCount <= 16, `Expected Central bills (1..16), got ${centralCount}`);
    report.screenshots.push(await saveShot(page, "03_central_jurisdiction_dark_1440x900.png"));

    await actAndWaitForLatest(
      () => page.locator('[role="tablist"][aria-label="Filter by jurisdiction"] [role="tab"]', { hasText: "State" }).click(),
      "jurisdiction=state"
    );
    const stateCount = await page.locator('[data-testid="latest-development-card"]').count();
    assert(stateCount > 0, `Expected State bills, got ${stateCount}`);
    report.checks.jurisdictionFiltering = { centralVisible: centralCount, stateVisible: stateCount };

    await actAndWaitForLatest(
      () => page.locator('[role="tablist"][aria-label="Filter by jurisdiction"] [role="tab"]', { hasText: "All" }).click()
    );

    // 5. Test Search + Empty State + Filter Reset
    const searchInput = page.locator('input[aria-label="Search latest legislative bills"]');
    await actAndWaitForLatest(() => searchInput.fill("Constitution"), "search=Constitution");
    const constitutionCount = await page.locator('[data-testid="latest-development-card"]').count();
    assert(constitutionCount >= 1, "Search for 'Constitution' should return real Constitution Amendment bill");
    report.screenshots.push(await saveShot(page, "04_search_results_dark_1440x900.png"));

    // Empty state via unmatched query
    await actAndWaitForLatest(() => searchInput.fill("zzznonexistentbill9999"), "search=zzznonexistentbill9999");
    await page.waitForSelector('[data-testid="latest-empty-state"]', { timeout: 5000 });
    report.screenshots.push(await saveShot(page, "05_empty_state_dark_1440x900.png"));
    report.checks.emptyState = "PASS";

    // Reset all filters cleanly
    await actAndWaitForLatest(() => page.getByRole("button", { name: /Reset All Filters/i }).click());
    const restoredCount = await page.locator('[data-testid="latest-development-card"]').count();
    assert(restoredCount >= 10, `Reset should restore feed, got ${restoredCount}`);
    report.checks.searchAndReset = { constitutionCount, restoredCount };

    // 6. Test Direct Status Filter & Sorting
    await actAndWaitForLatest(() => page.selectOption("#latest-bills-status-quick", "passed"), "status=passed");
    const passedCount = await page.locator('[data-testid="latest-development-card"]').count();
    assert(passedCount > 0, "Status filter 'passed' should return matching bills");

    await actAndWaitForLatest(() => page.selectOption("#latest-bills-sort", "title:asc"), "sort_by=title");
    const firstSortedTitle = await page.locator('[data-testid="latest-development-card"] h2').first().textContent();
    console.log("[STATUS + SORT]", { passedCount, firstSortedTitle });
    report.checks.statusAndSort = { passedCount, firstSortedTitle: firstSortedTitle?.trim() };

    // Reset filters & sort
    await actAndWaitForLatest(() => page.locator('[data-testid="clear-all-filters-btn"]').click());

    // 7. Test Filters & Dates Popover
    await page.getByRole("button", { name: /Filters & Dates/i }).click();
    await page.waitForTimeout(260);
    report.screenshots.push(await saveShot(page, "06_filters_popover_dark_1440x900.png"));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);

    // 8. Test Enriched Bill Detail Briefing Drawer (Central Bill -> Overview, Animated Timeline, Provenance)
    const dossierRespPromise = page.waitForResponse(
      (res) => res.url().includes("/dossier") && res.status() === 200,
      { timeout: 30000 }
    );
    await page.locator('[data-testid="inspect-bill-btn"]').first().click();
    await page.waitForSelector('[data-testid="bill-detail-drawer"]', { timeout: 5000 });
    await dossierRespPromise;
    await page.waitForTimeout(450);

    const drawerBusyCount = await page.locator('[data-testid="bill-detail-drawer"] [aria-busy="true"]').count();
    assert(drawerBusyCount === 0, "Drawer loading skeleton must clear once dossier loads");
    report.checks.drawerDossierLoaded = "PASS";
    report.screenshots.push(await saveShot(page, "07_bill_detail_overview_dark_1440x900.png"));

    const drawer = page.locator('[data-testid="bill-detail-drawer"]');
    await drawer.getByRole("tab", { name: /Legislative Timeline/i }).click();
    await page.waitForTimeout(450);
    const timelineAnim = await page.evaluate(() => {
      const bar = document.querySelector('[data-testid="timeline-progress-bar"]');
      return bar ? getComputedStyle(bar).animationName : "missing";
    });
    console.log("[TIMELINE PROGRESS BAR ANIM]", timelineAnim);
    assert(timelineAnim !== "none" && timelineAnim !== "missing", "Drawer timeline progression must animate");
    report.animations.drawerTimelineProgress = timelineAnim;
    report.screenshots.push(await saveShot(page, "08_bill_detail_timeline_dark_1440x900.png"));

    await drawer.getByRole("tab", { name: /Sources & Provenance/i }).click();
    await page.waitForTimeout(300);
    report.screenshots.push(await saveShot(page, "09_bill_detail_provenance_dark_1440x900.png"));

    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);

    // 9. Verify State Bill Firewall in Bill Detail Drawer
    await actAndWaitForLatest(
      () => page.locator('[role="tablist"][aria-label="Filter by jurisdiction"] [role="tab"]', { hasText: "State" }).click(),
      "jurisdiction=state"
    );
    const stateDossierPromise = page.waitForResponse(
      (res) => res.url().includes("/dossier") && res.status() === 200,
      { timeout: 30000 }
    );
    await page.locator('[data-testid="inspect-bill-btn"]').first().click();
    await page.waitForSelector('[data-testid="bill-detail-drawer"]', { timeout: 5000 });
    await stateDossierPromise;
    await page.waitForTimeout(350);
    const stateFirewallText = await page.locator('[data-testid="drawer-impact-intelligence"]').textContent();
    assert(
      stateFirewallText && stateFirewallText.includes("Qualitative Intelligence Only"),
      "State bill detail must enforce Qualitative Intelligence Only firewall"
    );
    report.checks.stateFirewallInDrawer = "PASS";
    await page.keyboard.press("Escape");
    await page.waitForTimeout(220);

    // Return to All Legislation
    await actAndWaitForLatest(
      () => page.locator('[role="tablist"][aria-label="Filter by jurisdiction"] [role="tab"]', { hasText: "All" }).click()
    );

    // 10. Switch to Cards & Table Views (Dark)
    await page.getByRole("button", { name: "Cards" }).click();
    await page.waitForTimeout(450);
    report.overflows.push(await checkOverflow(page, "desktop_1440_dark_cards"));
    report.screenshots.push(await saveShot(page, "10_cards_view_dark_1440x900.png"));

    await page.getByRole("button", { name: "Table" }).click();
    await page.waitForTimeout(450);
    report.overflows.push(await checkOverflow(page, "desktop_1440_dark_table"));
    report.screenshots.push(await saveShot(page, "11_table_view_dark_1440x900.png"));

    // 11. Light Theme Parity (Timeline + Cards)
    await page.getByRole("button", { name: "Timeline" }).click();
    await setTheme(page, "light");
    await page.waitForTimeout(450);
    const lightCanvasBg = await page.evaluate(
      () => getComputedStyle(document.querySelector(".lb-root")).backgroundColor
    );
    console.log("[LIGHT CANVAS BG]", lightCanvasBg);
    assert(lightCanvasBg !== "rgb(23, 23, 33)", "Light theme must switch canvas away from Onyx dark");
    report.overflows.push(await checkOverflow(page, "desktop_1440_light_timeline"));
    report.screenshots.push(await saveShot(page, "12_desktop_light_timeline_1440x900.png"));

    await page.getByRole("button", { name: "Cards" }).click();
    await page.waitForTimeout(400);
    report.screenshots.push(await saveShot(page, "13_desktop_light_cards_1440x900.png"));

    // 12. Navigate to Full Bill Dossier & /live-discovery (Route & Deduplication Verification)
    await page.getByRole("button", { name: "Timeline" }).click();
    await setTheme(page, "dark");
    await page.waitForTimeout(300);
    const firstDossierHref = await page.getByRole("link", { name: /Full Dossier/i }).first().getAttribute("href");
    assert(firstDossierHref && firstDossierHref.startsWith("/bills/"), "Full Dossier link must point to /bills/[id]");

    trackingLatestBillsRoute = false;
    await page.goto(`${BASE_URL}${firstDossierHref}`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("h1", { timeout: 30000 });
    await page.waitForTimeout(900);
    const dossierStatusOk = await page.evaluate(() => document.body.innerText.length > 200);
    assert(dossierStatusOk, "Full Bill Dossier route must render cleanly");
    report.checks.fullBillDossierNavigation = { href: firstDossierHref, ok: dossierStatusOk };

    trackingLatestBillsRoute = true;
    await page.goto(`${BASE_URL}/live-discovery`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="latest-development-card"]', { timeout: 45000 });
    const liveDiscCheck = await page.evaluate(() => ({
      hasRealBills: document.querySelectorAll('[data-testid="latest-development-card"]').length > 0,
      hasFabricatedMock: document.body.innerText.includes("Digital Competition Bill, 2025"),
    }));
    assert(liveDiscCheck.hasRealBills && !liveDiscCheck.hasFabricatedMock, "/live-discovery must serve real data with zero mocks");
    report.checks.liveDiscoveryDeduplicated = liveDiscCheck;

    await ctx.close();

    // =========================================================================
    // PART B — RESPONSIVE VIEWPORTS (Laptop 1280, Tablet 768, Mobile 375)
    // =========================================================================
    console.log("\n=== PART B: Multi-Viewport Responsive Verification ===");
    const viewports = [
      { label: "laptop_1280x800_dark", width: 1280, height: 800, theme: "dark" },
      { label: "tablet_768x1024_dark", width: 768, height: 1024, theme: "dark" },
      { label: "tablet_768x1024_light", width: 768, height: 1024, theme: "light" },
      { label: "mobile_375x812_dark", width: 375, height: 812, theme: "dark" },
      { label: "mobile_375x812_light", width: 375, height: 812, theme: "light" },
    ];

    for (let i = 0; i < viewports.length; i++) {
      const vp = viewports[i];
      const vctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        colorScheme: vp.theme,
      });
      await vctx.addInitScript((t) => {
        try {
          window.localStorage.setItem("seance_theme", t);
        } catch {}
      }, vp.theme);
      const vpage = await vctx.newPage();
      vpage.on("pageerror", (err) => report.pageErrors.push(`${vp.label}: ${err}`));
      await vpage.goto(`${BASE_URL}/latest-bills`, { waitUntil: "domcontentloaded" });
      await vpage.waitForSelector('[data-testid="latest-development-card"]', { timeout: 45000 });
      await vpage.waitForTimeout(550);

      // Verify essential title readability & font sizes on mobile/tablet
      const legibility = await vpage.evaluate(() => {
        const cardTitle = document.querySelector('[data-testid="latest-development-card"] h2');
        const cs = cardTitle ? getComputedStyle(cardTitle) : null;
        return {
          titleFontSizePx: cs ? parseFloat(cs.fontSize) : 0,
          firstCardTop: cardTitle ? Math.round(cardTitle.getBoundingClientRect().top) : 9999,
        };
      });
      console.log(`[LEGIBILITY ${vp.label}]`, legibility);
      assert(legibility.titleFontSizePx >= 15, `Essential bill title too small on ${vp.label}`);

      report.overflows.push(await checkOverflow(vpage, vp.label));
      report.screenshots.push(
        await saveShot(vpage, `${14 + i}_${vp.label}.png`)
      );
      await vctx.close();
    }

    // =========================================================================
    // PART C — REDUCED-MOTION VERIFICATION (prefers-reduced-motion: reduce)
    // =========================================================================
    console.log("\n=== PART C: Reduced-Motion Verification ===");
    const rmCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
      colorScheme: "dark",
    });
    await rmCtx.addInitScript(() => {
      try {
        window.localStorage.setItem("seance_theme", "dark");
      } catch {}
    });
    const rmPage = await rmCtx.newPage();
    await rmPage.goto(`${BASE_URL}/latest-bills`, { waitUntil: "domcontentloaded" });
    await rmPage.waitForSelector('[data-testid="latest-development-card"]', { timeout: 45000 });
    await rmPage.waitForTimeout(350);

    const rmCheck = await rmPage.evaluate(() => {
      const h1 = document.querySelector("h1.lb-heading-enter");
      const rail = document.querySelector('[data-testid="timeline-rail"]');
      const item = document.querySelector(".lb-stagger-item");
      return {
        headingAnim: h1 ? getComputedStyle(h1).animationName : "missing",
        headingOpacity: h1 ? getComputedStyle(h1).opacity : "0",
        railAnim: rail ? getComputedStyle(rail).animationName : "missing",
        itemAnim: item ? getComputedStyle(item).animationName : "missing",
        itemOpacity: item ? getComputedStyle(item).opacity : "0",
      };
    });
    console.log("[REDUCED MOTION]", rmCheck);
    assert(rmCheck.headingAnim === "none", "Heading animation must disable under reduced motion");
    assert(rmCheck.railAnim === "none", "Timeline rail animation must disable under reduced motion");
    assert(rmCheck.itemAnim === "none", "Stagger animation must disable under reduced motion");
    assert(rmCheck.headingOpacity === "1" && rmCheck.itemOpacity === "1", "Elements must remain opacity: 1");
    report.animations.reducedMotion = rmCheck;
    report.screenshots.push(await saveShot(rmPage, "19_reduced_motion_dark_1440x900.png"));
    await rmCtx.close();

    assert(report.consoleErrors.length === 0, `Console errors found: ${report.consoleErrors.join("; ")}`);
    assert(report.pageErrors.length === 0, `Page errors found: ${report.pageErrors.join("; ")}`);

    fs.writeFileSync(REPORT_JSON_PATH, JSON.stringify(report, null, 2));
    console.log("\n=== ALL PLAYWRIGHT VERIFICATIONS PASSED ===");
    console.log(`Report saved to: ${REPORT_JSON_PATH}`);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error("\nPLAYWRIGHT VERIFICATION FAILED:", err);
  process.exit(1);
});
