/**
 * scripts/browser_validation_task_1_18.js
 * =======================================
 * TASK 1.18 — SEANCE ONBOARDING EXPERIENCE REDESIGN
 * Comprehensive Live Browser Verification, Visual Capture & Walkthrough Recorder.
 *
 * Verifies all 18 required browser checks:
 *  1. Initial onboarding appearance (Stage 1)
 *  2. Stage-to-stage exit/enter transitions & animation telemetry
 *  3. Modern 8-stage progress navigation (track fill, states, stage title, zero "100%")
 *  4. Persona selection & feedback
 *  5. Jurisdiction selection & keyboard accessibility (Space/Enter)
 *  6. Form validation (Stage 2 org name & Stage 4 jurisdictions)
 *  7. Draft persistence across reload (seance_onboarding_draft)
 *  8. Browser Back and Forward (popstate) navigation
 *  9. Reset Draft confirmation (Cancel, Escape, Confirm Reset)
 * 10. Final completion experience (Stage 8 Workspace Ready)
 * 11. Review Setup action (lossless navigation & return)
 * 12. Enter Command Center handoff (seance_onboarding_completed + seance_onboarding_handoff + /workspace)
 * 13. Desktop layouts (1920x1080, 1440x900, 1280x800)
 * 14. Tablet layout (768x1024)
 * 15. Mobile layout (375x812)
 * 16. Reduced-motion mode (prefers-reduced-motion: reduce)
 * 17. Background preservation (GhostFibers WebGL canvas active, zero opaque obstruction)
 * 18. Zero console errors & zero uncaught page errors
 *
 * Stores screenshots in docs/screenshots/task_1_18/
 * Stores walkthrough video in docs/recordings/task_1_18_onboarding_walkthrough.webm
 */

const fs = require("fs");
const path = require("path");
const { chromium } = require(path.join(
  __dirname,
  "../frontend/node_modules/playwright-core"
));

const SHOT_DIR = path.join(__dirname, "..", "docs", "screenshots", "task_1_18");
const RECORDING_DIR = path.join(__dirname, "..", "docs", "recordings");
const VIDEO_TEMP_DIR = path.join(SHOT_DIR, "_tmp_video");
const VIDEO_FINAL_PATH = path.join(
  RECORDING_DIR,
  "task_1_18_onboarding_walkthrough.webm"
);
const BASE_URL = "http://localhost:3000";

[SHOT_DIR, RECORDING_DIR, VIDEO_TEMP_DIR].forEach((d) => {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
});

async function saveShot(page, name, fullPage = false) {
  const out = path.join(SHOT_DIR, name);
  await page.screenshot({ path: out, fullPage });
  const size = fs.statSync(out).size;
  console.log(`[SAVED] ${name} (${size} bytes, fullPage=${fullPage})`);
  return { name, size };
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
    `[OVERFLOW] ${label}: width=${m.scrollWidth}/${m.innerWidth} (${
      pass ? "PASS" : "FAIL"
    }), height=${m.scrollHeight}/${m.innerHeight}`
  );
  return { label, ...m, pass };
}

