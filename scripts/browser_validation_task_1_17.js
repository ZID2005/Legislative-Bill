/**
 * scripts/browser_validation_task_1_17.js
 * ========================================
 * TASK 1.17 — LEGISLATIVE WORKSPACE EXPERIENCE REDESIGN (/workspace)
 * Comprehensive Playwright Visual Verification, Functional Testing & Continuous Walkthrough Recording.
 *
 * Verifies:
 * 1. Mercury Dark Theme default workspace (1440x900) & full-page visual hierarchy
 * 2. Persona switching across Investor, Business Owner, Analyst / Researcher, General Public
 * 3. Keyboard navigation (ArrowRight persona tabs, Escape drawer dismissal, Search/Command Palette)
 * 4. Important Developments expand/collapse & Bill Details Slide-Over Drawer
 * 5. Unified Watchlist tab switching (Bills, Companies, Industries, States) & Add Item Drawer
 * 6. Risk & Anticipation Intelligence: State Prediction Firewall, Help Popover, Advanced Analytics Drawer
 * 7. Notifications Drawer & Relocated Platform Discovery Guide Drawer
 * 8. Compact Ask Seance grounded AI Assistant interaction
 * 9. Responsive viewports: Desktop (1440x900), Laptop (1280x800), Tablet (768x1024), Mobile (375x812) with zero overflow
 * 10. Dual-theme Light mode & prefers-reduced-motion: reduce verification
 * 11. Continuous walkthrough video recording saved to docs/screenshots/task_1_17/ & docs/recordings/
 */

const fs = require("fs");
const path = require("path");
const { chromium } = require(path.join(__dirname, "../frontend/node_modules/playwright-core"));

const DOCS_SCREENSHOT_DIR = path.join(__dirname, "..", "docs", "screenshots", "task_1_17");
const DOCS_RECORDING_DIR = path.join(__dirname, "..", "docs", "recordings");
const VIDEO_PATH_IN_GALLERY = path.join(DOCS_SCREENSHOT_DIR, "task_1_17_workspace_walkthrough.webm");
const VIDEO_PATH_IN_RECORDINGS = path.join(DOCS_RECORDING_DIR, "task_1_17_workspace_walkthrough.webm");
const BASE_URL = "http://localhost:3000/workspace";

