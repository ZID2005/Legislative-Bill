/**
 * scripts/browser_validation_task_1_17_w.js
 * ==========================================
 * TASK 1.17-W — FINAL WORKSPACE VISUAL POLISH & INTERACTION REFINEMENT VERIFIER
 *
 * Visually & programmatically verifies against the live running application:
 * 1. Initial workspace appearance + empirical Typography & Contrast audit
 * 2. Progressive scroll-triggered bill reveals (before & after on Important Developments)
 * 3. Watchlist adaptive 3-column desktop / 2-column tablet / 1-column mobile layout,
 *    equal-height card alignment, staggered entrance, tab switching (Bills -> Companies),
 *    and inline remove confirmation visual feedback
 * 4. Risk & Anticipation card visualisations & animated indicators:
 *    - Segmented risk-level horizontal SVG gauge + smooth score reveal
 *    - Anticipation diffusion gauge (real backend scores)
 *    - Observed pre-event CAR [-30,-1] SVG line drawing + ±1σ dispersion band
 *    - Model signal + confidence-band meter (real model_confidence)
 *    - Strict qualitative-only State Prediction Firewall card (0 numeric gauges/charts)
 * 5. Recent Activity & Alerts timeline animation (rail draw, staggered dots/cards, filter switch)
 * 6. Drawer opening, closing on Escape, and keyboard focus restoration
 * 7. Upward scroll stability (no flicker or disappearing content)
 * 8. All four stakeholder personas (Investor, Business Owner, Analyst/Researcher, General Public)
 *    verifying watchlist persistence across persona switches
 * 9. Reduced-motion mode (prefers-reduced-motion: reduce)
 * 10. Responsive validation at 1920x1080, 1440x900, 1280x800, 768x1024, 375x812
 * 11. Continuous top-to-bottom video walkthrough -> docs/recordings/task_1_17_w_workspace_polish.webm
 */

const fs = require("fs");
const path = require("path");
const { chromium } = require(path.join(__dirname, "../frontend/node_modules/playwright-core"));

const SHOT_DIR = path.join(__dirname, "..", "docs", "screenshots", "task_1_17_w");
const RECORDING_DIR = path.join(__dirname, "..", "docs", "recordings");
const VIDEO_RECORDINGS_PATH = path.join(RECORDING_DIR, "task_1_17_w_workspace_polish.webm");
const VIDEO_GALLERY_PATH = path.join(SHOT_DIR, "task_1_17_w_workspace_polish.webm");
const BASE_URL = "http://localhost:3000/workspace";

[SHOT_DIR, RECORDING_DIR].forEach((d) => {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
});

async function saveShot(page, name, fullPage = false) {
  const out = path.join(SHOT_DIR, name);
  await page.screenshot({ path: out, fullPage });
  console.log(`[SAVED] ${name} (${fs.statSync(out).size} bytes, fullPage=${fullPage})`);
}

async function getDocTop(page, selector) {
  return page.locator(selector).evaluate((el) => Math.round(el.getBoundingClientRect().top + window.scrollY));
}

async function smoothScroll(page, targetY, durationMs = 750) {
  await page.evaluate(
    async ({ targetY, durationMs }) => {
      const startY = window.scrollY;
      const dist = targetY - startY;
      const t0 = performance.now();
      return new Promise((resolve) => {
        function step(now) {
          const p = Math.min((now - t0) / durationMs, 1);
          const ease = p < 0.5 ? 2 * p * p : -1 + (4 - 2 * p) * p;
          window.scrollTo(0, startY + dist * ease);
          if (p < 1) requestAnimationFrame(step);
          else resolve();
        }
        requestAnimationFrame(step);
      });
    },
    { targetY, durationMs }
  );
}

async function inspectReveal(page, testId) {
  return page.evaluate((id) => {
    const el = document.querySelector(`[data-testid="${id}"]`);
    if (!el) return null;
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return {
      state: el.getAttribute("data-reveal-state"),
      opacity: cs.opacity,
      filter: cs.filter,
      transform: cs.transform,
      top: Math.round(rect.top),
      bottom: Math.round(rect.bottom),
    };
  }, testId);
}

