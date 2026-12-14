/**
 * scripts/browser_audit_task_1_20b_c.js
 * =====================================
 * Task 1.20B-C — Live Browser Legislative Intelligence Quality & Stakeholder UX Audit.
 *
 * Usage:
 *   node scripts/browser_audit_task_1_20b_c.js --phase=before
 *   node scripts/browser_audit_task_1_20b_c.js --phase=after
 *
 * Audits the running Seance app across all 4 stakeholder personas (Investor,
 * Business Owner, Analyst / Researcher, General Public), representative Central
 * and State bills (Bill, Amendment Bill, Constitutional Amendment Bill, Ordinance,
 * Gazette-Notified Enactment, and regional-script State Bill), desktop (1440x900)
 * and mobile (375x812), plus search, filters, sorting, timeline, sources, and
 * cross-route navigation.
 */

const fs = require("fs");
const path = require("path");
const { chromium } = require(path.resolve(
  __dirname,
  "../frontend/node_modules/playwright-core"
));

const BASE_URL = process.env.SEANCE_BASE_URL || "http://localhost:3000";
const API_BASE = process.env.SEANCE_API_URL || "http://127.0.0.1:8000";
const phaseArg = process.argv.find((a) => a.startsWith("--phase="));
const PHASE = phaseArg ? phaseArg.split("=")[1] : "after";
const OUT_DIR = path.resolve(
  __dirname,
  "../docs/screenshots/task_1_20b_c",
  PHASE
);

fs.mkdirSync(OUT_DIR, { recursive: true });

async function waitForServer(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 750));
  }
  throw new Error(`Server did not become ready at ${url} within ${timeoutMs}ms`);
}

async function waitForLatestResponse(page, actionFn) {
  const respPromise = page.waitForResponse(
    (r) =>
      r.url().includes("/api/v1/monitoring/latest-bills") && r.status() === 200,
    { timeout: 60000 }
  );
  await actionFn();
  await respPromise;
  await page.waitForTimeout(300);
}

async function waitForDrawerDossier(page) {
  await page.waitForSelector('[data-testid="bill-detail-drawer"]', {
    timeout: 15000,
  });
  await page
    .waitForFunction(
      () =>
        document.querySelectorAll(
          '[data-testid="bill-detail-drawer"] [aria-busy="true"]'
        ).length === 0,
      { timeout: 25000 }
    )
    .catch(() => {});
  await page.waitForTimeout(350);
}

async function closeDrawer(page) {
  const btn = page.locator('button[aria-label="Close bill detail drawer"]');
  if ((await btn.count()) > 0) {
    await btn.click();
    await page.waitForTimeout(250);
  }
}

async function searchAndOpenBill(page, query, expectedTitleFragment) {
  const searchInput = page.locator(
    'input[aria-label="Search latest legislative bills"]'
  );
  await waitForLatestResponse(page, async () => {
    await searchInput.fill(query);
  });
  const cardBtn = page
    .locator('[data-testid="latest-development-card"] h2 button')
    .filter({ hasText: expectedTitleFragment })
    .first();
  await cardBtn.waitFor({ state: "visible", timeout: 15000 });
  await cardBtn.click();
  await waitForDrawerDossier(page);
}

async function resetSearch(page) {
  const resetBtn = page.getByRole("button", { name: /Reset filters/i }).first();
  if ((await resetBtn.count()) > 0 && (await resetBtn.isVisible())) {
    await waitForLatestResponse(page, async () => {
      await resetBtn.click();
    });
  } else {
    const searchInput = page.locator(
      'input[aria-label="Search latest legislative bills"]'
    );
    const val = await searchInput.inputValue();
    if (val) {
      await waitForLatestResponse(page, async () => {
        await searchInput.fill("");
      });
    }
  }
}

async function saveShot(page, name) {
  const filePath = path.join(OUT_DIR, name);
  await page.screenshot({ path: filePath, fullPage: false });
  const stat = fs.statSync(filePath);
  return { name, size: stat.size };
}