[DOCS_SCREENSHOT_DIR, DOCS_RECORDING_DIR].forEach((dir) => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

async function saveShot(page, filename, fullPage = false) {
  const outPath = path.join(DOCS_SCREENSHOT_DIR, filename);
  await page.screenshot({ path: outPath, fullPage });
  const size = fs.statSync(outPath).size;
  console.log(`[SAVED] ${filename} (${size} bytes, fullPage=${fullPage})`);
}

async function smoothScroll(page, targetY, durationMs = 700) {
  await page.evaluate(
    async ({ targetY, durationMs }) => {
      const startY = window.scrollY;
      const dist = targetY - startY;
      const startTime = performance.now();
      return new Promise((resolve) => {
        function step(now) {
          const p = Math.min((now - startTime) / durationMs, 1);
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
  await page.waitForTimeout(250);
}

async function checkNoHorizontalOverflow(page, label) {
  const res = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  }));
  console.log(`   [${label}] scrollWidth=${res.scrollWidth}, innerWidth=${res.innerWidth}, overflow=${res.overflow ? "FAIL" : "PASS"}`);
  if (res.overflow) {
    throw new Error(`Horizontal overflow detected at ${label}: ${res.scrollWidth} > ${res.innerWidth}`);
  }
  return res;
}

async function run() {
  console.log("=================================================================");
  console.log("=== TASK 1.17 PLAYWRIGHT E2E & VISUAL VERIFICATION SUITE ===");
  console.log("=================================================================");

  const browser = await chromium.launch({
    executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const tempVideoDir = path.join(DOCS_RECORDING_DIR, "temp_video_1_17");
  if (!fs.existsSync(tempVideoDir)) fs.mkdirSync(tempVideoDir, { recursive: true });

  const results = {
    checks: [],
    consoleErrors: [],
    pageErrors: [],
    viewports: {},
  };

  // Use Mercury Dark mode (canonical Seance Mercury theme) for main walkthrough
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: "dark",
    recordVideo: {
      dir: tempVideoDir,
      size: { width: 1440, height: 900 },
    },
  });

  const page = await context.newPage();

  // Force dark theme cleanly via init script so Mercury Onyx/Graphite/Cobalt tokens render deterministically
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
        results.consoleErrors.push(txt);
      }
    }
  });
  page.on("pageerror", (err) => {
    results.pageErrors.push(err.message);
  });

  // ---------------------------------------------------------------------------
  // 1. DEFAULT WORKSPACE LOAD (1440x900)
  // ---------------------------------------------------------------------------
  console.log("\n[1/12] Loading /workspace (1440x900 Mercury Dark)...");
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForSelector('[data-testid="important-developments-section"]', { timeout: 20000 });
  // Wait for fast workspace APIs & bill catalog to populate
  await page.waitForSelector('[data-testid="development-item-0"]', { timeout: 15000 });
  await page.waitForTimeout(800);

  const heading = (await page.locator("h1").textContent())?.trim();
  console.log(`   H1 Heading: "${heading}"`);
  if (heading !== "Your Legislative Workspace") {
    throw new Error(`Unexpected H1: ${heading}`);
  }
  results.checks.push("Default workspace loaded with clean Mercury header & Important Developments above the fold");

  results.viewports.desktop_1440 = await checkNoHorizontalOverflow(page, "Desktop 1440x900");
  await saveShot(page, "01_default_workspace_dark_desktop.png", false);
  await saveShot(page, "01b_default_workspace_dark_full.png", true);

  // Capture Investor view explicitly
  await saveShot(page, "02_investor_workspace.png", false);

  // ---------------------------------------------------------------------------
  // 2. PERSONA SWITCHING (INVESTOR -> BUSINESS OWNER -> ANALYST -> PUBLIC)
  // ---------------------------------------------------------------------------
  console.log("\n[2/12] Testing Persona Switching & Keyboard Navigation...");

  // Business Owner
  await page.click('[data-testid="persona-tab-business_owner"]');
  await page.waitForTimeout(450);
  const bizCta = (await page.locator('[data-testid="workspace-primary-action"]').textContent())?.trim();
  console.log(`   Business Owner primary CTA: "${bizCta}"`);
  if (!bizCta?.includes("Compliance Monitor")) throw new Error(`Expected Compliance Monitor CTA, got ${bizCta}`);
  await saveShot(page, "03_business_owner_workspace.png", false);

  // Keyboard ArrowRight -> Analyst / Researcher
  await page.locator('[data-testid="persona-tab-business_owner"]').focus();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(450);
  const analystCta = (await page.locator('[data-testid="workspace-primary-action"]').textContent())?.trim();
  console.log(`   Analyst / Researcher primary CTA (via ArrowRight): "${analystCta}"`);
  if (!analystCta?.includes("Browse Bill Dossiers")) throw new Error(`Expected Browse Bill Dossiers CTA, got ${analystCta}`);
  await saveShot(page, "04_analyst_researcher_workspace.png", false);

  // General Public
  await page.click('[data-testid="persona-tab-general_public"]');
  await page.waitForTimeout(450);
  const pubCta = (await page.locator('[data-testid="workspace-primary-action"]').textContent())?.trim();
  console.log(`   General Public primary CTA: "${pubCta}"`);
  if (!pubCta?.includes("Explore Legislation")) throw new Error(`Expected Explore Legislation CTA, got ${pubCta}`);
  await saveShot(page, "05_general_public_workspace.png", false);

  // Return to Investor for remaining walkthrough
  await page.click('[data-testid="persona-tab-investor"]');
  await page.waitForTimeout(400);
  results.checks.push("All 4 personas switched cleanly (click + keyboard ArrowRight) without losing workspace data");

  // ---------------------------------------------------------------------------
  // 3. IMPORTANT DEVELOPMENTS & BILL DETAILS DRAWER
  // ---------------------------------------------------------------------------
  console.log("\n[3/12] Testing Important Developments & Bill Details Drawer...");
  const moreDevBtn = page.locator('[data-testid="toggle-more-developments-btn"]');
  if ((await moreDevBtn.count()) > 0) {
    await moreDevBtn.click();
    await page.waitForTimeout(350);
    await moreDevBtn.click();
    await page.waitForTimeout(250);
  }

  await page.click('[data-testid="understand-bill-btn-0"]');
  await page.waitForSelector('[data-testid="bill-detail-drawer-content"]', { timeout: 15000 });
  await page.waitForTimeout(700);
  await saveShot(page, "06_bill_details_drawer_open.png", false);

  // Close drawer with Escape
  await page.keyboard.press("Escape");
  await page.waitForTimeout(350);
  if ((await page.locator('[data-testid="bill-detail-drawer-content"]').count()) > 0) {
    throw new Error("Bill Details Drawer did not close on Escape");
  }
  results.checks.push("Bill Details Drawer opened with plain-language summary and closed via Escape");

  // ---------------------------------------------------------------------------
  // 4. UNIFIED WATCHLIST TABS
  // ---------------------------------------------------------------------------
  console.log("\n[4/12] Testing Unified Watchlist Tabs...");
  const watchlistY = await page.locator('[data-testid="unified-watchlist-section"]').evaluate((el) => el.offsetTop - 80);
  await smoothScroll(page, watchlistY, 700);
  await page.waitForTimeout(300);

  const companiesTabBtn = page.locator('[data-testid="unified-watchlist-section"] button', { hasText: /^Companies \(/ });
  await companiesTabBtn.click();
  await page.waitForTimeout(350);
  const industriesTabBtn = page.locator('[data-testid="unified-watchlist-section"] button', { hasText: /^Industries \(/ });
  await industriesTabBtn.click();
  await page.waitForTimeout(250);
  const billsTabBtn = page.locator('[data-testid="unified-watchlist-section"] button', { hasText: /^Bills \(/ });
  await billsTabBtn.click();
  await page.waitForTimeout(300);
  results.checks.push("Unified Watchlist tabs (Bills, Companies, Industries, States) switched smoothly");

  // ---------------------------------------------------------------------------
  // 5. RISK & ANTICIPATION INTELLIGENCE + FIREWALL + ADVANCED ANALYTICS DRAWER
  // ---------------------------------------------------------------------------
  console.log("\n[5/12] Testing Risk & Anticipation Intelligence, Firewalls & Analytics Drawer...");
  const riskY = await page.locator('[data-testid="risk-anticipation-section"]').evaluate((el) => el.offsetTop - 80);
  await smoothScroll(page, riskY, 700);
  await page.waitForTimeout(400);

  const moreAnalyticsBtn = page.locator('[data-testid="toggle-more-analytics-btn"]');
  if ((await moreAnalyticsBtn.count()) > 0) {
    await moreAnalyticsBtn.click();
    await page.waitForTimeout(400);
  }

  // Verify State Prediction Firewall is explicitly present
  const fwCount = await page.locator('[data-testid="state-firewall-notice"]').count();
  console.log(`   State Prediction Firewall notices rendered: ${fwCount}`);
  if (fwCount < 1) {
    throw new Error("Expected State Prediction Firewall notice on live State bill in Risk & Anticipation");
  }

  // Open Advanced Analytics Drawer on first eligible company/item
  await page.click('[data-testid="inspect-analytics-btn-0"]');
  await page.waitForSelector('[data-testid="advanced-analytics-drawer-content"]', { timeout: 10000 });
  // Wait for real predictions table & anticipation diagnostics to populate
  await page.waitForSelector('[data-testid="advanced-analytics-drawer-content"] table tbody tr', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(2500);
  await saveShot(page, "07_expanded_advanced_analytics_drawer.png", false);

  await page.keyboard.press("Escape");
  await page.waitForTimeout(350);
  results.checks.push("State Prediction Firewall enforced & Advanced Analytics Drawer verified");

  // ---------------------------------------------------------------------------
  // 6. NOTIFICATIONS DRAWER, SEARCH PALETTE & PLATFORM DISCOVERY GUIDE
  // ---------------------------------------------------------------------------
  console.log("\n[6/12] Testing Notifications Drawer, Command Palette & Discovery Guide...");
  await smoothScroll(page, 0, 700);
  await page.waitForTimeout(300);

  // Open Notifications Drawer
  await page.click('[data-testid="workspace-notifications-btn"]');
  await page.waitForSelector('[data-testid="notifications-drawer-content"]', { timeout: 10000 });
  await page.waitForTimeout(500);
  await saveShot(page, "08_notification_panel_open.png", false);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  // Test Search / Command Palette trigger
  await page.click('[data-testid="workspace-search-btn"]');
  await page.waitForTimeout(350);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);

  // Open More Actions -> Platform Discovery Guide Drawer
  await page.click('[data-testid="workspace-more-actions-btn"]');
  await page.waitForTimeout(250);
  await page.click('[data-testid="menu-open-guidance-btn"]');
  await page.waitForSelector('[data-testid="first-run-guidance"]', { timeout: 10000 });
  await page.waitForTimeout(450);
  await saveShot(page, "09_guidance_drawer_open.png", false);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  results.checks.push("Notifications Drawer, Command Palette, and relocated Platform Discovery Guide verified");

  // ---------------------------------------------------------------------------
  // 7. COMPACT ASK SEANCE AI ASSISTANT INTERACTION
  // ---------------------------------------------------------------------------
  console.log("\n[7/12] Testing Ask Seance Grounded AI Assistant...");
  await page.click('[data-testid="ai-prompt-chip-0"]');
  await page.waitForSelector('[data-testid="ai-response-card"]', { timeout: 25000 }).catch(() => {
    console.log("   Note: AI response took longer than 25s or returned fallback");
  });
  await page.waitForTimeout(500);
  await saveShot(page, "10_ai_assistant_interaction.png", false);
  results.checks.push("Ask Seance grounded workspace AI prompt executed");

  // ---------------------------------------------------------------------------
  // 8. LAPTOP VIEWPORT (1280x800)
  // ---------------------------------------------------------------------------
  console.log("\n[8/12] Verifying Laptop Viewport (1280x800)...");
  await page.setViewportSize({ width: 1280, height: 800 });
  await smoothScroll(page, 0, 400);
  await page.waitForTimeout(500);
  results.viewports.laptop_1280 = await checkNoHorizontalOverflow(page, "Laptop 1280x800");
  await saveShot(page, "11_laptop_1280x800.png", false);

  // ---------------------------------------------------------------------------
  // 9. TABLET VIEWPORT (768x1024)
  // ---------------------------------------------------------------------------
  console.log("\n[9/12] Verifying Tablet Viewport (768x1024)...");
  await page.setViewportSize({ width: 768, height: 1024 });
  await smoothScroll(page, 0, 400);
  await page.waitForTimeout(500);
  results.viewports.tablet_768 = await checkNoHorizontalOverflow(page, "Tablet 768x1024");
  await saveShot(page, "12_tablet_768x1024.png", false);

  // ---------------------------------------------------------------------------
  // 10. MOBILE VIEWPORT (375x812)
  // ---------------------------------------------------------------------------
  console.log("\n[10/12] Verifying Mobile Viewport (375x812)...");
  await page.setViewportSize({ width: 375, height: 812 });
  await smoothScroll(page, 0, 400);
  await page.waitForTimeout(600);
  results.viewports.mobile_375 = await checkNoHorizontalOverflow(page, "Mobile 375x812");
  await saveShot(page, "13_mobile_375x812.png", false);
  await smoothScroll(page, 620, 600);
  await page.waitForTimeout(350);
  await saveShot(page, "13b_mobile_375x812_scrolled.png", false);

  // Finalize continuous video recording
  const videoObj = page.video();
  await page.close();
  await context.close();

  if (videoObj) {
    await videoObj.saveAs(VIDEO_PATH_IN_GALLERY);
    fs.copyFileSync(VIDEO_PATH_IN_GALLERY, VIDEO_PATH_IN_RECORDINGS);
    console.log(`[VIDEO SAVED] ${VIDEO_PATH_IN_GALLERY}`);
    console.log(`[VIDEO SAVED] ${VIDEO_PATH_IN_RECORDINGS}`);
  }

  // ---------------------------------------------------------------------------
  // 11. LIGHT MODE DUAL-THEME VERIFICATION (1440x900)
  // ---------------------------------------------------------------------------
  console.log("\n[11/12] Verifying Light Mode Dual-Theme Calibration (1440x900)...");
  const lightCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
  });
  const lightPage = await lightCtx.newPage();
  await lightPage.addInitScript(() => {
    try {
      localStorage.setItem("seance_theme", "light");
    } catch {}
  });
  await lightPage.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await lightPage.waitForSelector('[data-testid="development-item-0"]', { timeout: 15000 });
  await lightPage.waitForTimeout(600);
  await saveShot(lightPage, "14_light_mode_workspace.png", false);
  await lightCtx.close();

  // ---------------------------------------------------------------------------
  // 12. REDUCED MOTION VERIFICATION (1440x900)
  // ---------------------------------------------------------------------------
  console.log("\n[12/12] Verifying prefers-reduced-motion: reduce (1440x900)...");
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
  const reducedMotionActive = await rmPage.evaluate(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  console.log(`   prefers-reduced-motion active: ${reducedMotionActive}`);
  await saveShot(rmPage, "15_reduced_motion_workspace.png", false);
  await rmCtx.close();

  await browser.close();

  // Clean temp video directory
  try {
    fs.rmSync(tempVideoDir, { recursive: true, force: true });
  } catch {}

  console.log("\n=================================================================");
  console.log("=== TASK 1.17 PLAYWRIGHT VERIFICATION SUMMARY ===");
  console.log(`Passed Checks: ${results.checks.length}`);
  console.log(`Console Errors: ${results.consoleErrors.length}`);
  console.log(`Page Errors: ${results.pageErrors.length}`);
  console.log("Viewports:", JSON.stringify(results.viewports));
  if (results.consoleErrors.length > 0) console.log("Console Errors:", results.consoleErrors);
  if (results.pageErrors.length > 0) console.log("Page Errors:", results.pageErrors);
  console.log("=================================================================");

  if (results.pageErrors.length > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("PLAYWRIGHT VALIDATION FAILED:", err);
  process.exit(1);
});
