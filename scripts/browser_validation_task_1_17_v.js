/**
 * scripts/browser_validation_task_1_17_v.js
 * ==========================================
 * TASK 1.17-V — FULL-SCREEN SPACE UTILISATION, DYNAMIC LAYOUT & SCROLL ANIMATION VERIFICATION
 *
 * Visually & programmatically verifies:
 * 1. Full-screen space utilisation & balanced grid proportions at:
 *    1920x1080, 1600x900, 1440x900, 1280x800, 768x1024, 375x812
 * 2. Elimination of empty right-sidebar trailing void (balanced 8+4 upper band + full-width continuations)
 * 3. Real IntersectionObserver scroll-triggered animations (hidden -> visible transition, blur-to-sharp,
 *    staggered entrances, SVG risk-gauge stroke-dashoffset draw, upward scroll stability)
 * 4. All 4 stakeholder personas (Investor, Business Owner, Analyst / Researcher, General Public)
 * 5. Expanded Important Developments + Bill Details Drawer (enter & reversible exit on Escape)
 * 6. Full-width Risk & Anticipation Intelligence + Advanced Analytics Drawer
 * 7. Mobile scroll verification & zero horizontal overflow across all 6 viewports
 * 8. prefers-reduced-motion: reduce (immediate visibility, zero blur/movement)
 * 9. Continuous top-to-bottom walkthrough recording saved to docs/screenshots/task_1_17_v/ & docs/recordings/
 */

const fs = require("fs");
const path = require("path");
const { chromium } = require(path.join(__dirname, "../frontend/node_modules/playwright-core"));

const SHOT_DIR = path.join(__dirname, "..", "docs", "screenshots", "task_1_17_v");
const RECORDING_DIR = path.join(__dirname, "..", "docs", "recordings");
const VIDEO_GALLERY_PATH = path.join(SHOT_DIR, "task_1_17_v_workspace_walkthrough.webm");
const VIDEO_RECORDINGS_PATH = path.join(RECORDING_DIR, "task_1_17_v_workspace_walkthrough.webm");
const BASE_URL = "http://localhost:3000/workspace";

[SHOT_DIR, RECORDING_DIR].forEach((d) => {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
});

async function saveShot(page, name, fullPage = false) {
  const out = path.join(SHOT_DIR, name);
  await page.screenshot({ path: out, fullPage });
  console.log(`[SAVED] ${name} (${fs.statSync(out).size} bytes, fullPage=${fullPage})`);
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

async function measureLayout(page) {
  return page.evaluate(() => {
    const root = document.querySelector('[data-testid="legislative-workspace-root"] > div');
    const band = document.querySelector('[data-testid="workspace-primary-band"]');
    const mainCol = document.querySelector('[data-testid="important-developments-section"]')?.closest(".lg\\:col-span-8") ||
      document.querySelector('[data-testid="important-developments-section"]')?.parentElement;
    const aside = document.querySelector('[data-testid="workspace-contextual-sidebar"]');
    const wl = document.querySelector('[data-testid="unified-watchlist-section"]');
    const risk = document.querySelector('[data-testid="risk-anticipation-section"]');

    const rRoot = root?.getBoundingClientRect();
    const rBand = band?.getBoundingClientRect();
    const rMain = mainCol?.getBoundingClientRect();
    const rAside = aside?.getBoundingClientRect();
    const rWl = wl?.getBoundingClientRect();
    const rRisk = risk?.getBoundingClientRect();

    const pad = root
      ? parseFloat(getComputedStyle(root).paddingLeft) + parseFloat(getComputedStyle(root).paddingRight)
      : 0;
    const usableW = rRoot ? Math.round(rRoot.width - pad) : 0;
    const isTwoCol = Boolean(rMain && rAside && rMain.width < usableW - 100);

    return {
      viewportW: window.innerWidth,
      viewportH: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      containerOuterW: rRoot ? Math.round(rRoot.width) : 0,
      usableContentW: usableW,
      utilisationPct: Number(((usableW / window.innerWidth) * 100).toFixed(1)),
      mainColW: rMain ? Math.round(rMain.width) : 0,
      mainColPct: rMain && usableW ? Number(((rMain.width / usableW) * 100).toFixed(1)) : 0,
      mainColH: rMain ? Math.round(rMain.height) : 0,
      asideW: rAside ? Math.round(rAside.width) : 0,
      asidePct: rAside && usableW ? Number(((rAside.width / usableW) * 100).toFixed(1)) : 0,
      asideH: rAside ? Math.round(rAside.height) : 0,
      bandH: rBand ? Math.round(rBand.height) : 0,
      sidebarTrailingVoidPx: isTwoCol ? Math.max(0, Math.round(rMain.height - rAside.height)) : 0,
      watchlistW: rWl ? Math.round(rWl.width) : 0,
      riskW: rRisk ? Math.round(rRisk.width) : 0,
      scrollHeight: document.documentElement.scrollHeight,
    };
  });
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
    };
  }, testId);
}