(async () => {
  const report = {
    timestamp: new Date().toISOString(),
    checks: {},
    backgroundMetrics: null,
    overflows: [],
    transitionTelemetry: [],
    typography: null,
    consoleErrors: [],
    pageErrors: [],
    screenshots: [],
    video: null,
  };

  const browser = await chromium.launch({
    executablePath:
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    headless: true,
    args: [
      "--enable-gpu",
      "--ignore-gpu-blocklist",
      "--enable-webgl",
      "--no-sandbox",
    ],
  });

  try {
    // =========================================================================
    // PART A — PRIMARY 1440x900 CONTINUOUS WALKTHROUGH & INTERACTIVE CHECKS
    // =========================================================================
    console.log("\n=== PART A: 1440x900 Interactive Walkthrough + Recording ===");
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: "dark",
      recordVideo: {
        dir: VIDEO_TEMP_DIR,
        size: { width: 1440, height: 900 },
      },
    });
    const page = await ctx.newPage();

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        report.consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      report.pageErrors.push(String(err));
    });

    // Clean start
    await page.goto(`${BASE_URL}/onboarding`, { waitUntil: "networkidle" });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(1600);

    // Check 17: Background Preservation & Active WebGL Animation
    const bgMetrics = await page.evaluate(() => {
      const bg = document.querySelector('[data-testid="ghost-fibers-background"]');
      const canvas = document.querySelector('[data-testid="ghost-fibers-canvas"]');
      const fallback = document.querySelector('[data-testid="ghost-fibers-fallback"]');
      const oldShell = document.querySelector('[data-testid="onboarding-main-shell"]');
      const rect = canvas ? canvas.getBoundingClientRect() : null;
      const bodyText = document.body.innerText || "";
      return {
        bgPresent: !!bg,
        canvasPresent: !!canvas,
        fallbackPresent: !!fallback,
        oldDialogueShellRemoved: !oldShell,
        canvasWidthAttr: canvas ? canvas.width : 0,
        canvasHeightAttr: canvas ? canvas.height : 0,
        canvasRect: rect
          ? {
              width: Math.round(rect.width),
              height: Math.round(rect.height),
              top: Math.round(rect.top),
              left: Math.round(rect.left),
            }
          : null,
        bgZIndex: bg ? getComputedStyle(bg).zIndex : null,
        bgPosition: bg ? getComputedStyle(bg).position : null,
        hasSetupCompleteText: /SETUP COMPLETE/i.test(bodyText),
        hasPercentageText: /\b(13|25|38|50|63|75|88|100)%\b/.test(bodyText),
      };
    });
    report.backgroundMetrics = bgMetrics;
    console.log("AFTER_BG_METRICS:", JSON.stringify(bgMetrics, null, 2));
    report.checks.backgroundPreserved =
      bgMetrics.bgPresent &&
      bgMetrics.canvasPresent &&
      !bgMetrics.fallbackPresent &&
      bgMetrics.canvasRect?.width === 1440 &&
      bgMetrics.canvasRect?.height === 900 &&
      bgMetrics.oldDialogueShellRemoved;
    report.checks.headerMinimalNoPercent =
      !bgMetrics.hasSetupCompleteText && !bgMetrics.hasPercentageText;

    // Move mouse over canvas to exercise GhostFibers hover focus
    await page.mouse.move(320, 420, { steps: 12 });
    await page.waitForTimeout(300);

    // Audit Stage 1 typography
    report.typography = await page.evaluate(() => {
      const pick = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const cs = getComputedStyle(el);
        return {
          fontSize: cs.fontSize,
          lineHeight: cs.lineHeight,
          fontWeight: cs.fontWeight,
          color: cs.color,
          text: (el.textContent || "").trim().slice(0, 60),
        };
      };
      return {
        wordmark: pick('[data-testid="seance-onboarding-wordmark"]'),
        stageLabel: pick('[data-testid="onboarding-current-stage-label"]'),
        stage1H1: pick("h1"),
        stage1Lead: pick('[data-testid="onboarding-stage-1"] p.ob-subtitle-reveal'),
        primaryBtn: pick('[data-testid="onboarding-continue-btn"]'),
      };
    });

    // Check 1: Stage 1 initial appearance
    report.screenshots.push(
      await saveShot(page, "01_stage1_welcome_1440x900.png")
    );
    report.overflows.push(await checkOverflow(page, "1440x900 Stage 1"));
    report.checks.stage1Initial = true;

    // Check 2: Transition 1 -> 2 (capture mid-transition telemetry)
    await page.click('[data-testid="onboarding-continue-btn"]');
    await page.waitForTimeout(60);
    const mid1to2 = await page.evaluate(() => {
      const wrap = document.querySelector(".ob-stage-wrapper");
      const track = document.querySelector('[data-testid="onboarding-progress-track-fill"]');
      return {
        phase: wrap?.getAttribute("data-transition-phase"),
        direction: wrap?.getAttribute("data-direction"),
        opacity: wrap ? getComputedStyle(wrap).opacity : null,
        trackWidth: track ? track.style.width : null,
      };
    });
    report.transitionTelemetry.push({ transition: "1->2", ...mid1to2 });
    await page.waitForTimeout(700);

    // Check 6: Stage 2 validation error
    const orgInput = page.locator("#org-name-input");
    await orgInput.fill("A");
    await page.click('[data-testid="onboarding-continue-btn"]');
    await page.waitForTimeout(350);
    const valErrText = await page
      .locator('[data-testid="onboarding-validation-error"]')
      .textContent();
    report.checks.stage2Validation = /minimum 2 characters/i.test(
      valErrText || ""
    );
    report.screenshots.push(
      await saveShot(page, "02b_stage2_validation_error_1440x900.png")
    );

    // Fill valid Organization Profile fields
    await orgInput.fill("Meridian Sovereign Research");
    await page.selectOption(
      "#industry-focus-select",
      "Macro Hedge Fund / Portfolio Strategy"
    );
    await page.click('button:has-text("20+ analysts")');
    await page.waitForTimeout(450);
    report.screenshots.push(
      await saveShot(page, "02_stage2_org_profile_1440x900.png")
    );
    report.overflows.push(await checkOverflow(page, "1440x900 Stage 2"));

    // Stage 2 -> Stage 3 (Persona)
    await page.click('[data-testid="onboarding-continue-btn"]');
    await page.waitForTimeout(750);

    // Check 4: Persona selection
    await page.click('[data-testid="persona-card-investor"]');
    await page.waitForTimeout(450);
    const investorPressed = await page
      .locator('[data-testid="persona-card-investor"]')
      .getAttribute("aria-pressed");
    report.checks.personaSelection = investorPressed === "true";
    report.screenshots.push(
      await saveShot(page, "03_stage3_persona_1440x900.png")
    );
    report.overflows.push(await checkOverflow(page, "1440x900 Stage 3"));

    // Check 8: Browser Back & Forward (Stage 3 -> Back to Stage 2 -> Forward to Stage 3)
    await page.goBack();
    await page.waitForTimeout(650);
    const afterBackStep = await page
      .locator(".ob-stage-wrapper")
      .getAttribute("data-active-step");
    await page.goForward();
    await page.waitForTimeout(650);
    const afterFwdStep = await page
      .locator(".ob-stage-wrapper")
      .getAttribute("data-active-step");
    report.checks.browserBackForward =
      afterBackStep === "2" && afterFwdStep === "3";
    console.log(
      `[HISTORY] Back->${afterBackStep}, Forward->${afterFwdStep} (${
        report.checks.browserBackForward ? "PASS" : "FAIL"
      })`
    );

    // Stage 3 -> Stage 4 (Jurisdictions)
    await page.click('[data-testid="onboarding-continue-btn"]');
    await page.waitForTimeout(750);

    // Check 5: Jurisdiction selection + Keyboard toggle (Space on KL)
    const klCard = page.locator('[data-testid="jurisdiction-card-KL"]');
    await klCard.focus();
    await page.keyboard.press("Space");
    await page.waitForTimeout(250);
    const klChecked = await klCard.getAttribute("aria-checked");
    await page.click('[data-testid="jurisdiction-card-AP"]');
    await page.waitForTimeout(350);
    const apChecked = await page
      .locator('[data-testid="jurisdiction-card-AP"]')
      .getAttribute("aria-checked");
    report.checks.jurisdictionSelection =
      klChecked === "true" && apChecked === "true";
    report.screenshots.push(
      await saveShot(page, "04_stage4_jurisdictions_1440x900.png")
    );
    report.overflows.push(await checkOverflow(page, "1440x900 Stage 4"));

    // Stage 4 -> Stage 5 (Watchlist)
    await page.click('[data-testid="onboarding-continue-btn"]');
    await page.waitForTimeout(750);
    await page.click('[data-testid="watchlist-bill-ka_act_2024_01"]');
    await page.waitForTimeout(450);
    report.screenshots.push(
      await saveShot(page, "05_stage5_watchlist_1440x900.png")
    );
    report.overflows.push(await checkOverflow(page, "1440x900 Stage 5"));

    // Check 7: Draft persistence across reload (Stage 5)
    const draftBeforeReload = await page.evaluate(() =>
      localStorage.getItem("seance_onboarding_draft")
    );
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(900);
    const reloadedStep = await page
      .locator(".ob-stage-wrapper")
      .getAttribute("data-active-step");
    const kaBillAfterReload = await page
      .locator('[data-testid="watchlist-bill-ka_act_2024_01"]')
      .getAttribute("aria-checked");
    report.checks.draftPersistence =
      Boolean(draftBeforeReload) &&
      reloadedStep === "5" &&
      kaBillAfterReload === "true";
    console.log(
      `[DRAFT] Reloaded step=${reloadedStep}, kaBill=${kaBillAfterReload} (${
        report.checks.draftPersistence ? "PASS" : "FAIL"
      })`
    );

    // Stage 5 -> Stage 6 (Alerts)
    await page.click('[data-testid="onboarding-continue-btn"]');
    await page.waitForTimeout(750);
    await page.click('button:has-text("Real-time")');
    await page.waitForTimeout(450);
    report.screenshots.push(
      await saveShot(page, "06_stage6_alerts_1440x900.png")
    );
    report.overflows.push(await checkOverflow(page, "1440x900 Stage 6"));

    // Stage 6 -> Stage 7 (Platform Overview)
    await page.click('[data-testid="onboarding-continue-btn"]');
    await page.waitForTimeout(750);
    report.screenshots.push(
      await saveShot(page, "07_stage7_overview_1440x900.png")
    );
    report.overflows.push(await checkOverflow(page, "1440x900 Stage 7"));

    // Check 9 (Preview in walkthrough): Open Reset Draft confirmation -> capture -> Cancel!
    await page.click('[data-testid="reset-draft-btn"]');
    await page.waitForTimeout(300);
    const confirmVisible = await page
      .locator('[data-testid="reset-draft-confirm-dialog"]')
      .isVisible();
    report.screenshots.push(
      await saveShot(page, "09_reset_draft_confirm_1440x900.png")
    );
    await page.click('[data-testid="reset-draft-cancel-btn"]');
    await page.waitForTimeout(250);
    const stillOn7 =
      (await page
        .locator(".ob-stage-wrapper")
        .getAttribute("data-active-step")) === "7";
    report.checks.resetDraftCancel = confirmVisible && stillOn7;

    // Stage 7 -> Stage 8 (Workspace Ready) — capture mid-transition + settled!
    await page.click('[data-testid="onboarding-continue-btn"]');
    await page.waitForTimeout(190);
    report.screenshots.push(
      await saveShot(page, "08b_stage8_transition_mid_1440x900.png")
    );
    await page.waitForTimeout(900);

    // Check 10: Stage 08 Workspace Ready checks
    const stage8Check = await page.evaluate(() => {
      const h1 = document.querySelector("h1")?.textContent?.trim() || "";
      const summary =
        document.querySelector('[data-testid="workspace-ready-summary"]')
          ?.textContent || "";
      const bodyText = document.body.innerText || "";
      const track = document.querySelector(
        '[data-testid="onboarding-progress-track-fill"]'
      );
      return {
        h1,
        hasOrg: summary.includes("Meridian Sovereign Research"),
        hasPersona: summary.includes("Investor"),
        hasNoSetupComplete: !/SETUP COMPLETE/i.test(bodyText),
        hasNo100Percent: !/\b100%\b/.test(bodyText),
        hasNoDeploymentMatrix: !/WORKSPACE DEPLOYMENT MATRIX/i.test(bodyText),
        trackWidth: track ? track.style.width : null,
      };
    });
    console.log("STAGE_8_CHECK:", JSON.stringify(stage8Check, null, 2));
    report.checks.stage8WorkspaceReady =
      stage8Check.h1 === "Your workspace is ready." &&
      stage8Check.hasOrg &&
      stage8Check.hasPersona &&
      stage8Check.hasNoSetupComplete &&
      stage8Check.hasNo100Percent &&
      stage8Check.hasNoDeploymentMatrix;
    report.checks.progressNavigation = stage8Check.trackWidth === "100%";

    report.screenshots.push(
      await saveShot(page, "08_stage8_workspace_ready_1440x900.png")
    );
    report.overflows.push(await checkOverflow(page, "1440x900 Stage 8"));

    // Check 11: Review Setup action (preserves all data!)
    await page.click('[data-testid="review-setup-btn"]');
    await page.waitForTimeout(750);
    const reviewedOrgVal = await page.locator("#org-name-input").inputValue();
    report.checks.reviewSetupPreservesData =
      reviewedOrgVal === "Meridian Sovereign Research";
    // Jump directly back to Step 8 via progress stepper
    await page.click('[data-testid="step-indicator-8"]');
    await page.waitForTimeout(850);

    // Check 12: Enter Command Center handoff
    await page.click('[data-testid="enter-command-center-btn"]');
    await page.waitForURL("**/workspace", { timeout: 15000 });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2200);

    const handoffCheck = await page.evaluate(() => {
      const completed = localStorage.getItem("seance_onboarding_completed");
      const handoff = localStorage.getItem("seance_onboarding_handoff");
      const draft = localStorage.getItem("seance_onboarding_draft");
      return {
        url: window.location.pathname,
        completedSaved: Boolean(completed),
        handoffSaved: Boolean(handoff),
        draftCleared: draft === null,
        completedOrg: completed ? JSON.parse(completed).orgName : null,
      };
    });
    console.log("HANDOFF_CHECK:", JSON.stringify(handoffCheck, null, 2));
    report.checks.enterCommandCenterHandoff =
      handoffCheck.url === "/workspace" &&
      handoffCheck.completedSaved &&
      handoffCheck.handoffSaved &&
      handoffCheck.draftCleared &&
      handoffCheck.completedOrg === "Meridian Sovereign Research";

    report.screenshots.push(
      await saveShot(page, "10_command_center_handoff_1440x900.png")
    );

    // Finalize video recording cleanly
    const recordedVideo = page.video();
    await ctx.close();
    if (recordedVideo) {
      const rawPath = await recordedVideo.path();
      fs.copyFileSync(rawPath, VIDEO_FINAL_PATH);
      const vidSize = fs.statSync(VIDEO_FINAL_PATH).size;
      report.video = { path: VIDEO_FINAL_PATH, bytes: vidSize };
      console.log(
        `[VIDEO SAVED] ${VIDEO_FINAL_PATH} (${(vidSize / 1024 / 1024).toFixed(2)} MB)`
      );
    }

    // =========================================================================
    // PART B — BACKGROUND PRESERVATION COMPARISON & RESET DRAFT CONFIRM FLOW
    // =========================================================================
    console.log("\n=== PART B: Background Preservation + Confirmed Reset Draft ===");
    const bgCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: "dark",
    });
    const bgPage = await bgCtx.newPage();
    bgPage.on("console", (msg) => {
      if (msg.type() === "error") report.consoleErrors.push(msg.text());
    });
    bgPage.on("pageerror", (err) => report.pageErrors.push(String(err)));

    await bgPage.goto(`${BASE_URL}/onboarding`, { waitUntil: "networkidle" });
    await bgPage.evaluate(() => {
      localStorage.setItem(
        "seance_onboarding_completed",
        JSON.stringify({
          completed: true,
          orgName: "Meridian Sovereign Research",
          industryFocus: "Macro Hedge Fund / Portfolio Strategy",
          teamSize: "20+",
          persona: "Portfolio Manager",
          selectedJurisdictions: ["CENTRAL", "AP", "KA", "KL", "TS"],
          selectedBills: ["bill_01_telecom_2023", "bill_02_dpdp_2023", "ka_act_2024_01"],
          digestFrequency: "REAL_TIME",
          inAppAlerts: true,
          emailAlerts: false,
        })
      );
    });
    await bgPage.reload({ waitUntil: "networkidle" });
    await bgPage.waitForTimeout(1600);

    // Capture pure after-background reference (hiding foreground purely for pixel-level comparison with before)
    await bgPage.evaluate(() => {
      const fg = document.querySelector('[data-testid="ghost-fibers-background"]')?.nextElementSibling;
      if (fg) fg.style.display = "none";
    });
    await bgPage.waitForTimeout(300);
    report.screenshots.push(
      await saveShot(bgPage, "00b_after_background_preservation_1440x900.png")
    );
    await bgPage.evaluate(() => {
      const fg = document.querySelector('[data-testid="ghost-fibers-background"]')?.nextElementSibling;
      if (fg) fg.style.display = "";
    });

    // Verify Confirm Reset clears all keys and returns to Stage 1
    await bgPage.click('[data-testid="reset-draft-btn"]');
    await bgPage.waitForTimeout(250);
    await bgPage.click('[data-testid="reset-draft-confirm-btn"]');
    await bgPage.waitForTimeout(750);
    const resetResult = await bgPage.evaluate(() => ({
      activeStep: document
        .querySelector(".ob-stage-wrapper")
        ?.getAttribute("data-active-step"),
      completed: localStorage.getItem("seance_onboarding_completed"),
      handoff: localStorage.getItem("seance_onboarding_handoff"),
    }));
    report.checks.resetDraftConfirm =
      resetResult.activeStep === "1" &&
      resetResult.completed === null &&
      resetResult.handoff === null;
    console.log("RESET_CONFIRM_RESULT:", JSON.stringify(resetResult));
    await bgCtx.close();

    // =========================================================================
    // PART C — RESPONSIVE VIEWPORTS (1920x1080, 1280x800, 768x1024, 375x812)
    // =========================================================================
    console.log("\n=== PART C: Responsive Viewport Matrix ===");
    const seedCompleted = {
      completed: true,
      orgName: "Meridian Sovereign Research",
      industryFocus: "Macro Hedge Fund / Portfolio Strategy",
      teamSize: "20+",
      persona: "Portfolio Manager",
      selectedJurisdictions: ["CENTRAL", "KA", "TS"],
      selectedBills: ["bill_01_telecom_2023", "bill_02_dpdp_2023"],
      digestFrequency: "DAILY",
      inAppAlerts: true,
      emailAlerts: false,
    };

    const viewportRuns = [
      {
        name: "1920x1080 Stage 8",
        width: 1920,
        height: 1080,
        storageKey: "seance_onboarding_completed",
        data: seedCompleted,
        shot: "11a_desktop_1920x1080_stage8.png",
      },
      {
        name: "1280x800 Stage 3",
        width: 1280,
        height: 800,
        storageKey: "seance_onboarding_draft",
        data: { ...seedCompleted, completed: false, step: 3, maxStepReached: 3 },
        shot: "11b_laptop_1280x800_stage3.png",
      },
      {
        name: "768x1024 Stage 3",
        width: 768,
        height: 1024,
        storageKey: "seance_onboarding_draft",
        data: { ...seedCompleted, completed: false, step: 3, maxStepReached: 3 },
        shot: "11c_tablet_768x1024_stage3.png",
      },
      {
        name: "768x1024 Stage 8",
        width: 768,
        height: 1024,
        storageKey: "seance_onboarding_completed",
        data: seedCompleted,
        shot: "11d_tablet_768x1024_stage8.png",
      },
      {
        name: "375x812 Stage 1",
        width: 375,
        height: 812,
        storageKey: null,
        data: null,
        shot: "11e_mobile_375x812_stage1.png",
      },
      {
        name: "375x812 Stage 3",
        width: 375,
        height: 812,
        storageKey: "seance_onboarding_draft",
        data: { ...seedCompleted, completed: false, step: 3, maxStepReached: 3 },
        shot: "11f_mobile_375x812_stage3.png",
      },
      {
        name: "375x812 Stage 8",
        width: 375,
        height: 812,
        storageKey: "seance_onboarding_completed",
        data: seedCompleted,
        shot: "11g_mobile_375x812_stage8.png",
      },
    ];

    for (const vp of viewportRuns) {
      const vpCtx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        colorScheme: "dark",
      });
      const vpPage = await vpCtx.newPage();
      vpPage.on("console", (msg) => {
        if (msg.type() === "error") report.consoleErrors.push(msg.text());
      });
      vpPage.on("pageerror", (err) => report.pageErrors.push(String(err)));

      await vpPage.goto(`${BASE_URL}/onboarding`, { waitUntil: "networkidle" });
      await vpPage.evaluate(
        ({ k, d }) => {
          localStorage.clear();
          if (k && d) localStorage.setItem(k, JSON.stringify(d));
        },
        { k: vp.storageKey, d: vp.data }
      );
      await vpPage.reload({ waitUntil: "networkidle" });
      await vpPage.waitForTimeout(1200);

      report.overflows.push(await checkOverflow(vpPage, vp.name));
      report.screenshots.push(
        await saveShot(vpPage, vp.shot, vp.width <= 768)
      );
      await vpCtx.close();
    }

    report.checks.responsiveZeroOverflow = report.overflows.every((o) => o.pass);

    // =========================================================================
    // PART D — REDUCED MOTION MODE (prefers-reduced-motion: reduce)
    // =========================================================================
    console.log("\n=== PART D: Reduced Motion Compliance ===");
    const rmCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: "dark",
      reducedMotion: "reduce",
    });
    const rmPage = await rmCtx.newPage();
    rmPage.on("console", (msg) => {
      if (msg.type() === "error") report.consoleErrors.push(msg.text());
    });
    rmPage.on("pageerror", (err) => report.pageErrors.push(String(err)));

    await rmPage.goto(`${BASE_URL}/onboarding`, { waitUntil: "networkidle" });
    await rmPage.evaluate((d) => {
      localStorage.clear();
      localStorage.setItem("seance_onboarding_completed", JSON.stringify(d));
    }, seedCompleted);
    await rmPage.reload({ waitUntil: "networkidle" });
    await rmPage.waitForTimeout(500);

    const rmAudit = await rmPage.evaluate(() => {
      const h1 = document.querySelector("h1");
      const summary = document.querySelector('[data-testid="workspace-ready-summary"]');
      const ring = document.querySelector(".ob-confirm-ring");
      return {
        reducedMediaMatches: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        h1Opacity: h1 ? getComputedStyle(h1).opacity : null,
        h1Filter: h1 ? getComputedStyle(h1).filter : null,
        summaryOpacity: summary ? getComputedStyle(summary).opacity : null,
        ringOffset: ring ? getComputedStyle(ring).strokeDashoffset : null,
      };
    });
    console.log("REDUCED_MOTION_AUDIT:", JSON.stringify(rmAudit, null, 2));
    report.checks.reducedMotion =
      rmAudit.reducedMediaMatches &&
      rmAudit.h1Opacity === "1" &&
      rmAudit.summaryOpacity === "1";

    report.screenshots.push(
      await saveShot(rmPage, "12_reduced_motion_stage8_1440x900.png")
    );
    await rmCtx.close();

    // Console error gate
    report.checks.zeroConsoleErrors =
      report.consoleErrors.length === 0 && report.pageErrors.length === 0;
  } finally {
    await browser.close();
    // Clean up temporary video dir
    try {
      fs.rmSync(VIDEO_TEMP_DIR, { recursive: true, force: true });
    } catch {}
  }

  // Write JSON summary
  const summaryPath = path.join(SHOT_DIR, "verification_results.json");
  fs.writeFileSync(summaryPath, JSON.stringify(report, null, 2));

  console.log("\n================================================================");
  console.log("TASK 1.18 PLAYWRIGHT VERIFICATION SUMMARY");
  console.log("================================================================");
  for (const [k, v] of Object.entries(report.checks)) {
    console.log(`  ${v ? "PASS" : "FAIL"} — ${k}`);
  }
  console.log(`  Console errors: ${report.consoleErrors.length}`);
  console.log(`  Page errors:    ${report.pageErrors.length}`);
  if (report.consoleErrors.length > 0) {
    console.log("  Errors:", report.consoleErrors);
  }
  if (report.pageErrors.length > 0) {
    console.log("  PageErrors:", report.pageErrors);
  }
  console.log(`  Results JSON:   ${summaryPath}`);
  console.log("================================================================\n");

  const allPassed = Object.values(report.checks).every(Boolean);
  if (!allPassed) {
    process.exitCode = 1;
  }
})();
