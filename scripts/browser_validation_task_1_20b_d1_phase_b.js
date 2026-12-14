/**
 * scripts/browser_validation_task_1_20b_d1_phase_b.js
 * ====================================================
 * TASK 1.20B-D1-PHASE-B — LIVE INTAKE FEED ADMIN-ONLY NAVIGATION & ROUTE ACCESS
 * Live Running Application Playwright Verification & Visual Evidence Suite.
 *
 * Tests against the real running FastAPI backend (http://127.0.0.1:8000) and
 * Next.js frontend (http://localhost:3000) across ALL 9 required roles:
 *   1. Unauthenticated visitor (+ localStorage/query spoofing test)
 *   2. Investor (MEMBER + INVESTOR persona)
 *   3. Business Owner (MEMBER + BUSINESS_OWNER persona)
 *   4. Analyst / Researcher (MEMBER + ANALYST_RESEARCHER persona)
 *   5. General Public (VIEWER + GENERAL_PUBLIC persona)
 *   6. MEMBER (with admin-like email to verify zero email-based inference)
 *   7. VIEWER
 *   8. ADMIN
 *   9. OWNER
 *
 * Also verifies:
 *   - Desktop (1440x900), Tablet (768x1024), Mobile (390x844) navigation consistency + 0px overflow
 *   - Dark & Light Mercury themes
 *   - Auth loading state (delayed /auth/me proving zero flicker & zero operational API calls)
 *   - Session expiration (401 -> clears sessionStorage token + redirects to /login?next=/live-discovery)
 *   - Active-session role change (ADMIN -> MEMBER -> immediate unmount + Access Denied)
 *   - Public /latest-bills remains fully accessible with zero sensitive operational calls/fields
 *
 * Safety invariant: Strictly read-only — NEVER calls POST /sync-live or mutates production data.
 */

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium } = require(
  path.join(__dirname, "../frontend/node_modules/playwright-core")
);

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000";
const API_URL = process.env.PLAYWRIGHT_API_URL || "http://127.0.0.1:8000";
const SHOT_DIR = path.join(
  __dirname,
  "..",
  "docs",
  "screenshots",
  "task_1_20b_d1_phase_b"
);
const REPORT_JSON_PATH = path.join(SHOT_DIR, "validation_report.json");
const PYTHON_EXE = path.join(__dirname, "..", ".venv", "Scripts", "python.exe");