async function inspectDrawerText(page) {
  return await page.evaluate(() => {
    const drawer = document.querySelector('[data-testid="bill-detail-drawer"]');
    if (!drawer) return { text: "", html: "" };
    return {
      text: drawer.innerText || "",
      hasBusySkeleton:
        drawer.querySelectorAll('[aria-busy="true"]').length > 0,
      hasAdminTechDiag: !!document.querySelector(
        '[data-testid="admin-technical-diagnostics"]'
      ),
    };
  });
}

(async () => {
  console.log(`\n=== TASK 1.20B-C LIVE AUDIT (phase=${PHASE}) ===`);
  await waitForServer(`${API_BASE}/health`);
  await waitForServer(`${BASE_URL}/latest-bills`);

  const report = {
    phase: PHASE,
    timestamp: new Date().toISOString(),
    baseUrl: BASE_URL,
    personasAudited: [],
    scenarios: {},
    defectsObserved: [],
    firewallChecks: {},
    overflows: [],
    consoleErrors: [],
    pageErrors: [],
    screenshots: [],
  };

  const browser = await chromium.launch({
    executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    headless: true,
    args: ["--no-sandbox"],
  });

  try {
    // ------------------------------------------------------------------
    // DESKTOP AUDIT (1440x900, Dark Theme)
    // ------------------------------------------------------------------
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: "dark",
    });
    await context.addInitScript(() => {
      window.localStorage.setItem("seance_theme", "dark");
    });

    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const url = page.url();
        if (url.includes("/latest-bills") || url.includes("/live-discovery")) {
          report.consoleErrors.push(msg.text());
        }
      }
    });
    page.on("pageerror", (err) => {
      report.pageErrors.push(err.message);
    });

    await page.goto(`${BASE_URL}/latest-bills`, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector('[data-testid="latest-development-card"]', {
      timeout: 60000,
    });
    await page.waitForTimeout(500);

    // Check main feed text for raw snake_case 'vidhan_sabha', instrument type visibility, etc.
    const feedAudit = await page.evaluate(() => {
      const main = document.body.innerText || "";
      const cards = Array.from(
        document.querySelectorAll('[data-testid="latest-development-card"]')
      );
      const firstFiveText = cards
        .slice(0, 5)
        .map((c) => c.innerText)
        .join("\n---\n");
      return {
        cardCount: cards.length,
        hasRawVidhanSabha: /\bvidhan_sabha\b/i.test(main),
        hasInstrumentBadge:
          document.querySelectorAll('[data-testid="instrument-type-label"]')
            .length > 0,
        hasLegalForceBadge:
          document.querySelectorAll('[data-testid="legal-force-label"]')
            .length > 0,
        hasOtherUnclassifiedText: /Other\s*\/\s*Unclassified/i.test(main),
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        firstFivePreview: firstFiveText.slice(0, 700),
      };
    });
    report.scenarios.mainFeed = feedAudit;
    report.overflows.push({
      label: "desktop_1440_main_feed",
      scrollWidth: feedAudit.scrollWidth,
      innerWidth: feedAudit.innerWidth,
      pass: feedAudit.scrollWidth <= feedAudit.innerWidth,
    });
    if (feedAudit.hasRawVidhanSabha) {
      report.defectsObserved.push(
        "MAIN_FEED: Raw snake_case 'vidhan_sabha' rendered verbatim on State bill cards."
      );
    }
    if (!feedAudit.hasInstrumentBadge) {
      report.defectsObserved.push(
        "MAIN_FEED: Legislative instrument type (Bill / Amendment Bill / Constitutional Amendment / Ordinance / Act) not surfaced clearly on cards."
      );
    }

    report.screenshots.push(
      await saveShot(page, "01_desktop_feed_overview.png")
    );

    // ------------------------------------------------------------------
    // PERSONA 1: INVESTOR — Central Taxation Amendment Bill
    // ------------------------------------------------------------------
    const personaTabs = page.locator(
      '[data-testid="latest-persona-selector"] [role="tab"]'
    );
    await personaTabs.filter({ hasText: "Investor" }).first().click();
    await page.waitForTimeout(250);
    const investorHint = await page
      .locator('[data-testid="latest-persona-hint"]')
      .innerText();
    report.personasAudited.push({
      persona: "INVESTOR",
      hint: investorHint,
      adminDiagVisible:
        (await page.locator('[data-testid="admin-technical-diagnostics"]').count()) > 0,
    });

    await searchAndOpenBill(
      page,
      "Taxation and Other Laws",
      "The Taxation and Other Laws (Amendment) Bill, 2026"
    );
    const invOverview = await inspectDrawerText(page);
    report.screenshots.push(
      await saveShot(page, "02_investor_central_taxation_overview.png")
    );

    // Check Timeline tab on Central Taxation Bill
    await page
      .locator('[data-testid="bill-detail-drawer"] [role="tab"]')
      .filter({ hasText: "Legislative Timeline" })
      .click();
    await page.waitForTimeout(350);
    const invTimeline = await inspectDrawerText(page);
    report.screenshots.push(
      await saveShot(page, "03_investor_central_taxation_timeline.png")
    );

    // Check Provenance tab on Central Taxation Bill
    await page
      .locator('[data-testid="bill-detail-drawer"] [role="tab"]')
      .filter({ hasText: "Sources & Provenance" })
      .click();
    await page.waitForTimeout(300);
    const invProv = await inspectDrawerText(page);
    report.screenshots.push(
      await saveShot(page, "04_investor_central_taxation_provenance.png")
    );

    report.scenarios.investorCentralTaxation = {
      hasBusySkeleton: invOverview.hasBusySkeleton,
      hasEconomicContextBlock: /Economic\s*&\s*societal context/i.test(
        invOverview.text
      ),
      mentionsHorizonOrEventStudy: /T-1|T0|T\+1|T\+3|T\+5|horizon/i.test(
        invOverview.text
      ),
      mentionsAnticipationDistinction:
        /anticipation|media discussion|speculation|not proof of/i.test(
          invOverview.text
        ),
      mentionsNoTradingAdvice:
        /Buy|Sell|Hold|investment advice|not guaranteed|no guaranteed/i.test(
          invOverview.text
        ),
      mentionsInstrumentType:
        /Amendment Bill|Constitutional Amendment|Ordinance/i.test(
          invOverview.text
        ),
      timelineHasPipelineNoise:
        /Update Detected \(NEW_BILL\)|Field 'status' updated from 'passed' to 'Passed'|central_prs/i.test(
          invTimeline.text
        ),
      hasVersionOrChangeSection: /Change|Version|Tracking History/i.test(
        invTimeline.text
      ),
      provenanceHasPdfLink: /Official Bill Text|PDF/i.test(invProv.text),
    };
    if (!report.scenarios.investorCentralTaxation.hasEconomicContextBlock) {
      report.defectsObserved.push(
        "CENTRAL_DRAWER: 'Economic & societal context' missing (field name mismatch why_could_it_matter_economically)."
      );
    }
    if (report.scenarios.investorCentralTaxation.timelineHasPipelineNoise) {
      report.defectsObserved.push(
        "TIMELINE: Internal pipeline artifacts ('Update Detected (NEW_BILL)', case-only status diff, raw 'central_prs') mixed into official legislative timeline."
      );
    }
    if (!report.scenarios.investorCentralTaxation.mentionsAnticipationDistinction) {
      report.defectsObserved.push(
        "INVESTOR_DRAWER: Missing explicit distinction between official legislative milestones and pre-legislative media discussion/anticipation."
      );
    }

    await closeDrawer(page);
    await resetSearch(page);

    // ------------------------------------------------------------------
    // PERSONA 2: BUSINESS OWNER — Telangana Gazette-Notified & Kerala Published Bills
    // ------------------------------------------------------------------
    await personaTabs.filter({ hasText: "Business" }).first().click();
    await page.waitForTimeout(250);
    const bizHint = await page
      .locator('[data-testid="latest-persona-hint"]')
      .innerText();
    report.personasAudited.push({
      persona: "BUSINESS_OWNER",
      hint: bizHint,
      adminDiagVisible:
        (await page.locator('[data-testid="admin-technical-diagnostics"]').count()) > 0,
    });

    await searchAndOpenBill(
      page,
      "Praja Viswasam",
      "The Telangana Praja Viswasam (Amendment of Provisions) Bill, 2026"
    );
    const bizOverview = await inspectDrawerText(page);
    report.screenshots.push(
      await saveShot(page, "05_business_telangana_gazetted_overview.png")
    );

    await page
      .locator('[data-testid="bill-detail-drawer"] [role="tab"]')
      .filter({ hasText: "Legislative Timeline" })
      .click();
    await page.waitForTimeout(350);
    const bizTimeline = await inspectDrawerText(page);
    report.screenshots.push(
      await saveShot(page, "06_business_telangana_gazetted_timeline.png")
    );

    report.scenarios.businessOwnerTelangana = {
      enforcesStateFirewall:
        /Qualitative Intelligence Only/i.test(bizOverview.text) &&
        /never generated for State bills/i.test(bizOverview.text),
      hasRawVidhanSabha: /\bvidhan_sabha\b/i.test(
        bizOverview.text + " " + bizTimeline.text
      ),
      hasUnsupportedBoilerplateCompliance:
        /Direct enterprise adaptation required for statutory filings, supervisory inspections/i.test(
          bizOverview.text
        ),
      distinguishesGazettedLaw: /Gazette Notified|Enacted|Act/i.test(
        bizOverview.text
      ),
      timelineHasGazetteDate: /17 Oct 2026/i.test(bizTimeline.text),
      timelineHasPassageDate: /12 Sept? 2026/i.test(bizTimeline.text),
      timelineHasPipelineNoise:
        /Update Detected \(NEW_BILL\)|state_telangana|telangana_assembly/i.test(
          bizTimeline.text
        ),
    };
    if (report.scenarios.businessOwnerTelangana.hasRawVidhanSabha) {
      report.defectsObserved.push(
        "STATE_DRAWER: Raw 'vidhan_sabha' leaked in Telangana header or timeline."
      );
    }
    if (
      report.scenarios.businessOwnerTelangana.hasUnsupportedBoilerplateCompliance
    ) {
      report.defectsObserved.push(
        "BUSINESS_OWNER_VIEW: Unsupported generic compliance boilerplate shown despite 0 extracted statutory obligations."
      );
    }
    if (report.scenarios.businessOwnerTelangana.timelineHasPipelineNoise) {
      report.defectsObserved.push(
        "STATE_TIMELINE: Raw monitoring noise ('Update Detected (NEW_BILL)', 'state_telangana') shown in Telangana timeline."
      );
    }

    await closeDrawer(page);
    await resetSearch(page);

    // Also inspect Kerala published bill (proposal, not yet passed!)
    await searchAndOpenBill(
      page,
      "Shops and Commercial Establishments",
      "The Kerala Shops and Commercial Establishments (Amendment) Bill, 2026"
    );
    const keralaOverview = await inspectDrawerText(page);
    report.screenshots.push(
      await saveShot(page, "07_business_kerala_published_overview.png")
    );
    report.scenarios.businessOwnerKeralaPublished = {
      enforcesStateFirewall: /Qualitative Intelligence Only/i.test(
        keralaOverview.text
      ),
      clearlyMarksProposalNotLaw:
        /not yet law|proposal|published bill|not yet enacted/i.test(
          keralaOverview.text
        ),
      falselyCallsEnacted: /Enacted rules/i.test(keralaOverview.text),
    };
    await closeDrawer(page);
    await resetSearch(page);

    // ------------------------------------------------------------------
    // PERSONA 3: ANALYST / RESEARCHER — Central Ordinance + Karnataka Kannada Bill
    // ------------------------------------------------------------------
    await personaTabs.filter({ hasText: "Analyst" }).first().click();
    await page.waitForTimeout(250);
    const analystHint = await page
      .locator('[data-testid="latest-persona-hint"]')
      .innerText();
    report.personasAudited.push({
      persona: "ANALYST_RESEARCHER",
      hint: analystHint,
      adminDiagVisible:
        (await page.locator('[data-testid="admin-technical-diagnostics"]').count()) > 0,
    });

    // Check Central Ordinance (Executive Ordinance vs regular Bill)
    await searchAndOpenBill(
      page,
      "Income-tax (Amendment) Ordinance",
      "The Income-tax (Amendment) Ordinance, 2026"
    );
    const ordOverview = await inspectDrawerText(page);
    report.screenshots.push(
      await saveShot(page, "08_analyst_central_ordinance_overview.png")
    );
    await page
      .locator('[data-testid="bill-detail-drawer"] [role="tab"]')
      .filter({ hasText: "Legislative Timeline" })
      .click();
    await page.waitForTimeout(300);
    const ordTimeline = await inspectDrawerText(page);
    report.screenshots.push(
      await saveShot(page, "09_analyst_central_ordinance_timeline.png")
    );
    report.scenarios.analystCentralOrdinance = {
      identifiesAsOrdinance:
        /Ordinance in Force|Executive Ordinance|Promulgated/i.test(
          ordOverview.text + " " + ordTimeline.text
        ),
      timelineHandlesOrdinance:
        /Promulgated|Ordinance in Force|Parliamentary Replacement/i.test(
          ordTimeline.text
        ),
    };
    await closeDrawer(page);
    await resetSearch(page);

    // Check Karnataka Kannada-script Bill ("Other / Unclassified" leak check!)
    await searchAndOpenBill(page, "Bill No. 01 of 2026", "2026");
    const kaOverview = await inspectDrawerText(page);
    report.screenshots.push(
      await saveShot(page, "10_analyst_karnataka_kannada_overview.png")
    );
    report.scenarios.analystKarnatakaKannada = {
      leaksOtherUnclassified: /Other\s*\/\s*Unclassified/i.test(kaOverview.text),
      acknowledgesKannadaScript: /Kannada/i.test(kaOverview.text),
      enforcesStateFirewall: /Qualitative Intelligence Only/i.test(
        kaOverview.text
      ),
    };
    if (report.scenarios.analystKarnatakaKannada.leaksOtherUnclassified) {
      report.defectsObserved.push(
        "KARNATAKA_DRAWER: Raw database token 'Other / Unclassified' leaked into plain-language/stakeholder prose."
      );
    }
    await closeDrawer(page);
    await resetSearch(page);

    // ------------------------------------------------------------------
    // PERSONA 4: GENERAL PUBLIC — Pending Central Constitutional Amendment Bill
    // ------------------------------------------------------------------
    await personaTabs.filter({ hasText: "Public" }).first().click();
    await page.waitForTimeout(250);
    const publicHint = await page
      .locator('[data-testid="latest-persona-hint"]')
      .innerText();
    report.personasAudited.push({
      persona: "GENERAL_PUBLIC",
      hint: publicHint,
      adminDiagVisible:
        (await page.locator('[data-testid="admin-technical-diagnostics"]').count()) > 0,
    });

    await searchAndOpenBill(
      page,
      "132nd Amendment",
      "The Constitution (132nd Amendment) Bill, 2026"
    );
    const pubOverview = await inspectDrawerText(page);
    report.screenshots.push(
      await saveShot(page, "11_public_central_const_amendment_overview.png")
    );
    report.scenarios.publicCentralPending = {
      falselySaysEnactedRules: /Enacted rules/i.test(pubOverview.text),
      clearlyStatesProposalNotLaw:
        /Proposal|Not yet law|still a proposal|has not become law/i.test(
          pubOverview.text
        ),
      identifiesConstitutionalAmendment: /Constitutional Amendment/i.test(
        pubOverview.text
      ),
      mentionsJointDelimitationPackage: /joint|package|three/i.test(
        pubOverview.text
      ),
    };
    if (report.scenarios.publicCentralPending.falselySaysEnactedRules) {
      report.defectsObserved.push(
        "GENERAL_PUBLIC_VIEW: Pending Constitutional Amendment Bill falsely described as 'Enacted rules'!"
      );
    }
    await closeDrawer(page);
    await resetSearch(page);

    // ------------------------------------------------------------------
    // USABILITY: Jurisdiction filter, Status filter, Sort, Sources disclosure, Navigation
    // ------------------------------------------------------------------
    await waitForLatestResponse(page, async () => {
      await page
        .getByRole("tab", { name: /Central Parliament/i })
        .first()
        .click();
    });
    const centralCount = await page
      .locator('[data-testid="latest-development-card"]')
      .count();

    await waitForLatestResponse(page, async () => {
      await page
        .getByRole("tab", { name: /State Assemblies/i })
        .first()
        .click();
    });
    const statePage1Count = await page
      .locator('[data-testid="latest-development-card"]')
      .count();

    await waitForLatestResponse(page, async () => {
      await page.getByRole("tab", { name: /All Legislation/i }).first().click();
    });

    // Status filter + Sort
    const statusSelect = page.locator("#latest-bills-status-quick");
    await waitForLatestResponse(page, async () => {
      await statusSelect.selectOption("notified");
    });
    const notifiedCount = await page
      .locator('[data-testid="latest-development-card"]')
      .count();

    const sortSelect = page.locator("#latest-bills-sort");
    await waitForLatestResponse(page, async () => {
      await sortSelect.selectOption("title:asc");
    });
    const firstSortedNotified = await page
      .locator('[data-testid="latest-development-card"] h2 button')
      .first()
      .innerText();

    await resetSearch(page);

    // Sources & coverage disclosure
    await page.locator('[data-testid="toggle-source-coverage-btn"]').click();
    await page.waitForTimeout(350);
    const sourcesDisclosureText = await page
      .locator('[aria-label="Official source verification and coverage limitations"]')
      .innerText();
    report.screenshots.push(
      await saveShot(page, "12_desktop_sources_disclosure.png")
    );
    await page.locator('[data-testid="toggle-source-coverage-btn"]').click();
    await page.waitForTimeout(250);

    report.scenarios.usabilityControls = {
      centralCount,
      statePage1Count,
      notifiedCount,
      firstSortedNotified,
      sourcesDisclosureHasCoverageLimits:
        /Coverage Limitations/i.test(sourcesDisclosureText) &&
        /19 additional Indian States/i.test(sourcesDisclosureText),
      sourcesDisclosureHidesAdminTelemetry:
        !/Administrator Technical Telemetry/i.test(sourcesDisclosureText),
    };

    // Navigation to Full Bill Dossier (/bills/[billId])
    const dossierLink = page
      .locator('[data-testid="latest-development-card"] a')
      .filter({ hasText: /Full Dossier/i })
      .first();
    const dossierHref = await dossierLink.getAttribute("href");
    await Promise.all([
      page.waitForURL(/\/bills\//, { timeout: 25000 }),
      dossierLink.click(),
    ]);
    await page.waitForSelector("h1", { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(600);
    const dossierPageLoaded = await page.evaluate(() => {
      const text = document.body.innerText || "";
      const h1 = document.querySelector("h1");
      return {
        url: window.location.pathname,
        hasHeading: Boolean(h1 && h1.innerText.trim().length > 0),
        headingText: h1 ? h1.innerText.trim() : "",
        textLen: text.length,
        hasTradingAdvice:
          /\b(Strong Buy|Buy Rating|Sell Rating|Target Price)\b/i.test(text),
      };
    });
    report.scenarios.fullDossierNavigation = {
      href: dossierHref,
      ...dossierPageLoaded,
    };

    await context.close();

    // ------------------------------------------------------------------
    // MOBILE AUDIT (375x812, Dark Theme) — Feed + Drawer + Persona Switch
    // ------------------------------------------------------------------
    const mobileCtx = await browser.newContext({
      viewport: { width: 375, height: 812 },
      colorScheme: "dark",
    });
    await mobileCtx.addInitScript(() => {
      window.localStorage.setItem("seance_theme", "dark");
    });
    const mPage = await mobileCtx.newPage();
    mPage.on("pageerror", (err) => report.pageErrors.push(`mobile: ${err.message}`));

    await mPage.goto(`${BASE_URL}/latest-bills`, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await mPage.waitForSelector('[data-testid="latest-development-card"]', {
      timeout: 60000,
    });
    await mPage.waitForTimeout(400);

    const mobileFeedMetrics = await mPage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    report.overflows.push({
      label: "mobile_375_feed",
      ...mobileFeedMetrics,
      pass: mobileFeedMetrics.scrollWidth <= mobileFeedMetrics.innerWidth,
    });
    report.screenshots.push(
      await saveShot(mPage, "13_mobile_375_feed.png")
    );

    // Switch persona on mobile to General Public & open first bill drawer
    await mPage
      .locator('[data-testid="latest-persona-selector"] [role="tab"]')
      .filter({ hasText: "Public" })
      .first()
      .click();
    await mPage.waitForTimeout(250);
    await mPage
      .locator('[data-testid="latest-development-card"] [data-testid="inspect-bill-btn"]')
      .first()
      .click();
    await waitForDrawerDossier(mPage);

    const mobileDrawerMetrics = await mPage.evaluate(() => {
      const tabs = Array.from(
        document.querySelectorAll('[data-testid="bill-detail-drawer"] [role="tab"]')
      );
      const allTabsFitInViewport = tabs.every((t) => {
        const r = t.getBoundingClientRect();
        return r.left >= 0 && r.right <= window.innerWidth + 1;
      });
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        allTabsFitInViewport,
        tabCount: tabs.length,
      };
    });
    report.scenarios.mobileDrawerTabs = {
      allTabsFitInViewport: mobileDrawerMetrics.allTabsFitInViewport,
      tabCount: mobileDrawerMetrics.tabCount,
    };
    report.overflows.push({
      label: "mobile_375_drawer",
      ...mobileDrawerMetrics,
      pass: mobileDrawerMetrics.scrollWidth <= mobileDrawerMetrics.innerWidth,
    });
    report.screenshots.push(
      await saveShot(mPage, "14_mobile_375_drawer_public.png")
    );

    await mobileCtx.close();

    // ------------------------------------------------------------------
    // AGGREGATE FIREWALL SUMMARY
    // ------------------------------------------------------------------
    report.firewallChecks = {
      personaNeverEscalatesAuth: report.personasAudited.every(
        (p) => !p.adminDiagVisible
      ),
      stateFirewallPreserved:
        report.scenarios.businessOwnerTelangana.enforcesStateFirewall &&
        report.scenarios.businessOwnerKeralaPublished.enforcesStateFirewall &&
        report.scenarios.analystKarnatakaKannada.enforcesStateFirewall,
      noTradingAdviceOnDossier: !dossierPageLoaded.hasTradingAdvice,
      zeroConsoleErrorsOnLatestBills: report.consoleErrors.length === 0,
      zeroPageErrors: report.pageErrors.length === 0,
      allOverflowsZero: report.overflows.every((o) => o.pass),
    };

    const reportPath = path.join(OUT_DIR, "audit_report.json");
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf-8");

    console.log("Audit Summary:", JSON.stringify({
      phase: report.phase,
      defectsCount: report.defectsObserved.length,
      defectsObserved: report.defectsObserved,
      firewallChecks: report.firewallChecks,
      scenarios: report.scenarios,
    }, null, 2));
    console.log(`Saved report to ${reportPath}`);
  } finally {
    await browser.close();
  }
})();