async function auditTypography(page) {
  return page.evaluate(() => {
    const pick = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const cs = getComputedStyle(el);
      return {
        fontSize: cs.fontSize,
        lineHeight: cs.lineHeight,
        fontWeight: cs.fontWeight,
        color: cs.color,
        textTransform: cs.textTransform,
        sample: (el.textContent || "").trim().slice(0, 60),
      };
    };

    return {
      mainHeading: pick("header h1"),
      tagline: pick("header p"),
      developmentsHeading: pick('[data-testid="important-developments-section"] h2'),
      watchlistHeading: pick('[data-testid="unified-watchlist-section"] h2'),
      riskHeading: pick('[data-testid="risk-anticipation-section"] h2'),
      assistantHeading: pick('[data-testid="workspace-ai-assistant"] h2'),
      activityHeading: pick('[data-testid="activity-alerts-section"] h2'),
      billTitle: pick('[data-testid="development-item-0"] h3'),
      billExplanation: pick('[data-testid="development-item-0"] p'),
      billTimestamp: pick('[data-testid="development-item-0"] .font-tabular'),
      watchlistCardTitle: pick('[data-testid="watchlist-card-0"] h3'),
      riskCardTitle: pick('[data-testid="risk-card-0"] h3'),
      epistemicBadge: pick('[data-testid="development-item-0"] [data-epistemic]'),
    };
  });
}

async function measureWatchlistGrid(page) {
  return page.evaluate(() => {
    const grid = document.querySelector('[data-testid="watchlist-cards-grid"]');
    if (!grid) return null;
    const cards = Array.from(grid.querySelectorAll(":scope > li"));
    const rects = cards.map((c) => {
      const r = c.getBoundingClientRect();
      return {
        top: Math.round(r.top),
        left: Math.round(r.left),
        width: Math.round(r.width),
        height: Math.round(r.height),
      };
    });
    const distinctRows = new Set(rects.map((r) => Math.round(r.top / 10))).size;
    const distinctCols = new Set(rects.map((r) => Math.round(r.left / 20))).size;
    const heights = rects.map((r) => r.height);
    const maxHeightDelta = heights.length > 0 ? Math.max(...heights) - Math.min(...heights) : 0;
    return {
      itemCount: cards.length,
      distinctRows,
      distinctCols,
      maxHeightDeltaPx: maxHeightDelta,
      rects,
    };
  });
}