if (!fs.existsSync(SHOT_DIR)) {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

const _TOKEN_CACHE = new Map();

function mintSignedDevJwt({ userId, tenantId, role, ttlSeconds = 3600 }) {
  const cacheKey = `${userId}:${tenantId}:${role}:${ttlSeconds}`;
  if (_TOKEN_CACHE.has(cacheKey)) {
    return _TOKEN_CACHE.get(cacheKey);
  }
  const pyCode = [
    "import os",
    "os.environ['ENV'] = 'development'",
    "from api.auth.provider import create_session_token, DEV_EXPLICIT_JWT_ISSUER, DEV_EXPLICIT_JWT_AUDIENCE",
    `tok = create_session_token(user_id=${JSON.stringify(userId)}, tenant_id=${JSON.stringify(tenantId)}, role=${JSON.stringify(role)}, expires_in_seconds=${Number(ttlSeconds)}, issuer=DEV_EXPLICIT_JWT_ISSUER, audience=DEV_EXPLICIT_JWT_AUDIENCE)`,
    "print('SIGNED_JWT:' + tok)",
  ].join("\n");
  const stdout = execFileSync(PYTHON_EXE, ["-c", pyCode], {
    cwd: path.join(__dirname, ".."),
    encoding: "utf-8",
    env: {
      ...process.env,
      ENV: "development",
      ...(process.env.JWT_SECRET_KEY ? { JWT_SECRET_KEY: process.env.JWT_SECRET_KEY } : {}),
    },
  });
  const line = stdout
    .split(/\r?\n/)
    .find((l) => l.startsWith("SIGNED_JWT:"));
  assert(line, `Failed to extract signed JWT from stdout: ${stdout}`);
  const tok = line.slice("SIGNED_JWT:".length).trim();
  _TOKEN_CACHE.set(cacheKey, tok);
  return tok;
}

async function saveShot(page, name, fullPage = false) {
  const out = path.join(SHOT_DIR, name);
  await page.screenshot({ path: out, fullPage });
  const size = fs.statSync(out).size;
  console.log(`[SAVED] ${name} (${size} bytes)`);
  return { name, size, fullPage };
}

async function setTheme(page, theme) {
  await page.evaluate((t) => {
    document.documentElement.setAttribute("data-theme", t);
    document.documentElement.classList.remove("dark", "light");
    document.documentElement.classList.add(t);
    try {
      window.localStorage.setItem("seance_theme", t);
      window.localStorage.setItem("theme", t);
    } catch {}
  }, theme);
  await page.waitForTimeout(300);
}

async function checkOverflow(page, label) {
  const m = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  const pass = m.scrollWidth <= m.innerWidth + 1;
  console.log(
    `[OVERFLOW] ${label}: ${m.scrollWidth}/${m.innerWidth} (${pass ? "PASS" : "FAIL"})`
  );
  assert(pass, `Horizontal overflow on ${label}: ${m.scrollWidth} > ${m.innerWidth}`);
  return { label, ...m, pass };
}

function isOperationalMonitoringUrl(url) {
  if (!url.includes("/api/v1/monitoring/")) return false;
  // /latest-bills is the explicitly public discovery endpoint
  if (url.includes("/api/v1/monitoring/latest-bills")) return false;
  return true;
}

const SENSITIVE_OPERATIONAL_DOM_MARKERS = [
  "Admin Operational Tool",
  "Live Intake Feed — Ingestion, Verification",
  "NON_BILL_SUBORDINATE_RULES",
  "document_hash_sha256",
  "Administrator Technical Telemetry",
];

const ROLE_CASES = [
  {
    key: "unauthenticated",
    label: "Unauthenticated Visitor",
    role: null,
    persona: null,
    expectedNavVisible: false,
    expectedDirectOutcome: "redirect_login",
    expectedQuarantineStatus: 401,
    spoofLocalStorage: true,
  },
  {
    key: "investor",
    label: "Investor",
    role: "MEMBER",
    persona: "INVESTOR",
    email: "investor@capital.in",
    displayName: "Priya Investor",
    expectedNavVisible: false,
    expectedDirectOutcome: "access_denied",
    expectedQuarantineStatus: 403,
  },
  {
    key: "business_owner",
    label: "Business Owner",
    role: "MEMBER",
    persona: "BUSINESS_OWNER",
    email: "director@enterprise.in",
    displayName: "Rohan Business Owner",
    expectedNavVisible: false,
    expectedDirectOutcome: "access_denied",
    expectedQuarantineStatus: 403,
  },
  {
    key: "analyst_researcher",
    label: "Analyst / Researcher",
    role: "MEMBER",
    persona: "ANALYST_RESEARCHER",
    email: "analyst@policy.org",
    displayName: "Asha Analyst",
    expectedNavVisible: false,
    expectedDirectOutcome: "access_denied",
    expectedQuarantineStatus: 403,
  },
  {
    key: "general_public",
    label: "General Public",
    role: "VIEWER",
    persona: "GENERAL_PUBLIC",
    email: "citizen@civic.org",
    displayName: "Meera Citizen",
    expectedNavVisible: false,
    expectedDirectOutcome: "access_denied",
    expectedQuarantineStatus: 403,
  },
  {
    key: "member",
    label: "MEMBER (admin-like email)",
    role: "MEMBER",
    persona: "ANALYST_RESEARCHER",
    email: "admin@seance.internal",
    displayName: "Admin Named Member",
    expectedNavVisible: false,
    expectedDirectOutcome: "access_denied",
    expectedQuarantineStatus: 403,
  },
  {
    key: "viewer",
    label: "VIEWER",
    role: "VIEWER",
    persona: "GENERAL_PUBLIC",
    email: "viewer@seance.internal",
    displayName: "Read Only Viewer",
    expectedNavVisible: false,
    expectedDirectOutcome: "access_denied",
    expectedQuarantineStatus: 403,
  },
  {
    key: "admin",
    label: "ADMIN",
    role: "ADMIN",
    persona: "ANALYST_RESEARCHER",
    email: "ops.admin@seance.internal",
    displayName: "Operations Admin",
    expectedNavVisible: true,
    expectedDirectOutcome: "authorized",
    expectedQuarantineStatus: 200,
  },
  {
    key: "owner",
    label: "OWNER",
    role: "OWNER",
    persona: "INVESTOR",
    email: "org.owner@seance.internal",
    displayName: "Organization Owner",
    expectedNavVisible: true,
    expectedDirectOutcome: "authorized",
    expectedQuarantineStatus: 200,
  },
];

async function createRoleContext(browser, roleCase, viewport = { width: 1440, height: 900 }) {
  const token = roleCase.role
    ? mintSignedDevJwt({
        userId: `usr_pw_${roleCase.key}`,
        tenantId: "tenant_pw_verify",
        email: roleCase.email,
        role: roleCase.role,
        displayName: roleCase.displayName,
      })
    : null;

  const ctx = await browser.newContext({
    viewport,
    colorScheme: "dark",
  });

  await ctx.addInitScript(
    ({ tok, persona, spoof }) => {
      try {
        window.sessionStorage.clear();
        window.localStorage.setItem("seance_theme", "dark");
        if (tok) {
          window.sessionStorage.setItem("seance_session_token", tok);
        }
        if (persona) {
          window.localStorage.setItem("seance_workspace_persona", persona);
        }
        if (spoof) {
          window.localStorage.setItem(
            "auth_user",
            JSON.stringify({ role: "ADMIN", is_admin: true, name: "Spoofed Admin" })
          );
        }
      } catch {}
    },
    { tok: token, persona: roleCase.persona, spoof: Boolean(roleCase.spoofLocalStorage) }
  );

  return { ctx, token };
}

(async () => {
  const report = {
    timestamp: new Date().toISOString(),
    baseUrl: BASE_URL,
    apiUrl: API_URL,
    roleMatrix: {},
    responsive: {},
    edgeCases: {},
    publicLatestBills: {},
    screenshots: [],
    overflows: [],
  };

  const browser = await chromium.launch({
    executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    headless: true,
    args: ["--no-sandbox"],
  });

  try {
    // =========================================================================
    // 1. FULL 9-ROLE MATRIX VERIFICATION (Desktop 1440x900)
    // =========================================================================
    console.log("\n=== 1. Verifying All 9 Roles on Desktop (1440x900) ===");

    for (const rc of ROLE_CASES) {
      console.log(`\n--- Role: ${rc.label} (${rc.key}) ---`);
      const { ctx, token } = await createRoleContext(browser, rc);
      const page = await ctx.newPage();

      // Track ALL operational /api/v1/monitoring/* calls
      const opMonitoringRequests = [];
      page.on("request", (req) => {
        if (isOperationalMonitoringUrl(req.url())) {
          opMonitoringRequests.push({
            method: req.method(),
            url: req.url(),
          });
        }
      });

      // Step A: Visit /latest-bills to inspect TopNavbar navigation across desktop
      await page.goto(`${BASE_URL}/latest-bills`, { waitUntil: "networkidle" });
      await page.waitForTimeout(500);

      // Open Legislation dropdown (TopNavbar uses hover-intent onMouseEnter + click toggle)
      const legBtn = page.locator("header button", { hasText: /^Legislation$/i }).first();
      await legBtn.hover();
      await page.waitForTimeout(250);
      const isExpanded = await legBtn.getAttribute("aria-expanded");
      if (isExpanded !== "true") {
        await legBtn.click();
        await page.waitForTimeout(250);
      }
      const legMenuText = await page.locator('[role="menu"][aria-label="Legislation navigation"]').innerText();
      const legHasLiveIntake = /Live Intake Feed/i.test(legMenuText);
      assert(
        !legHasLiveIntake,
        `Legislation dropdown MUST NOT contain Live Intake Feed for ${rc.key}`
      );
      assert(
        /Bills Directory/i.test(legMenuText) &&
          /Legislative Explorer/i.test(legMenuText) &&
          /Latest Enactments/i.test(legMenuText) &&
          /Upcoming Calendar/i.test(legMenuText),
        `Legislation dropdown missing public legislative links for ${rc.key}`
      );

      if (rc.key === "investor") {
        report.screenshots.push(
          await saveShot(page, "01_desktop_legislation_dropdown_clean_dark.png")
        );
        await setTheme(page, "light");
        report.screenshots.push(
          await saveShot(page, "02_desktop_legislation_dropdown_clean_light.png")
        );
        await setTheme(page, "dark");
      }

      // Close Legislation dropdown
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);

      // Open Account / Secondary Header Menu popover
      const menuBtn = page.locator('button[aria-label="Secondary Header Menu"]').first();
      await menuBtn.click();
      await page.waitForTimeout(300);

      const adminNavCount = await page
        .locator('[data-testid="desktop-admin-nav-section"]')
        .count();
      const popoverText = await page
        .locator('[role="menu"][aria-label="User account and secondary workspace actions"]')
        .innerText();
      const popoverHasLiveIntake = /Live Intake Feed/i.test(popoverText);

      if (rc.expectedNavVisible) {
        assert(
          adminNavCount === 1 && popoverHasLiveIntake,
          `Expected Administration nav with Live Intake Feed for ${rc.key}`
        );
      } else {
        assert(
          adminNavCount === 0 && !popoverHasLiveIntake,
          `Expected ZERO admin nav / Live Intake Feed in popover for ${rc.key}`
        );
      }

      if (rc.key === "member") {
        report.screenshots.push(
          await saveShot(page, "03_desktop_member_profile_menu_no_admin.png")
        );
      }
      if (rc.key === "admin") {
        report.screenshots.push(
          await saveShot(page, "04_desktop_admin_profile_menu_with_live_intake.png")
        );
      }

      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);

      // Verify Command Palette (> Commands)
      const searchBtn = page.locator("#global-search-btn").first();
      await searchBtn.click();
      await page.waitForTimeout(200);
      const cpInput = page.locator('[role="dialog"][aria-label="Command Palette"] input');
      await cpInput.fill("> ");
      await page.waitForTimeout(200);
      const cpText = await page
        .locator('[role="dialog"][aria-label="Command Palette"]')
        .innerText();
      const cpHasLiveIntake = /Open Live Intake Feed/i.test(cpText);
      assert(
        cpHasLiveIntake === rc.expectedNavVisible,
        `CommandPalette visibility mismatch for ${rc.key}: got ${cpHasLiveIntake}, expected ${rc.expectedNavVisible}`
      );
      await page.keyboard.press("Escape");

      // Step B: Direct navigation to /live-discovery (reset operational request counter first!)
      opMonitoringRequests.length = 0;
      const targetUrl =
        rc.key === "unauthenticated"
          ? `${BASE_URL}/live-discovery?role=ADMIN`
          : `${BASE_URL}/live-discovery`;
      await page.goto(targetUrl, { waitUntil: "networkidle" });
      await page.waitForTimeout(700);

      const finalUrl = page.url();
      const bodyText = await page.locator("body").innerText();
      // Snapshot page-initiated operational API calls BEFORE running our manual direct API probe
      const pageOpRequests = [...opMonitoringRequests];

      // Direct API enforcement check from browser context
      const apiProbeStatus = await page.evaluate(
        async ({ apiUrl, tok }) => {
          const headers = tok ? { Authorization: `Bearer ${tok}` } : {};
          const res = await fetch(`${apiUrl}/api/v1/monitoring/quarantine`, { headers });
          return res.status;
        },
        { apiUrl: API_URL, tok: token }
      );
      assert(
        apiProbeStatus === rc.expectedQuarantineStatus,
        `Direct /quarantine API status mismatch for ${rc.key}: got ${apiProbeStatus}, expected ${rc.expectedQuarantineStatus}`
      );

      let domSensitiveHits = [];
      let directPassed = false;

      if (rc.expectedDirectOutcome === "redirect_login") {
        assert(
          finalUrl.includes("/login") && finalUrl.includes("next="),
          `Expected redirect to /login?next=... for unauthenticated, got ${finalUrl}`
        );
        assert(
          pageOpRequests.length === 0,
          `Expected 0 operational monitoring API calls for unauthenticated, got ${JSON.stringify(pageOpRequests)}`
        );
        domSensitiveHits = SENSITIVE_OPERATIONAL_DOM_MARKERS.filter((m) =>
          bodyText.includes(m)
        );
        assert(
          domSensitiveHits.length === 0,
          `Sensitive operational DOM leaked to unauthenticated: ${domSensitiveHits.join(", ")}`
        );
        report.screenshots.push(
          await saveShot(page, "05_desktop_unauth_redirect_to_login.png")
        );
        directPassed = true;
      } else if (rc.expectedDirectOutcome === "access_denied") {
        const deniedVisible = await page
          .locator('[data-testid="live-intake-access-denied"]')
          .isVisible();
        assert(deniedVisible, `Expected Access Denied card for ${rc.key}`);
        assert(
          pageOpRequests.length === 0,
          `Expected 0 operational monitoring API calls for ${rc.key}, got ${JSON.stringify(pageOpRequests)}`
        );
        domSensitiveHits = SENSITIVE_OPERATIONAL_DOM_MARKERS.filter((m) =>
          bodyText.includes(m)
        );
        assert(
          domSensitiveHits.length === 0,
          `Sensitive operational DOM leaked to ${rc.key}: ${domSensitiveHits.join(", ")}`
        );

        if (rc.key === "investor") {
          report.screenshots.push(
            await saveShot(page, "06_desktop_non_admin_access_denied_dark.png")
          );
          await setTheme(page, "light");
          report.screenshots.push(
            await saveShot(page, "07_desktop_non_admin_access_denied_light.png")
          );
          await setTheme(page, "dark");
        }
        directPassed = true;
      } else if (rc.expectedDirectOutcome === "authorized") {
        const bannerVisible = await page
          .locator('[data-testid="live-intake-admin-banner"]')
          .isVisible();
        assert(bannerVisible, `Expected live-intake-admin-banner visible for ${rc.key}`);
        assert(
          new RegExp(`Admin Operational Tool\\s*·\\s*${rc.role}`, "i").test(bodyText),
          `Expected verified role badge ${rc.role} in admin banner`
        );
        assert(
          pageOpRequests.length > 0,
          `Expected real operational monitoring API calls for ${rc.key}`
        );

        if (rc.key === "admin") {
          report.overflows.push(await checkOverflow(page, "admin_live_intake_desktop_1440"));
          report.screenshots.push(
            await saveShot(page, "08_desktop_admin_live_intake_feed_dark.png")
          );
          await setTheme(page, "light");
          report.screenshots.push(
            await saveShot(page, "09_desktop_admin_live_intake_feed_light.png")
          );
          await setTheme(page, "dark");

          // Verify Quarantine Audit Queue opens with real backend quarantine records
          await page.locator('[data-testid="live-intake-quarantine-btn"]').click();
          await page.waitForTimeout(450);
          const qDialogVisible = await page.locator('[role="dialog"]').isVisible();
          assert(qDialogVisible, "Expected Quarantine Audit Queue modal to open for ADMIN");
          report.screenshots.push(
            await saveShot(page, "10_desktop_admin_quarantine_modal.png")
          );
          await page.keyboard.press("Escape");
        } else if (rc.key === "owner") {
          report.screenshots.push(
            await saveShot(page, "11_desktop_owner_live_intake_feed.png")
          );
        }
        directPassed = true;
      }

      report.roleMatrix[rc.key] = {
        label: rc.label,
        role: rc.role || "UNAUTHENTICATED",
        persona: rc.persona || "NONE",
        legislationDropdownHasLiveIntake: legHasLiveIntake,
        adminNavPopoverVisible: adminNavCount === 1 && popoverHasLiveIntake,
        commandPaletteHasLiveIntake: cpHasLiveIntake,
        directUrlFinal: finalUrl,
        directOutcomePassed: directPassed,
        operationalApiCallsCount: pageOpRequests.length,
        sensitiveDomLeaks: domSensitiveHits,
        directQuarantineApiStatus: apiProbeStatus,
      };
      console.log(
        `[PASS] ${rc.label}: nav=${popoverHasLiveIntake}, opCalls=${pageOpRequests.length}, /quarantine=${apiProbeStatus}`
      );

      await ctx.close();
    }

    // =========================================================================
    // 2. RESPONSIVE TABLET (768x1024) & MOBILE (390x844) NAVIGATION
    // =========================================================================
    console.log("\n=== 2. Verifying Tablet (768x1024) & Mobile (390x844) Navigation ===");

    // Tablet 768x1024 as ADMIN
    {
      const adminCase = ROLE_CASES.find((r) => r.key === "admin");
      const { ctx } = await createRoleContext(browser, adminCase, { width: 768, height: 1024 });
      const page = await ctx.newPage();
      await page.goto(`${BASE_URL}/latest-bills`, { waitUntil: "networkidle" });
      await page.waitForTimeout(400);
      report.overflows.push(await checkOverflow(page, "tablet_768_latest_bills"));

      await page.locator('button[aria-label="Open navigation menu"]').click();
      await page.waitForTimeout(300);
      const tabletAdminVisible = await page
        .locator('[data-testid="mobile-admin-nav-section"]')
        .isVisible();
      assert(tabletAdminVisible, "Expected Administration section in tablet drawer for ADMIN");
      report.screenshots.push(await saveShot(page, "12_tablet_admin_drawer_768.png"));
      report.responsive.tabletAdminDrawerVisible = tabletAdminVisible;
      await ctx.close();
    }

    // Mobile 390x844 as MEMBER (no admin section, no Live Intake Feed)
    {
      const memberCase = ROLE_CASES.find((r) => r.key === "member");
      const { ctx } = await createRoleContext(browser, memberCase, { width: 390, height: 844 });
      const page = await ctx.newPage();
      await page.goto(`${BASE_URL}/latest-bills`, { waitUntil: "networkidle" });
      await page.waitForTimeout(400);
      report.overflows.push(await checkOverflow(page, "mobile_390_member"));

      await page.locator('button[aria-label="Open navigation menu"]').click();
      await page.waitForTimeout(300);
      const drawerText = await page.locator('[role="dialog"][aria-label="Mobile navigation"]').innerText();
      const mobileAdminCount = await page
        .locator('[data-testid="mobile-admin-nav-section"]')
        .count();
      assert(
        mobileAdminCount === 0 &&
          !/Live Intake Feed/i.test(drawerText) &&
          !/Legislative Monitoring/i.test(drawerText),
        "Mobile drawer MUST hide Live Intake Feed & Legislative Monitoring for MEMBER"
      );
      report.screenshots.push(
        await saveShot(page, "13_mobile_member_drawer_no_admin_390.png")
      );
      report.responsive.mobileMemberDrawerClean = true;
      await ctx.close();
    }

    // Mobile 390x844 as ADMIN (Administration section visible)
    {
      const adminCase = ROLE_CASES.find((r) => r.key === "admin");
      const { ctx } = await createRoleContext(browser, adminCase, { width: 390, height: 844 });
      const page = await ctx.newPage();
      await page.goto(`${BASE_URL}/latest-bills`, { waitUntil: "networkidle" });
      await page.waitForTimeout(400);
      report.overflows.push(await checkOverflow(page, "mobile_390_admin"));

      await page.locator('button[aria-label="Open navigation menu"]').click();
      await page.waitForTimeout(300);
      const mobileAdminVisible = await page
        .locator('[data-testid="mobile-admin-nav-section"]')
        .isVisible();
      assert(mobileAdminVisible, "Mobile drawer MUST expose Administration section for ADMIN");
      report.screenshots.push(
        await saveShot(page, "14_mobile_admin_drawer_with_live_intake_390.png")
      );
      report.responsive.mobileAdminDrawerVisible = mobileAdminVisible;
      await ctx.close();
    }

    // =========================================================================
    // 3. LOADING STATE (ZERO FLICKER), SESSION EXPIRATION & ACTIVE ROLE CHANGE
    // =========================================================================
    console.log("\n=== 3. Verifying Loading State, Session Expiration & Mid-Session Role Change ===");

    // 3a. Loading state zero flicker (delay /api/v1/auth/me by 1200ms)
    {
      const adminCase = ROLE_CASES.find((r) => r.key === "admin");
      const { ctx } = await createRoleContext(browser, adminCase);
      const page = await ctx.newPage();
      const opCallsDuringLoading = [];
      let releaseAuthMe;
      const authMeHold = new Promise((resolve) => {
        releaseAuthMe = resolve;
      });

      await page.route("**/api/v1/auth/me", async (route) => {
        await authMeHold;
        await route.continue();
      });

      page.on("request", (req) => {
        if (isOperationalMonitoringUrl(req.url())) {
          opCallsDuringLoading.push(req.url());
        }
      });

      await page.goto(`${BASE_URL}/live-discovery`, { waitUntil: "domcontentloaded" });
      await page.locator('[data-testid="live-intake-auth-loading"]').waitFor({ state: "visible" });
      await page.waitForTimeout(300);

      // While auth is pending: zero operational banner, zero operational API calls, zero admin popover links
      const loadingBannerCount = await page
        .locator('[data-testid="live-intake-admin-banner"]')
        .count();
      assert(loadingBannerCount === 0, "Admin banner rendered during loading state!");
      assert(
        opCallsDuringLoading.length === 0,
        `Operational API calls fired while auth loading: ${opCallsDuringLoading.join(", ")}`
      );
      report.screenshots.push(await saveShot(page, "15_loading_state_zero_flicker.png"));

      // Release /auth/me and confirm authorized page loads cleanly afterward
      releaseAuthMe();
      await page.locator('[data-testid="live-intake-admin-banner"]').waitFor({ state: "visible" });
      report.edgeCases.loadingZeroFlickerPassed = true;
      await ctx.close();
    }

    // 3b. Session expiration (401 clears sessionStorage token and redirects to /login?next=/live-discovery)
    {
      const adminCase = ROLE_CASES.find((r) => r.key === "admin");
      const { ctx } = await createRoleContext(browser, adminCase);
      const page = await ctx.newPage();
      let expireSession = false;

      await page.route("**/api/v1/auth/me", async (route) => {
        if (expireSession) {
          await route.fulfill({
            status: 401,
            contentType: "application/json",
            body: JSON.stringify({ error: { code: "TOKEN_EXPIRED", message: "Token expired" } }),
          });
          return;
        }
        await route.continue();
      });

      await page.goto(`${BASE_URL}/live-discovery`, { waitUntil: "networkidle" });
      await page.locator('[data-testid="live-intake-admin-banner"]').waitFor({ state: "visible" });

      // Expire the session and dispatch auth change event
      expireSession = true;
      await page.evaluate(() => {
        window.dispatchEvent(new CustomEvent("seance:auth-changed"));
      });

      await page.waitForURL((u) => u.pathname === "/login", { timeout: 8000 });
      const tokenAfterExpiry = await page.evaluate(() =>
        window.sessionStorage.getItem("seance_session_token")
      );
      assert(tokenAfterExpiry === null, "Expected sessionStorage token to be cleared on expiry!");
      assert(
        page.url().includes("next=/live-discovery") ||
          page.url().includes("next=%2Flive-discovery"),
        `Expected login redirect to preserve next=/live-discovery, got ${page.url()}`
      );
      report.edgeCases.sessionExpirationPassed = {
        redirectedUrl: page.url(),
        tokenCleared: tokenAfterExpiry === null,
      };
      await ctx.close();
    }

    // 3c. Role change during an active session (ADMIN -> MEMBER -> immediate Access Denied)
    {
      const adminCase = ROLE_CASES.find((r) => r.key === "admin");
      const { ctx } = await createRoleContext(browser, adminCase);
      const page = await ctx.newPage();
      let downgradeToMember = false;

      await page.route("**/api/v1/auth/me", async (route) => {
        if (downgradeToMember) {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              user_id: "usr_pw_admin",
              email: "ops.admin@seance.internal",
              display_name: "Operations Admin",
              role: "MEMBER",
              roles: ["MEMBER"],
              tenant_id: "tenant_pw_verify",
              is_authenticated: true,
              auth_mode: "verified_jwt",
              is_owner: false,
              is_admin: false,
              is_member: true,
              is_viewer: false,
            }),
          });
          return;
        }
        await route.continue();
      });

      await page.goto(`${BASE_URL}/live-discovery`, { waitUntil: "networkidle" });
      await page.locator('[data-testid="live-intake-admin-banner"]').waitFor({ state: "visible" });

      // Simulate backend role downgrade + focus re-verification
      downgradeToMember = true;
      await page.evaluate(() => {
        window.dispatchEvent(new Event("focus"));
      });

      await page.locator('[data-testid="live-intake-access-denied"]').waitFor({
        state: "visible",
        timeout: 8000,
      });
      const bannerGone =
        (await page.locator('[data-testid="live-intake-admin-banner"]').count()) === 0;
      assert(bannerGone, "Operational admin banner stayed in DOM after role downgrade!");
      report.screenshots.push(
        await saveShot(page, "16_role_downgrade_active_session_denied.png")
      );
      report.edgeCases.roleChangeMidSessionPassed = true;
      await ctx.close();
    }

    // =========================================================================
    // 4. PUBLIC /latest-bills ACCESSIBILITY & SANITIZATION CHECK
    // =========================================================================
    console.log("\n=== 4. Verifying Public /latest-bills Accessibility & Sanitization ===");
    {
      const unauthCase = ROLE_CASES.find((r) => r.key === "unauthenticated");
      const { ctx } = await createRoleContext(browser, unauthCase);
      const page = await ctx.newPage();
      const opCalls = [];
      let latestBillsPayload = null;

      page.on("request", (req) => {
        if (isOperationalMonitoringUrl(req.url())) {
          opCalls.push(req.url());
        }
      });
      page.on("response", async (res) => {
        if (res.url().includes("/api/v1/monitoring/latest-bills") && res.status() === 200) {
          try {
            latestBillsPayload = await res.json();
          } catch {}
        }
      });

      await page.goto(`${BASE_URL}/latest-bills`, { waitUntil: "networkidle" });
      await page.waitForTimeout(500);

      assert(opCalls.length === 0, `Public /latest-bills triggered admin calls: ${opCalls.join(", ")}`);
      assert(
        latestBillsPayload && Array.isArray(latestBillsPayload.items) && latestBillsPayload.items.length > 0,
        "Expected public /latest-bills to return real legislative items"
      );

      const payloadJson = JSON.stringify(latestBillsPayload);
      for (const forbiddenKey of [
        "quarantined_count",
        "documents_quarantined",
        "failed_count",
        "operational_detail",
        "error_summary",
        "tls_verified",
      ]) {
        assert(
          !payloadJson.includes(`"${forbiddenKey}"`),
          `Sensitive field "${forbiddenKey}" leaked in public /latest-bills response!`
        );
      }

      report.screenshots.push(
        await saveShot(page, "17_public_latest_bills_accessible.png")
      );
      report.publicLatestBills = {
        accessibleUnauthenticated: true,
        itemsReturned: latestBillsPayload.items.length,
        totalRecords: latestBillsPayload.total,
        adminCallsTriggered: opCalls.length,
        sanitizedFieldsVerified: true,
      };
      await ctx.close();
    }

    fs.writeFileSync(REPORT_JSON_PATH, JSON.stringify(report, null, 2), "utf-8");
    console.log(`\nALL PLAYWRIGHT VERIFICATIONS PASSED! Report saved to ${REPORT_JSON_PATH}`);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error("PLAYWRIGHT VALIDATION FAILED:", err);
  process.exit(1);
});