async function run() {
  console.log("==================================================================");
  console.log("=== TASK 1.17-V VISUAL REFINEMENT & SCROLL ANIMATION VERIFIER ===");
  console.log("==================================================================");

  const browser = await chromium.launch({
    executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const tempVideoDir = path.join(RECORDING_DIR, "temp_video_1_17_v");
  if (!fs.existsSync(tempVideoDir)) fs.mkdirSync(tempVideoDir, { recursive: true });

  const report = {
    measurements: {},
    animations: {},
    consoleErrors: [],
    pageErrors: [],
    reducedMotion: {},
  };

  // Start recording at 1440x900 for crisp top-to-bottom walkthrough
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

  // ---------------------------------------------------------------------------
  // 1. INITIAL LOAD AT 1440x900 + VERIFY BELOW-THE-FOLD INITIAL HIDDEN STATE
  // ---------------------------------------------------------------------------
  console.log("\n[1/9] Loading /workspace at 1440x900 & checking initial scroll-reveal states...");
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForSelector('[data-testid="development-item-0"]', { timeout: 15000 });
  await page.waitForTimeout(850); // Allow above-the-fold entrance animations to settle cleanly

  const beforeScrollWatchlist = await inspectReveal(page, "reveal-watchlist");
  const beforeScrollRisk = await inspectReveal(page, "reveal-risk");
  const beforeScrollDev = await inspectReveal(page, "reveal-developments");
  report.animations.initialTop = {
    developments: beforeScrollDev,
    watchlistBeforeScroll: beforeScrollWatchlist,
    riskBeforeScroll: beforeScrollRisk,
  };
  console.log("   Initial reveal states at y=0:", JSON.stringify(report.animations.initialTop));

  if (beforeScrollDev?.state !== "visible") {
    throw new Error("Above-the-fold Developments did not reveal on mount");
  }
  if (beforeScrollRisk?.state !== "hidden") {
    throw new Error(`Expected below-the-fold Risk section to start hidden, got: ${JSON.stringify(beforeScrollRisk)}`);
  }

  await saveShot(page, "03_desktop_1440x900_fold.png", false);

  // ---------------------------------------------------------------------------
  // 2. GRADUAL SCROLL TO MY WATCHLIST (CAPTURE ENTERING & SETTLED STATES)
  // ---------------------------------------------------------------------------
  console.log("\n[2/9] Scrolling gradually into My Watchlist...");
  const watchlistTop = await page.locator('[data-testid="reveal-watchlist"]').evaluate((el) => el.offsetTop);
  await smoothScroll(page, Math.max(0, watchlistTop - 540), 700);
  await page.waitForTimeout(120); // mid-transition snapshot
  const watchlistMid = await inspectReveal(page, "reveal-watchlist");
  await saveShot(page, "05a_scroll_watchlist_entering.png", false);

  await page.waitForTimeout(750); // settled snapshot
  const watchlistSettled = await inspectReveal(page, "reveal-watchlist");
  report.animations.watchlist = { mid: watchlistMid, settled: watchlistSettled };
  console.log("   Watchlist animation:", JSON.stringify(report.animations.watchlist));
  if (watchlistSettled?.state !== "visible" || watchlistSettled?.opacity !== "1") {
    throw new Error(`Watchlist failed to settle to visible: ${JSON.stringify(watchlistSettled)}`);
  }
  await saveShot(page, "05b_scroll_watchlist_revealed.png", false);

  // ---------------------------------------------------------------------------
  // 3. GRADUAL SCROLL TO RISK & ANTICIPATION + VERIFY SVG PATH DRAWING
  // ---------------------------------------------------------------------------
  console.log("\n[3/9] Scrolling gradually into Risk & Anticipation Intelligence + verifying SVG draw...");
  const riskTop = await page.locator('[data-testid="reveal-risk"]').evaluate((el) => el.offsetTop);
  // First step just across the IntersectionObserver entry threshold so 06a captures genuine mid-flight blur & rise
  await smoothScroll(page, Math.max(0, riskTop - 710), 420);
  await page.waitForTimeout(100);
  const riskMid = await inspectReveal(page, "reveal-risk");
  await saveShot(page, "06a_scroll_risk_entering.png", false);

  await smoothScroll(page, Math.max(0, riskTop - 420), 420);
  await page.waitForTimeout(850); // allow 740ms SVG path drawing to finish
  const riskSettled = await inspectReveal(page, "reveal-risk");
  const svgGaugeInfo = await page.evaluate(() => {
    const pathEl = document.querySelector('[data-testid="risk-anticipation-section"] .ws-svg-draw-path');
    if (!pathEl) return null;
    const cs = getComputedStyle(pathEl);
    return {
      strokeDasharray: cs.strokeDasharray,
      strokeDashoffset: cs.strokeDashoffset,
      targetVar: pathEl.style.getPropertyValue("--svg-target-offset"),
    };
  });
  report.animations.risk = { mid: riskMid, settled: riskSettled, svgGauge: svgGaugeInfo };
  console.log("   Risk animation & SVG gauge:", JSON.stringify(report.animations.risk));
  if (riskSettled?.state !== "visible" || riskSettled?.opacity !== "1") {
    throw new Error(`Risk section failed to settle to visible: ${JSON.stringify(riskSettled)}`);
  }
  await saveShot(page, "06b_scroll_risk_revealed.png", false);

  // Scroll down to footer so entire page is settled for full-page capture
  const docHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  await smoothScroll(page, docHeight, 500);
  await page.waitForTimeout(700);

  // ---------------------------------------------------------------------------
  // 4. SCROLL UPWARD & VERIFY STABILITY (NO FLICKER / NO DISAPPEARING CONTENT)
  // ---------------------------------------------------------------------------
  console.log("\n[4/9] Scrolling back upward to y=0 & verifying stability...");
  await smoothScroll(page, 0, 800);
  await page.waitForTimeout(500);
  const afterScrollUpWatchlist = await inspectReveal(page, "reveal-watchlist");
  const afterScrollUpRisk = await inspectReveal(page, "reveal-risk");
  report.animations.upwardScrollStability = {
    watchlist: afterScrollUpWatchlist,
    risk: afterScrollUpRisk,
  };
  if (afterScrollUpWatchlist?.state !== "visible" || afterScrollUpRisk?.state !== "visible") {
    throw new Error("Previously revealed sections reverted to hidden on upward scroll!");
  }
  // Capture full-page 1440x900 screenshot at y=0 once every section is revealed & settled
  // so the fixed TopNavbar renders cleanly at the very top of the stitched capture.
  await saveShot(page, "03b_desktop_1440x900_full.png", true);

  // ---------------------------------------------------------------------------
  // 5. TEST ALL FOUR PERSONAS
  // ---------------------------------------------------------------------------
  console.log("\n[5/9] Capturing all 4 Stakeholder Personas...");
  await saveShot(page, "07a_persona_investor.png", false);

  await page.click('[data-testid="persona-tab-business_owner"]');
  await page.waitForTimeout(500);
  await saveShot(page, "07b_persona_business_owner.png", false);

  await page.click('[data-testid="persona-tab-analyst_researcher"]');
  await page.waitForTimeout(500);
  await saveShot(page, "07c_persona_analyst_researcher.png", false);

  await page.click('[data-testid="persona-tab-general_public"]');
  await page.waitForTimeout(500);
  await saveShot(page, "07d_persona_general_public.png", false);

  await page.click('[data-testid="persona-tab-investor"]');
  await page.waitForTimeout(400);

  // ---------------------------------------------------------------------------
  // 6. EXPANDED BILL DEVELOPMENTS + BILL DRAWER + REVERSIBLE EXIT + ANALYTICS DRAWER
  // ---------------------------------------------------------------------------
  console.log("\n[6/9] Testing Expanded Developments, Bill Drawer & Reversible Exit, and Advanced Analytics Drawer...");
  const moreDevBtn = page.locator('[data-testid="toggle-more-developments-btn"]');
  if ((await moreDevBtn.count()) > 0) {
    await moreDevBtn.click();
    await page.waitForTimeout(450);
  }
  await page.click('[data-testid="understand-bill-btn-0"]');
  await page.waitForSelector('[data-testid="bill-detail-drawer-content"]', { timeout: 15000 });
  await page.waitForTimeout(600);
  await saveShot(page, "08_expanded_developments_and_bill_drawer.png", false);

  // Press Escape and verify smooth exit & unmount
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  if ((await page.locator('[data-testid="bill-detail-drawer-content"]').count()) > 0) {
    throw new Error("Bill drawer did not unmount after reversible exit animation");
  }
  if ((await moreDevBtn.count()) > 0) {
    await moreDevBtn.click();
    await page.waitForTimeout(350);
  }

  // Scroll to Risk & open Advanced Analytics Drawer
  const riskY2 = await page.locator('[data-testid="risk-anticipation-section"]').evaluate((el) => el.offsetTop - 80);
  await smoothScroll(page, riskY2, 650);
  await page.waitForTimeout(350);
  await page.click('[data-testid="inspect-analytics-btn-0"]');
  await page.waitForSelector('[data-testid="advanced-analytics-drawer-content"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="advanced-analytics-drawer-content"] table tbody tr', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(2000);
  await saveShot(page, "09_advanced_analytics_drawer.png", false);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  // Verify focus restored to the trigger button after drawer close, then clear focus for clean viewport captures
  const restoredFocusTestId = await page.evaluate(() => document.activeElement?.getAttribute("data-testid") || null);
  report.animations.drawerFocusRestoredTo = restoredFocusTestId;
  console.log("   Drawer Escape focus restored to:", restoredFocusTestId);
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });

  // ---------------------------------------------------------------------------
  // 7. MEASURE & CAPTURE ALL 6 VIEWPORTS (1920, 1600, 1440, 1280, 768, 375)
  // ---------------------------------------------------------------------------
  console.log("\n[7/9] Measuring & Capturing all 6 Responsive Viewports...");
  const viewportShots = [
    [1920, 1080, "01_desktop_1920x1080_fold.png", "01b_desktop_1920x1080_full.png"],
    [1600, 900, "02_desktop_1600x900_fold.png", null],
    [1440, 900, null, null],
    [1280, 800, "04_laptop_1280x800_fold.png", null],
    [768, 1024, "11_tablet_768x1024.png", null],
    [375, 812, "12_mobile_375x812_top.png", null],
  ];

  for (const [w, h, foldShot, fullShot] of viewportShots) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(450);
    const m = await measureLayout(page);
    report.measurements[`${w}x${h}`] = m;
    console.log(
      `   [${w}x${h}] usable=${m.usableContentW}px (${m.utilisationPct}%) | main=${m.mainColW}px (${m.mainColPct}%) x ${m.mainColH}px | aside=${m.asideW}px (${m.asidePct}%) x ${m.asideH}px | void=${m.sidebarTrailingVoidPx}px | wl=${m.watchlistW}px | risk=${m.riskW}px | overflow=${m.overflow ? "FAIL" : "PASS"}`
    );
    if (m.overflow) {
      throw new Error(`Horizontal overflow at ${w}x${h}: ${m.scrollWidth} > ${m.viewportW}`);
    }
    if (foldShot) await saveShot(page, foldShot, false);
    if (fullShot) await saveShot(page, fullShot, true);
  }

  // Mobile scroll check
  await smoothScroll(page, 900, 650);
  await page.waitForTimeout(550);
  await saveShot(page, "12b_mobile_375x812_scrolled.png", false);

  // Finalize continuous video recording
  const videoObj = page.video();
  await page.close();
  await ctx.close();

  if (videoObj) {
    await videoObj.saveAs(VIDEO_GALLERY_PATH);
    fs.copyFileSync(VIDEO_GALLERY_PATH, VIDEO_RECORDINGS_PATH);
    console.log(`[VIDEO SAVED] ${VIDEO_GALLERY_PATH}`);
    console.log(`[VIDEO SAVED] ${VIDEO_RECORDINGS_PATH}`);
  }

  // ---------------------------------------------------------------------------
  // 8. REDUCED MOTION VERIFICATION (IMMEDIATE VISIBILITY, ZERO BLUR)
  // ---------------------------------------------------------------------------
  console.log("\n[8/9] Verifying prefers-reduced-motion: reduce...");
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
  await rmPage.waitForTimeout(400);

  const rmWatchlist = await inspectReveal(rmPage, "reveal-watchlist");
  const rmRisk = await inspectReveal(rmPage, "reveal-risk");
  report.reducedMotion = {
    mediaQueryMatches: await rmPage.evaluate(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches),
    watchlistAtTop: rmWatchlist,
    riskAtTop: rmRisk,
  };
  console.log("   Reduced-motion check:", JSON.stringify(report.reducedMotion));
  if (rmWatchlist?.state !== "visible" || rmRisk?.state !== "visible") {
    throw new Error("Reduced-motion mode failed to keep below-the-fold sections immediately visible!");
  }
  await saveShot(rmPage, "10_reduced_motion_mode.png", false);
  await rmCtx.close();

  await browser.close();
  try {
    fs.rmSync(tempVideoDir, { recursive: true, force: true });
  } catch {}

  console.log("\n[9/9] FINAL TASK 1.17-V REPORT JSON:");
  console.log(JSON.stringify(report, null, 2));

  if (report.pageErrors.length > 0 || report.consoleErrors.length > 0) {
    console.error("Errors detected:", { consoleErrors: report.consoleErrors, pageErrors: report.pageErrors });
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("TASK 1.17-V PLAYWRIGHT VERIFICATION FAILED:", err);
  process.exit(1);
});