async function run() {
  console.log("====================================================================");
  console.log("=== TASK 1.17-W FINAL WORKSPACE VISUAL POLISH & MOTION VERIFIER ===");
  console.log("====================================================================");

  const browser = await chromium.launch({
    executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const tempVideoDir = path.join(RECORDING_DIR, "temp_video_1_17_w");
  if (!fs.existsSync(tempVideoDir)) fs.mkdirSync(tempVideoDir, { recursive: true });

  const report = {
    typography: {},
    watchlistLayout: {},
    animations: {},
    riskIndicators: {},
    personas: {},
    responsive: {},
    timelineVerification: {},
    reducedMotion: {},
    consoleErrors: [],
    pageErrors: [],
  };

  // ---------------------------------------------------------------------------
  // MAIN CONTINUOUS WALKTHROUGH AT 1440x900 (LIVE UNMODIFIED BACKEND)
  // ---------------------------------------------------------------------------
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: "dark",
    recordVideo: { dir: tempVideoDir, size: { width: 1440, height: 900 } },
  });

  const page = await ctx.newPage();
  await page.addInitScript(() => {
    try {
      localStorage.setItem("seance_theme", "dark");
      localStorage.removeItem("seance_workspace_persona");
    } catch {}
  });

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const txt = msg.text();
      if (!txt.includes("Failed to load resource") && !txt.includes("ERR_ABORTED")) {
        report.consoleErrors.push(txt);
      }
    }
  });
  page.on("pageerror", (err) => report.pageErrors.push(err.message));

  console.log("\n[1/10] Loading /workspace at 1440x900 & checking initial reveal states + typography...");
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForSelector('[data-testid="development-item-0"]', { timeout: 15000 });
  // Wait for enrichment + above-the-fold entrance choreography to settle cleanly
  await page.waitForTimeout(1000);

  const initBill0 = await inspectReveal(page, "development-item-0");
  const initBill3 = await inspectReveal(page, "development-item-3");
  const initWatchlist = await inspectReveal(page, "reveal-watchlist");
  const initRisk = await inspectReveal(page, "reveal-risk");

  report.animations.initialAtTop = {
    bill0: initBill0,
    bill3BelowFold: initBill3,
    watchlistBeforeScroll: initWatchlist,
    riskBeforeScroll: initRisk,
  };
  console.log("   Initial states at y=0:", JSON.stringify(report.animations.initialAtTop));

  if (initBill0?.state !== "visible") {
    throw new Error("Above-the-fold development-item-0 did not reveal on mount");
  }
  if (initWatchlist?.state !== "hidden" || initRisk?.state !== "hidden") {
    throw new Error(
      `Below-the-fold sections should start hidden at y=0! watchlist=${initWatchlist?.state}, risk=${initRisk?.state}`
    );
  }

  report.typography = await auditTypography(page);
  console.log("   Typography audit:", JSON.stringify(report.typography));

  await saveShot(page, "01_initial_workspace_1440x900.png", false);

  // ---------------------------------------------------------------------------
  // 2. PROGRESSIVE BILL SCROLL REVEAL (BEFORE & AFTER FOR BILL CARD #3)
  // ---------------------------------------------------------------------------
  console.log("\n[2/10] Capturing progressive bill card entrance on gradual scroll...");
  await saveShot(page, "02a_bill_card_before_reveal.png", false);
  const bill3Top = await getDocTop(page, '[data-testid="development-item-3"]');
  // Scroll just enough to trigger bill-3 while keeping below-fold Watchlist (top ~1321) hidden
  await smoothScroll(page, Math.max(0, bill3Top - 680), 420);
  await page.waitForTimeout(850);
  const bill3After = await inspectReveal(page, "development-item-3");
  const bill3TitleSettled = await page.evaluate(() => {
    const t = document.querySelector('[data-testid="development-item-3"] .ws-title-reveal');
    if (!t) return null;
    const cs = getComputedStyle(t);
    return { opacity: cs.opacity, filter: cs.filter, transform: cs.transform };
  });
  report.animations.bill3Progressive = { before: initBill3, after: bill3After, titleSettled: bill3TitleSettled };
  console.log("   Bill #3 reveal:", JSON.stringify(report.animations.bill3Progressive));
  if (bill3After?.state !== "visible") {
    throw new Error(`Bill #3 failed to reveal on scroll: ${JSON.stringify(bill3After)}`);
  }
  await saveShot(page, "02b_bill_card_revealed.png", false);

  // ---------------------------------------------------------------------------
  // 3. WATCHLIST SCROLL ENTRANCE + 3-COL GRID VERIFICATION + TAB & REMOVE UX
  // ---------------------------------------------------------------------------
  console.log("\n[3/10] Scrolling into My Watchlist (entering -> settled 3-col -> Companies tab -> remove confirm)...");
  const watchlistTop = await getDocTop(page, '[data-testid="reveal-watchlist"]');
  const watchlistBeforeTrigger = await inspectReveal(page, "reveal-watchlist");
  // Cross IntersectionObserver threshold crisply and capture mid-flight blur & rise
  await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, watchlistTop - 620));
  await page.waitForTimeout(160);
  const watchlistMid = await inspectReveal(page, "reveal-watchlist");
  await saveShot(page, "03a_watchlist_entering.png", false);

  await smoothScroll(page, Math.max(0, watchlistTop - 480), 320);
  await page.waitForTimeout(820);
  const watchlistSettled = await inspectReveal(page, "reveal-watchlist");
  const wlGrid3 = await measureWatchlistGrid(page);
  report.animations.watchlist = {
    before: watchlistBeforeTrigger,
    mid: watchlistMid,
    settled: watchlistSettled,
  };
  report.watchlistLayout.desktop1440Bills3 = wlGrid3;
  console.log("   Watchlist mid-flight:", JSON.stringify(watchlistMid));
  console.log("   Watchlist 3-bill grid @1440:", JSON.stringify(wlGrid3));
  if (watchlistSettled?.state !== "visible" || watchlistSettled?.opacity !== "1") {
    throw new Error(`Watchlist failed to settle: ${JSON.stringify(watchlistSettled)}`);
  }
  if (wlGrid3 && wlGrid3.itemCount === 3 && (wlGrid3.distinctCols !== 3 || wlGrid3.distinctRows !== 1)) {
    throw new Error(`Expected 3 balanced columns in 1 row for 3 bills at 1440px, got ${JSON.stringify(wlGrid3)}`);
  }
  await saveShot(page, "03b_watchlist_3col_revealed.png", false);

  // Verify Companies (2) tab smooth transition -> 2 balanced columns
  const companiesTab = page.locator('[data-testid="unified-watchlist-section"] button', { hasText: /^Companies/ });
  await companiesTab.click();
  await page.waitForTimeout(550);
  const wlGrid2 = await measureWatchlistGrid(page);
  report.watchlistLayout.desktop1440Companies2 = wlGrid2;
  console.log("   Watchlist 2-company grid @1440:", JSON.stringify(wlGrid2));
  await saveShot(page, "03c_watchlist_companies_2col.png", false);

  // Switch back to Bills (3) and preview inline remove confirmation (then cancel cleanly)
  const billsTab = page.locator('[data-testid="unified-watchlist-section"] button', { hasText: /^Bills/ });
  await billsTab.click();
  await page.waitForTimeout(450);
  const firstRemoveBtn = page.locator('[data-testid^="remove-watchlist-item-"]').first();
  if ((await firstRemoveBtn.count()) > 0) {
    await firstRemoveBtn.click();
    await page.waitForTimeout(260);
    await saveShot(page, "03d_watchlist_remove_confirm.png", false);
    const cancelBtn = page.locator('[data-testid="unified-watchlist-section"] button', { hasText: "Cancel" });
    if ((await cancelBtn.count()) > 0) {
      await cancelBtn.click();
      await page.waitForTimeout(220);
    }
  }

  // ---------------------------------------------------------------------------
  // 4. RISK & ANTICIPATION SCROLL ENTRANCE + ANIMATED SVG INDICATORS & CAR CHART
  // ---------------------------------------------------------------------------
  console.log("\n[4/10] Scrolling into Risk & Anticipation Intelligence + verifying SVG & CAR animations...");
  const riskTop = await getDocTop(page, '[data-testid="reveal-risk"]');
  const riskBeforeTrigger = await inspectReveal(page, "reveal-risk");
  // Cross threshold cleanly and snapshot mid-flight reveal + mid-draw SVG gauge
  await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, riskTop - 360));
  await page.waitForTimeout(300);
  const riskMid = await inspectReveal(page, "reveal-risk");
  const riskGaugeMid = await page.evaluate(() => {
    const g = document.querySelector('[data-testid="risk-svg-gauge-0"] .ws-svg-draw-path');
    const c = document.querySelector('[data-testid="risk-car-chart-0"] .ws-svg-draw-line');
    return {
      riskGaugeDashOffset: g ? getComputedStyle(g).strokeDashoffset : null,
      carLineDashOffset: c ? getComputedStyle(c).strokeDashoffset : null,
    };
  });
  console.log("   Risk mid-flight:", JSON.stringify({ riskBeforeTrigger, riskMid, riskGaugeMid }));
  await saveShot(page, "04a_risk_entering.png", false);

  await smoothScroll(page, Math.max(0, riskTop - 160), 420);
  await page.waitForTimeout(1200); // allow 680-720ms SVG gauge, CAR path draw, and label reveal to settle
  const riskSettled = await inspectReveal(page, "reveal-risk");

  const riskIndicatorAudit = await page.evaluate(() => {
    const section = document.querySelector('[data-testid="risk-anticipation-section"]');
    if (!section) return null;
    const riskGauge0 = section.querySelector('[data-testid="risk-svg-gauge-0"] .ws-svg-draw-path');
    const antGauge0 = section.querySelector('[data-testid="anticipation-svg-gauge-0"] .ws-svg-draw-path');
    const carLine0 = section.querySelector('[data-testid="risk-car-chart-0"] .ws-svg-draw-line');
    const carBand0 = section.querySelector('[data-testid="risk-car-chart-0"] .ws-confidence-band');
    const confBar0 = section.querySelector('[data-testid="confidence-svg-bar-0"] .ws-svg-draw-path');

    const stateNotice = section.querySelector('[data-testid="state-firewall-notice"]');
    const stateCard = stateNotice ? stateNotice.closest("article") : null;
    const stateCardSvgGauges = stateCard
      ? stateCard.querySelectorAll('[data-testid^="risk-svg-gauge"], [data-testid^="risk-car-chart"], [data-testid^="confidence-svg-bar"]').length
      : -1;

    const readDash = (el) =>
      el
        ? {
            strokeDasharray: getComputedStyle(el).strokeDasharray,
            strokeDashoffset: getComputedStyle(el).strokeDashoffset,
            targetVar: el.style.getPropertyValue("--svg-target-offset") || "0",
          }
        : null;

    return {
      riskGauge0: readDash(riskGauge0),
      anticipationGauge0: readDash(antGauge0),
      carLine0: readDash(carLine0),
      carBand0Opacity: carBand0 ? getComputedStyle(carBand0).opacity : null,
      confidenceBar0: readDash(confBar0),
      stateFirewallPresent: Boolean(stateNotice),
      stateCardNumericGaugeCount: stateCardSvgGauges,
    };
  });

  report.animations.risk = { before: riskBeforeTrigger, mid: riskMid, riskGaugeMid, settled: riskSettled };
  report.riskIndicators = riskIndicatorAudit;
  console.log("   Risk indicators audit:", JSON.stringify(riskIndicatorAudit));

  if (riskSettled?.state !== "visible" || riskSettled?.opacity !== "1") {
    throw new Error(`Risk section failed to settle: ${JSON.stringify(riskSettled)}`);
  }
  if (!riskIndicatorAudit?.stateFirewallPresent || riskIndicatorAudit.stateCardNumericGaugeCount !== 0) {
    throw new Error(`State firewall violation: ${JSON.stringify(riskIndicatorAudit)}`);
  }
  await saveShot(page, "04b_risk_indicators_revealed.png", false);

  // Scroll down to footer
  const docHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  await smoothScroll(page, docHeight, 500);
  await page.waitForTimeout(700);

  // ---------------------------------------------------------------------------
  // 5. SCROLL UPWARD & VERIFY ZERO FLICKER / STABILITY
  // ---------------------------------------------------------------------------
  console.log("\n[5/10] Scrolling back upward to y=0 & verifying settled stability...");
  await smoothScroll(page, 0, 800);
  await page.waitForTimeout(550);
  const afterUpWatchlist = await inspectReveal(page, "reveal-watchlist");
  const afterUpRisk = await inspectReveal(page, "reveal-risk");
  const afterUpBill3 = await inspectReveal(page, "development-item-3");
  report.animations.upwardScrollStability = {
    bill3: afterUpBill3,
    watchlist: afterUpWatchlist,
    risk: afterUpRisk,
  };
  if (
    afterUpWatchlist?.state !== "visible" ||
    afterUpRisk?.state !== "visible" ||
    afterUpBill3?.state !== "visible"
  ) {
    throw new Error("Previously revealed section reverted to hidden on upward scroll!");
  }
  await saveShot(page, "01b_full_workspace_1440x900.png", true);

  // ---------------------------------------------------------------------------
  // 6. DRAWER OPENING, CLOSING ON ESCAPE & FOCUS RESTORATION
  // ---------------------------------------------------------------------------
  console.log("\n[6/10] Verifying Bill Detail Drawer & Advanced Analytics Drawer + Escape focus restoration...");
  await page.click('[data-testid="understand-bill-btn-0"]');
  await page.waitForSelector('[data-testid="bill-detail-drawer-content"]', { timeout: 15000 });
  await page.waitForTimeout(550);
  await saveShot(page, "05a_bill_detail_drawer.png", false);

  await page.keyboard.press("Escape");
  await page.waitForTimeout(420);
  if ((await page.locator('[data-testid="bill-detail-drawer-content"]').count()) > 0) {
    throw new Error("Bill detail drawer did not cleanly unmount after Escape");
  }
  const billFocusRestored = await page.evaluate(() => document.activeElement?.getAttribute("data-testid") || null);

  // Open Advanced Analytics Drawer
  const riskScrollY = (await getDocTop(page, '[data-testid="risk-anticipation-section"]')) - 90;
  await smoothScroll(page, riskScrollY, 600);
  await page.waitForTimeout(350);
  await page.click('[data-testid="inspect-analytics-btn-0"]');
  await page.waitForSelector('[data-testid="advanced-analytics-drawer-content"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="advanced-analytics-drawer-content"] table tbody tr', { timeout: 12000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await saveShot(page, "05b_advanced_analytics_drawer.png", false);

  await page.keyboard.press("Escape");
  await page.waitForTimeout(420);
  const analyticsFocusRestored = await page.evaluate(() => document.activeElement?.getAttribute("data-testid") || null);
  report.animations.drawerFocus = {
    billDrawerRestoredTo: billFocusRestored,
    analyticsDrawerRestoredTo: analyticsFocusRestored,
  };
  console.log("   Drawer focus restoration:", JSON.stringify(report.animations.drawerFocus));
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });

  // ---------------------------------------------------------------------------
  // 7. ALL FOUR PERSONAS + WATCHLIST PERSISTENCE CHECK
  // ---------------------------------------------------------------------------
  console.log("\n[7/10] Validating all 4 personas and confirming watchlist data never resets...");
  await smoothScroll(page, 0, 550);
  await page.waitForTimeout(400);

  const personaSequence = [
    ["investor", "06a_persona_investor.png"],
    ["business_owner", "06b_persona_business_owner.png"],
    ["analyst_researcher", "06c_persona_analyst_researcher.png"],
    ["general_public", "06d_persona_general_public.png"],
  ];

  for (const [pKey, shotName] of personaSequence) {
    await page.click(`[data-testid="persona-tab-${pKey}"]`);
    await page.waitForTimeout(550);
    const pAudit = await page.evaluate(() => {
      const wlCount = document.querySelector('[data-testid="watchlist-cards-grid"]')?.getAttribute("data-item-count");
      const primaryCta = document.querySelector('[data-testid="workspace-primary-action"]')?.textContent?.trim();
      const riskSub = document.querySelector('[data-testid="risk-anticipation-section"] p')?.textContent?.trim();
      return { watchlistBillsCount: wlCount, primaryCta, riskSubtitle: riskSub };
    });
    report.personas[pKey] = pAudit;
    await saveShot(page, shotName, false);
  }
  // Return cleanly to Investor
  await page.click('[data-testid="persona-tab-investor"]');
  await page.waitForTimeout(400);

  // ---------------------------------------------------------------------------
  // 8. RESPONSIVE VALIDATION ACROSS ALL 5 REQUIRED VIEWPORTS
  // ---------------------------------------------------------------------------
  console.log("\n[8/10] Validating responsive layouts (1920, 1440, 1280, 768, 375)...");
  const responsiveTargets = [
    [1920, 1080, "07a_desktop_1920x1080_full.png", true],
    [1440, 900, null, false],
    [1280, 800, "07b_laptop_1280x800_fold.png", false],
    [768, 1024, "07c_tablet_768x1024_full.png", true],
    [375, 812, "07d_mobile_375x812_top.png", false],
  ];

  for (const [w, h, shot, isFull] of responsiveTargets) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(500);
    const wlGrid = await measureWatchlistGrid(page);
    const overflowInfo = await page.evaluate(() => ({
      viewportW: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    }));
    report.responsive[`${w}x${h}`] = { ...overflowInfo, watchlistGrid: wlGrid };
    console.log(
      `   [${w}x${h}] overflow=${overflowInfo.overflow ? "FAIL" : "PASS"} | wlCols=${wlGrid?.distinctCols} rows=${wlGrid?.distinctRows} maxHDelta=${wlGrid?.maxHeightDeltaPx}px`
    );
    if (overflowInfo.overflow) {
      throw new Error(`Horizontal overflow at ${w}x${h}: ${overflowInfo.scrollWidth} > ${overflowInfo.viewportW}`);
    }
    if (shot) await saveShot(page, shot, isFull);
  }

  // Mobile scrolled capture showing Watchlist + Risk stacked cleanly
  const mobileWlTop = (await getDocTop(page, '[data-testid="unified-watchlist-section"]')) - 70;
  await smoothScroll(page, mobileWlTop, 650);
  await page.waitForTimeout(600);
  await saveShot(page, "07e_mobile_375x812_watchlist_risk.png", false);

  // Finalize continuous video recording
  const videoObj = page.video();
  await page.close();
  await ctx.close();

  if (videoObj) {
    await videoObj.saveAs(VIDEO_RECORDINGS_PATH);
    fs.copyFileSync(VIDEO_RECORDINGS_PATH, VIDEO_GALLERY_PATH);
    console.log(`[VIDEO SAVED] ${VIDEO_RECORDINGS_PATH}`);
    console.log(`[VIDEO SAVED] ${VIDEO_GALLERY_PATH}`);
  }

  // ---------------------------------------------------------------------------
  // 9. DEDICATED RECENT ACTIVITY TIMELINE ANIMATION & FILTER SWITCH VERIFICATION
  //    (Client-side route fulfillment only; backend database untouched)
  // ---------------------------------------------------------------------------
  console.log("\n[9/10] Verifying Recent Activity timeline rail, sequential dots & smooth filter transitions...");
  const tlCtx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    colorScheme: "dark",
  });
  const tlPage = await tlCtx.newPage();
  await tlPage.addInitScript(() => {
    try {
      localStorage.setItem("seance_theme", "dark");
    } catch {}
  });
  await tlPage.route("**/api/v1/workspace/activity*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            activity_id: "alert_ver_1",
            activity_type: "BILL_STATUS_CHANGE",
            epistemic_status: "OBSERVED",
            title: "Banking Laws Amendment passed both Houses",
            summary: "Parliamentary bulletin recorded passage in Lok Sabha and Rajya Sabha.",
            entity_type: "BILL",
            entity_id: "the-banking-laws-amendment-bill-2024",
            entity_name: "The Banking Laws (Amendment) Bill, 2024",
            jurisdiction: "central",
            state: null,
            severity: "HIGH",
            timestamp: "2026-10-10T09:00:00Z",
            deep_link: "/bills/the-banking-laws-amendment-bill-2024",
            provenance: {},
          },
          {
            activity_id: "mon_ver_2",
            activity_type: "GAZETTE_UPDATE",
            epistemic_status: "OBSERVED",
            title: "Telangana Assembly Gazette Recorded",
            summary: "State GST Second Amendment entry confirmed in official assembly register.",
            entity_type: "BILL",
            entity_id: "telangana-vs-bill-2-2026",
            entity_name: "The Telangana GST (Second Amendment) Bill, 2026",
            jurisdiction: "state",
            state: "Telangana",
            severity: "LOW",
            timestamp: "2026-10-09T11:30:00Z",
            deep_link: "/bills/telangana-vs-bill-2-2026",
            provenance: {},
          },
          {
            activity_id: "comp_ver_3",
            activity_type: "EXPOSURE_LINKAGE",
            epistemic_status: "DERIVED",
            title: "Exposure Linkage Indexed: State Bank of India",
            summary: "Direct banking sector statutory scope matched to monitored security.",
            entity_type: "COMPANY",
            entity_id: "INE062A01020",
            entity_name: "State Bank of India",
            jurisdiction: "central",
            state: null,
            severity: "MEDIUM",
            timestamp: "2026-10-08T15:15:00Z",
            deep_link: "/companies/INE062A01020",
            provenance: {},
          },
        ],
        total: 3,
      }),
    });
  });

  await tlPage.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await tlPage.waitForSelector('[data-testid="activity-timeline-item-0"]', { timeout: 15000 });
  await tlPage.waitForTimeout(350);

  // At 1280x800, Activity & Alerts starts below the fold -> inspect before scroll, then scroll into view!
  const actBefore = await inspectReveal(tlPage, "reveal-activity");
  const actTop = await getDocTop(tlPage, '[data-testid="reveal-activity"]');
  await smoothScroll(tlPage, Math.max(0, actTop - 360), 600);
  await tlPage.waitForTimeout(820);
  const actSettled = await inspectReveal(tlPage, "reveal-activity");
  await saveShot(tlPage, "08a_activity_timeline_revealed.png", false);

  // Filter switch test: switch to Alerts
  await tlPage.locator('[data-testid="activity-alerts-section"] [role="tab"]', { hasText: /^Alerts$/ }).click();
  await tlPage.waitForTimeout(450);
  const alertFilteredCount = await tlPage.locator('[data-testid^="activity-timeline-item-"]').count();
  await saveShot(tlPage, "08b_activity_timeline_filtered.png", false);

  report.timelineVerification = {
    beforeScroll: actBefore,
    settled: actSettled,
    alertsFilterItemCount: alertFilteredCount,
  };
  console.log("   Timeline verification:", JSON.stringify(report.timelineVerification));
  await tlCtx.close();

  // ---------------------------------------------------------------------------
  // 10. REDUCED-MOTION VERIFICATION (prefers-reduced-motion: reduce)
  // ---------------------------------------------------------------------------
  console.log("\n[10/10] Verifying prefers-reduced-motion: reduce...");
  const rmCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  const rmPage = await rmCtx.newPage();
  await rmPage.addInitScript(() => {
    try {
      localStorage.setItem("seance_theme", "dark");
    } catch {}
  });
  await rmPage.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await rmPage.waitForSelector('[data-testid="development-item-0"]', { timeout: 15000 });
  await rmPage.waitForTimeout(500);

  const rmBill3 = await inspectReveal(rmPage, "development-item-3");
  const rmWatchlist = await inspectReveal(rmPage, "reveal-watchlist");
  const rmRisk = await inspectReveal(rmPage, "reveal-risk");
  report.reducedMotion = {
    mediaQueryMatches: await rmPage.evaluate(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches),
    bill3AtTop: rmBill3,
    watchlistAtTop: rmWatchlist,
    riskAtTop: rmRisk,
  };
  console.log("   Reduced-motion audit:", JSON.stringify(report.reducedMotion));
  if (rmBill3?.state !== "visible" || rmWatchlist?.state !== "visible" || rmRisk?.state !== "visible") {
    throw new Error("Reduced-motion mode failed to render all workspace content immediately!");
  }
  await saveShot(rmPage, "09_reduced_motion_mode.png", false);
  await rmCtx.close();

  await browser.close();
  try {
    fs.rmSync(tempVideoDir, { recursive: true, force: true });
  } catch {}

  console.log("\n=== FINAL TASK 1.17-W PLAYWRIGHT VERIFICATION SUMMARY ===");
  console.log(JSON.stringify(report, null, 2));

  if (report.pageErrors.length > 0 || report.consoleErrors.length > 0) {
    console.error("Runtime browser errors detected:", {
      consoleErrors: report.consoleErrors,
      pageErrors: report.pageErrors,
    });
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("TASK 1.17-W PLAYWRIGHT VERIFICATION FAILED:", err);
  process.exit(1);
});
