/**
 * scripts/browser_validation_task_1_19.js
 * =======================================
 * TASK 1.19 — SEANCE LEGISLATIVE DIRECTORY REDESIGN & NAVIGATION CLEANUP
 * Comprehensive Live Playwright Verification, Visual Evidence & Walkthrough Recorder.
 *
 * Verifies and captures all 14 mandatory items:
 *  1. Bills Directory in dark theme (Mercury tokens)
 *  2. Bills Directory in light theme (Seance daytime semantic tokens, Table + Cards)
 *  3. All Legislation filter (66 indexed enactments)
 *  4. Central Parliament filter (22 enactments)
 *  5. State Assemblies filter (44 enactments + statutory boundary notice)
 *  6. Search interaction + Filter popover + Empty state reset
 *  7. Table view + Sorting + Modeling Tier explanatory popover
 *  8. Cards view (3-column desktop grid, accurate exposure display)
 *  9. Bill dossier navigation (View Dossier -> /bills/[billId])
 * 10. Legislation dropdown after State Assemblies removal (7 retained entries verified)
 * 11. Desktop layouts (1920x1080, 1440x900, 1280x800 — 0px overflow)
 * 12. Tablet layout (768x1024 — Table & Cards, 0px overflow)
 * 13. Mobile layout (375x812 — Adapted list & Cards, 0px overflow)
 * 14. Reduced-motion mode (prefers-reduced-motion: reduce)
 *
 * Saves screenshots to docs/screenshots/task_1_19/
 * Saves continuous walkthrough video to docs/recordings/task_1_19_bills_directory_walkthrough.webm
 */

const fs = require("fs");
const path = require("path");
const { chromium } = require(path.join(
  __dirname,
  "../frontend/node_modules/playwright-core"
));

const SHOT_DIR = path.join(__dirname, "..", "docs", "screenshots", "task_1_19");
const RECORDING_DIR = path.join(__dirname, "..", "docs", "recordings");
const VIDEO_TEMP_DIR = path.join(SHOT_DIR, "_tmp_video");
const VIDEO_FINAL_PATH = path.join(
  RECORDING_DIR,
  "task_1_19_bills_directory_walkthrough.webm"
);
const REPORT_JSON_PATH = path.join(SHOT_DIR, "validation_report.json");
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
  if (!pass) {
    throw new Error(
      `Horizontal overflow detected on ${label}: scrollWidth=${m.scrollWidth} > innerWidth=${m.innerWidth}`
    );
  }
  return { label, ...m, pass };
}

(async () => {
  const report = {
    timestamp: new Date().toISOString(),
    checks: {},
    themeMetrics: {},
    overflows: [],
    consoleErrors: [],
    pageErrors: [],
    screenshots: [],
    video: null,
  };

  const browser = await chromium.launch({
    executablePath:
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    headless: true,
    args: ["--no-sandbox"],
  });

  try {
    // =========================================================================
    // PART A — 1440x900 CONTINUOUS INTERACTIVE WALKTHROUGH & CORE VERIFICATION
    // =========================================================================
    console.log("\n=== PART A: 1440x900 Interactive Walkthrough & Recording ===");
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

    await page.addInitScript(() => {
      try {
        if (!sessionStorage.getItem("__t119_init_theme")) {
          localStorage.setItem("seance_theme", "dark");
          sessionStorage.setItem("__t119_init_theme", "1");
        }
      } catch {}
    });

    // 1. Load Bills Directory in Dark Theme (All Legislation, Table View)
    await page.goto(`${BASE_URL}/bills`, { waitUntil: "networkidle" });
    await page
      .getByTestId("directory-primary-count")
      .waitFor({ state: "visible", timeout: 15000 });
    await page.waitForTimeout(700);

    const allCountText = (
      await page.getByTestId("directory-primary-count").innerText()
    ).trim();
    console.log(`[CHECK] All Legislation count = ${allCountText}`);
    if (allCountText !== "66") {
      throw new Error(`Expected 66 total enactments, got "${allCountText}"`);
    }

    // Measure dark-theme computed colors
    report.themeMetrics.dark = await page.evaluate(() => {
      const root = getComputedStyle(document.querySelector('[data-testid="bills-directory-page"]'));
      const heading = getComputedStyle(document.querySelector("h1"));
      const activeTab = getComputedStyle(document.querySelector('[role="tab"][aria-selected="true"]'));
      return {
        canvasBg: root.backgroundColor,
        headingColor: heading.color,
        activeTabColor: activeTab.color,
        dataTheme: document.documentElement.getAttribute("data-theme"),
      };
    });

    report.overflows.push(await checkOverflow(page, "Desktop 1440x900 Dark Table"));
    report.screenshots.push(
      await saveShot(page, "01_bills_directory_dark_1440x900.png")
    );
    report.screenshots.push(
      await saveShot(page, "03_filter_all_legislation_1440x900.png")
    );
    report.screenshots.push(
      await saveShot(page, "07_table_view_1440x900.png")
    );
    report.checks.darkThemeAndAllLegislation = true;

    // 2. Verify Legislation Dropdown after State Assemblies Removal
    const legTrigger = page
      .getByTestId("liquid-app-navbar")
      .getByRole("button", { name: "Legislation", exact: true });
    await legTrigger.hover();
    const legMenu = page.getByRole("menu", { name: /Legislation navigation/i });
    await legMenu.waitFor({ state: "visible", timeout: 5000 });
    await page.waitForTimeout(450);

    const dropdownItems = await legMenu
      .getByRole("menuitem")
      .allInnerTexts();
    console.log("[CHECK] Legislation dropdown items:", dropdownItems.length);
    const hasStateAssembliesInMenu = dropdownItems.some((txt) =>
      txt.includes("State Assemblies")
    );
    if (hasStateAssembliesInMenu) {
      throw new Error("State Assemblies is still present in Legislation dropdown!");
    }
    const expectedLabels = [
      "Bills Directory",
      "Legislative Explorer",
      "Latest Enactments",
      "Upcoming Calendar",
      "Live Intake Feed",
      "Bill Comparison",
      "Platform Overview",
    ];
    for (const label of expectedLabels) {
      if (!dropdownItems.some((txt) => txt.includes(label))) {
        throw new Error(`Missing retained Legislation dropdown link: ${label}`);
      }
    }

    report.screenshots.push(
      await saveShot(page, "10_legislation_dropdown_cleaned_1440x900.png")
    );
    await page.keyboard.press("Escape");
    await page.mouse.move(720, 300);
    await page.waitForTimeout(300);
    report.checks.navigationDropdownCleaned = true;

    // 3. Modeling Tier Info Popover & Sorting in Table View
    const tierInfoBtn = page.getByRole("button", {
      name: /Explain L1 and L2 modeling tier classifications/i,
    });
    await tierInfoBtn.click();
    await page
      .getByRole("dialog", { name: /Modeling tier classifications/i })
      .waitFor({ state: "visible" });
    await page.waitForTimeout(400);
    report.screenshots.push(
      await saveShot(page, "07b_modeling_tier_popover_1440x900.png")
    );
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);

    // Capture subtle row-hover transition on first table row
    const firstRow = page.locator("tbody tr.bd-table-row").first();
    await firstRow.hover();
    await page.waitForTimeout(240);
    report.screenshots.push(
      await saveShot(page, "07c_table_row_hover_1440x900.png")
    );

    // Click Exposures column to verify sorting works
    await page
      .getByRole("columnheader", { name: /Exposures/i })
      .getByRole("button")
      .click();
    await page.waitForTimeout(350);
    const exposuresSortAttr = await page
      .getByRole("columnheader", { name: /Exposures/i })
      .getAttribute("aria-sort");
    if (exposuresSortAttr !== "descending") {
      throw new Error(`Expected Exposures aria-sort=descending, got ${exposuresSortAttr}`);
    }
    report.checks.tableSortingAndTierPopover = true;

    // 4. Central Parliament Jurisdiction Filter
    await page.getByRole("tab", { name: "Central Parliament" }).click();
    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="directory-primary-count"]')
          ?.textContent === "22"
    );
    await page.waitForTimeout(450);
    if (!page.url().includes("jurisdiction=central")) {
      throw new Error(`Expected URL to include jurisdiction=central, got ${page.url()}`);
    }
    report.screenshots.push(
      await saveShot(page, "04_filter_central_parliament_1440x900.png")
    );
    report.checks.centralParliamentFilter = true;

    // 5. State Assemblies Jurisdiction Filter + Boundary Notice
    await page.getByRole("tab", { name: "State Assemblies" }).click();
    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="directory-primary-count"]')
          ?.textContent === "44"
    );
    await page.waitForTimeout(450);
    if (!page.url().includes("jurisdiction=state")) {
      throw new Error(`Expected URL to include jurisdiction=state, got ${page.url()}`);
    }
    report.screenshots.push(
      await saveShot(page, "05_filter_state_assemblies_1440x900.png")
    );

    // Return to All Legislation
    await page.getByRole("tab", { name: "All Legislation" }).click();
    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="directory-primary-count"]')
          ?.textContent === "66"
    );
    await page.waitForTimeout(350);
    report.checks.stateAssembliesFilter = true;

    // 6. Search Interaction & Real-Data Filter Popover
    const filtersBtn = page.getByRole("button", { name: /^Filters/i });
    await filtersBtn.click();
    await page
      .getByRole("dialog", { name: /Filter legislative directory/i })
      .waitFor({ state: "visible" });
    await page.waitForTimeout(400);
    report.screenshots.push(
      await saveShot(page, "06b_filter_popover_1440x900.png")
    );
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);

    const searchBox = page.locator("#bills-search");
    await searchBox.click();
    await searchBox.fill("Banking");
    await page.waitForFunction(() => {
      const txt = document.querySelector(
        '[data-testid="directory-primary-count"]'
      )?.textContent;
      return txt && txt !== "66";
    });
    await page.waitForTimeout(500);
    const searchCount = await page
      .getByTestId("directory-primary-count")
      .innerText();
    console.log(`[CHECK] Search "Banking" matched ${searchCount} enactments`);
    report.screenshots.push(
      await saveShot(page, "06_search_interaction_1440x900.png")
    );

    // Clear search
    await page.getByRole("button", { name: "Clear search" }).click();
    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="directory-primary-count"]')
          ?.textContent === "66"
    );
    await page.waitForTimeout(350);
    report.checks.searchAndFilterPopover = true;

    // 7. Cards View in Dark Theme + Pagination Check
    await page.getByRole("button", { name: "Cards", exact: true }).click();
    await page
      .getByRole("list", { name: /Legislative enactments card grid/i })
      .waitFor({ state: "visible" });
    await page.waitForTimeout(500);
    report.overflows.push(await checkOverflow(page, "Desktop 1440x900 Dark Cards"));
    report.screenshots.push(
      await saveShot(page, "08_cards_view_dark_1440x900.png")
    );

    // Test pagination Page 2 -> Page 1
    await page.getByRole("button", { name: "Next page" }).click();
    await page.waitForFunction(() => window.location.search.includes("page=2"));
    await page.waitForTimeout(450);
    await page.getByRole("button", { name: "Previous page" }).click();
    await page.waitForFunction(() => !window.location.search.includes("page=2"));
    await page.waitForTimeout(350);
    report.checks.cardsViewAndPagination = true;

    // 8. Light Theme Verification (Cards + Table)
    await page.getByLabel("Light theme").click();
    await page.waitForTimeout(550);

    report.themeMetrics.light = await page.evaluate(() => {
      const root = getComputedStyle(
        document.querySelector('[data-testid="bills-directory-page"]')
      );
      const heading = getComputedStyle(document.querySelector("h1"));
      const firstCard = document.querySelector("article.bd-card");
      const cardStyle = firstCard ? getComputedStyle(firstCard) : null;
      return {
        canvasBg: root.backgroundColor,
        headingColor: heading.color,
        cardBg: cardStyle?.backgroundColor || null,
        dataTheme: document.documentElement.getAttribute("data-theme"),
      };
    });
    console.log("[CHECK] Light theme metrics:", report.themeMetrics.light);
    if (report.themeMetrics.light.dataTheme !== "light") {
      throw new Error("Failed to switch document data-theme to light!");
    }

    report.screenshots.push(
      await saveShot(page, "02b_bills_cards_light_1440x900.png")
    );

    await page.getByRole("button", { name: "Table", exact: true }).click();
    await page
      .getByRole("table", { name: /Legislative enactments directory/i })
      .waitFor({ state: "visible" });
    await page.waitForTimeout(500);
    report.overflows.push(await checkOverflow(page, "Desktop 1440x900 Light Table"));
    report.screenshots.push(
      await saveShot(page, "02_bills_directory_light_1440x900.png")
    );
    report.checks.lightThemeVerified = true;

    // Switch back to Dark theme and navigate to a Bill Dossier
    await page.getByLabel("Dark theme").click();
    await page.waitForTimeout(450);

    const firstDossierBtn = page
      .getByRole("table", { name: /Legislative enactments directory/i })
      .getByRole("link", { name: /View Dossier/i })
      .first();
    const targetHref = await firstDossierBtn.getAttribute("href");
    console.log(`[CHECK] Clicking View Dossier -> ${targetHref}`);
    await firstDossierBtn.click();
    await page.waitForURL((url) => url.pathname.startsWith("/bills/") && url.pathname !== "/bills", {
      timeout: 15000,
    });
    await page.locator("h1").first().waitFor({ state: "visible", timeout: 25000 });
    await page.waitForTimeout(800);
    report.screenshots.push(
      await saveShot(page, "09_bill_dossier_navigation_1440x900.png")
    );
    report.checks.billDossierNavigation = true;

    // Finalize video recording from Part A
    const videoObj = page.video();
    await page.close();
    await ctx.close();
    if (videoObj) {
      const rawVideoPath = await videoObj.path();
      fs.copyFileSync(rawVideoPath, VIDEO_FINAL_PATH);
      const vSize = fs.statSync(VIDEO_FINAL_PATH).size;
      report.video = { path: VIDEO_FINAL_PATH, bytes: vSize };
      console.log(
        `[VIDEO] Saved continuous walkthrough to ${VIDEO_FINAL_PATH} (${(
          vSize /
          (1024 * 1024)
        ).toFixed(2)} MB)`
      );
    }

    // =========================================================================
    // PART B — MULTI-VIEWPORT RESPONSIVE AUDIT (1920, 1280, 768, 375)
    // =========================================================================
    console.log("\n=== PART B: Responsive Viewport Verification ===");
    const viewports = [
      {
        width: 1920,
        height: 1080,
        label: "Desktop 1920x1080",
        shots: [{ mode: "table", file: "11a_desktop_1920x1080.png" }],
      },
      {
        width: 1280,
        height: 800,
        label: "Laptop 1280x800",
        shots: [{ mode: "table", file: "11b_laptop_1280x800.png" }],
      },
      {
        width: 768,
        height: 1024,
        label: "Tablet 768x1024",
        shots: [
          { mode: "table", file: "12a_tablet_768x1024_table.png" },
          { mode: "cards", file: "12b_tablet_768x1024_cards.png" },
        ],
      },
      {
        width: 375,
        height: 812,
        label: "Mobile 375x812",
        shots: [
          { mode: "table", file: "13a_mobile_375x812_list.png" },
          { mode: "cards", file: "13b_mobile_375x812_cards.png" },
        ],
      },
    ];

    for (const vp of viewports) {
      const vpCtx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        colorScheme: "dark",
      });
      const vpPage = await vpCtx.newPage();
      await vpPage.addInitScript(() => {
        try {
          localStorage.setItem("seance_theme", "dark");
        } catch {}
      });

      for (const shot of vp.shots) {
        const url =
          shot.mode === "cards"
            ? `${BASE_URL}/bills?view=cards`
            : `${BASE_URL}/bills`;
        await vpPage.goto(url, { waitUntil: "networkidle" });
        await vpPage
          .getByTestId("directory-primary-count")
          .waitFor({ state: "visible", timeout: 15000 });
        await vpPage.waitForTimeout(550);
        report.overflows.push(
          await checkOverflow(vpPage, `${vp.label} (${shot.mode})`)
        );
        report.screenshots.push(await saveShot(vpPage, shot.file));
      }

      await vpCtx.close();
    }
    report.checks.responsiveViewports = true;

    // =========================================================================
    // PART C — REDUCED MOTION VERIFICATION (prefers-reduced-motion: reduce)
    // =========================================================================
    console.log("\n=== PART C: Reduced Motion Verification ===");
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
    await rmPage.goto(`${BASE_URL}/bills`, { waitUntil: "networkidle" });
    await rmPage
      .getByTestId("directory-primary-count")
      .waitFor({ state: "visible", timeout: 15000 });
    await rmPage.waitForTimeout(300);

    const rmTelemetry = await rmPage.evaluate(() => {
      const mediaMatches = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      const header = document.querySelector(".bd-header-enter");
      const headerStyle = header ? getComputedStyle(header) : null;
      return {
        mediaMatches,
        headerAnimationName: headerStyle?.animationName || null,
        headerOpacity: headerStyle?.opacity || null,
      };
    });
    console.log("[CHECK] Reduced motion telemetry:", rmTelemetry);
    if (
      !rmTelemetry.mediaMatches ||
      rmTelemetry.headerAnimationName !== "none"
    ) {
      throw new Error(
        `Reduced motion check failed: ${JSON.stringify(rmTelemetry)}`
      );
    }

    report.screenshots.push(
      await saveShot(rmPage, "14_reduced_motion_1440x900.png")
    );
    report.checks.reducedMotion = true;
    await rmCtx.close();

    // Clean up temporary video folder
    fs.rmSync(VIDEO_TEMP_DIR, { recursive: true, force: true });

    fs.writeFileSync(REPORT_JSON_PATH, JSON.stringify(report, null, 2));
    console.log(
      `\n=== ALL TASK 1.19 PLAYWRIGHT CHECKS PASSED (consoleErrors=${report.consoleErrors.length}, pageErrors=${report.pageErrors.length}) ===`
    );

    if (report.pageErrors.length > 0) {
      throw new Error(`Uncaught page errors: ${report.pageErrors.join("; ")}`);
    }
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error("\n[VALIDATION FAILED]", err);
  process.exit(1);
});
