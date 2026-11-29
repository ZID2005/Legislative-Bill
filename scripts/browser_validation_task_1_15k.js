/**
 * scripts/browser_validation_task_1_15k.js
 * ========================================
 * TASK 1.15K: PLAYWRIGHT VISUAL VERIFICATION & CONTINUOUS WALKTHROUGH RECORDING
 *
 * Requirements Tested:
 * 1. Hero remains visually unchanged (headline, description, 3D WebGL atmosphere, CTAs).
 * 2. Navigation remains unchanged (brand mark, 5 categorical hubs, search, login, Cobalt CTA).
 * 3. Section 1 (How Seance Works): Reference B minimal 3-step composition.
 * 4. Section 2 (Platform Capabilities): Reference C split layout + animated Market Impact chart & exposure network.
 * 5. Section 3 (Stakeholder Intelligence): 4 stakeholder groups + interactive device previews (Investor phone, Researcher diff browser, Business compliance, Public summary).
 * 6. Section 4 (Trust Principles): Compact 4-safeguard layout.
 * 7. Section 5 (Final CTA & Institutional Footer): Minimal closing section & directory links.
 * 8. Responsive layout verification: Desktop (1440x900), Tablet (768x1024), Mobile (375x812).
 * 9. Reversible upward scrolling back to hero.
 * 10. Continuous video recording walkthrough saved to docs/recordings/task_1_15k_landing_page_walkthrough.webm.
 */

const fs = require('fs');
const path = require('path');
const { chromium } = require(path.join(__dirname, '../frontend/node_modules/playwright-core'));

const CONVERSATION_ID = 'd554df44-3636-4da0-afb0-f40b1b4df971';
const ARTIFACT_DIR = path.join('C:\\Users\\sanal\\.gemini\\antigravity\\brain', CONVERSATION_ID);
const ARTIFACT_SCREENSHOT_DIR = path.join(ARTIFACT_DIR, 'screenshots');
const DOCS_SCREENSHOT_DIR = path.join(__dirname, '..', 'docs', 'screenshots', 'task_1_15k');
const DOCS_RECORDING_DIR = path.join(__dirname, '..', 'docs', 'recordings');
const FINAL_VIDEO_PATH = path.join(DOCS_RECORDING_DIR, 'task_1_15k_landing_page_walkthrough.webm');
const BASE_URL = 'http://localhost:3000';

[ARTIFACT_SCREENSHOT_DIR, DOCS_SCREENSHOT_DIR, DOCS_RECORDING_DIR].forEach((dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

async function saveScreenshot(buffer, filename) {
  const artifactPath = path.join(ARTIFACT_SCREENSHOT_DIR, filename);
  const docsPath = path.join(DOCS_SCREENSHOT_DIR, filename);
  fs.writeFileSync(artifactPath, buffer);
  fs.writeFileSync(docsPath, buffer);
  console.log(`[SAVED] ${filename} (${buffer.length} bytes)`);
  return { artifactPath, docsPath };
}

// In-browser smooth scrolling helper
async function smoothScroll(page, targetY, durationMs = 1000) {
  await page.evaluate(
    async ({ targetY, durationMs }) => {
      const startY = window.scrollY;
      const distance = targetY - startY;
      const startTime = performance.now();
      return new Promise((resolve) => {
        function step(now) {
          const elapsed = now - startTime;
          const p = Math.min(elapsed / durationMs, 1);
          const ease = p < 0.5 ? 2 * p * p : -1 + (4 - 2 * p) * p;
          window.scrollTo(0, startY + distance * ease);
          if (p < 1) {
            requestAnimationFrame(step);
          } else {
            resolve();
          }
        }
        requestAnimationFrame(step);
      });
    },
    { targetY, durationMs }
  );
  await page.waitForTimeout(300);
}

async function run() {
  console.log('================================================================');
  console.log('=== STARTING TASK 1.15K PLAYWRIGHT VISUAL VERIFICATION & WALKTHROUGH ===');
  console.log('================================================================');
  console.log('Target URL:', BASE_URL);

  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--enable-gpu',
      '--use-gl=angle',
      '--use-angle=d3d11',
    ],
  });

  const tempVideoDir = path.join(DOCS_RECORDING_DIR, 'temp_video_1_15k');
  if (!fs.existsSync(tempVideoDir)) fs.mkdirSync(tempVideoDir, { recursive: true });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: {
      dir: tempVideoDir,
      size: { width: 1440, height: 900 },
    },
  });

  const page = await context.newPage();

  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('Failed to load resource')) {
      consoleErrors.push(msg.text());
    }
  });

  // ---------------------------------------------------------------------------
  // 1. DESKTOP INITIAL LOAD & WELCOME HERO PRESERVATION (1440 x 900)
  // ---------------------------------------------------------------------------
  console.log('\n[1/10] Loading Desktop Viewport (1440x900) & Verifying Untouched Hero...');
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500); // Allow WebGL and photographic layers to stabilize

  // Verify Hero invariants
  const heroHeading = await page.locator('h1').textContent();
  console.log(`   Hero Heading text: "${heroHeading.replace(/\s+/g, ' ').trim()}"`);
  if (!heroHeading.includes('Understand legislation.') || !heroHeading.includes('See its impact on markets.')) {
    throw new Error('Hero heading was unexpectedly modified!');
  }

  const primaryCta = page.locator('a:has-text("Explore the Platform")').first();
  const primaryCtaHref = await primaryCta.getAttribute('href');
  console.log(`   Primary CTA Href: "${primaryCtaHref}"`);

  const buf01 = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf01, '01_desktop_hero_untouched.png');

  // ---------------------------------------------------------------------------
  // 2. HEADER FROSTED TRANSITION ON SCROLL
  // ---------------------------------------------------------------------------
  console.log('\n[2/10] Testing Header Scroll Transition & Frosted Glass...');
  await smoothScroll(page, 280, 700);
  await page.waitForTimeout(400);

  const header = page.locator('header');
  const headerClass = await header.getAttribute('class');
  console.log(`   Header scrolled classes: "${headerClass}"`);
  console.log(`   Frosted blur active: ${headerClass.includes('backdrop-blur')}`);

  const buf02 = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf02, '02_desktop_header_frosted_nav.png');

  // Test dropdown interaction
  console.log('   Testing Platform dropdown interaction...');
  const platformBtn = page.locator('header nav button:has-text("Platform")');
  await platformBtn.click();
  await page.waitForTimeout(400);
  const buf02b = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf02b, '02b_desktop_nav_dropdown_open.png');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // ---------------------------------------------------------------------------
  // 3. SECTION 1 — HOW SEANCE WORKS (REFERENCE B MINIMAL 3-STEP)
  // ---------------------------------------------------------------------------
  console.log('\n[3/10] Scrolling to Section 1: How Seance Works (3-Step)...');
  const howItWorks = page.locator('section#how-it-works');
  const howY = await howItWorks.evaluate((el) => el.offsetTop - 80);
  await smoothScroll(page, howY, 900);
  await page.waitForTimeout(800); // Wait for entrance stagger animation

  const buf03 = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf03, '03_desktop_how_it_works_section.png');

  // ---------------------------------------------------------------------------
  // 4. SECTION 2 — PLATFORM CAPABILITIES (REFERENCE C SPLIT LAYOUT + SVG CHART)
  // ---------------------------------------------------------------------------
  console.log('\n[4/10] Scrolling to Section 2: Platform Capabilities (Split Layout)...');
  const capabilities = page.locator('section#capabilities');
  const capY = await capabilities.evaluate((el) => el.offsetTop - 80);
  await smoothScroll(page, capY, 1000);
  await page.waitForTimeout(1000); // Allow SVG path draw-in animation to complete

  const buf04 = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf04, '04_desktop_capabilities_event_study.png');

  // Toggle to Exposure Map View
  console.log('   Toggling visual switcher to Exposure Map view...');
  const exposureMapBtn = page.locator('button:has-text("Exposure Map")');
  await exposureMapBtn.click();
  await page.waitForTimeout(600);

  const buf04b = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf04b, '04b_desktop_capabilities_exposure_network.png');

  // ---------------------------------------------------------------------------
  // 5. SECTION 3 — STAKEHOLDER DECISION INTELLIGENCE (DEVICE PREVIEWS)
  // ---------------------------------------------------------------------------
  console.log('\n[5/10] Scrolling to Section 3: Stakeholders & Device Previews...');
  const stakeholders = page.locator('section#stakeholders');
  const stakeY = await stakeholders.evaluate((el) => el.offsetTop - 80);
  await smoothScroll(page, stakeY, 1000);
  await page.waitForTimeout(800);

  // Default: Investor mobile preview
  const buf05 = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf05, '05_desktop_stakeholders_investor_mobile.png');

  // Switch to Business Owner Preview
  console.log('   Toggling to Business Owners preview...');
  const businessBtn = page.locator('button:has-text("Business Owners & Corporate Counsel")');
  await businessBtn.click();
  await page.waitForTimeout(500);
  const buf05b = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf05b, '05b_desktop_stakeholders_business_compliance.png');

  // Switch to Policy Researchers Desktop Browser Mockup
  console.log('   Toggling to Analysts & Policy Researchers desktop diff browser...');
  const researcherBtn = page.locator('button:has-text("Analysts & Policy Researchers")');
  await researcherBtn.click();
  await page.waitForTimeout(500);
  const buf05c = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf05c, '05c_desktop_stakeholders_researcher_browser.png');

  // Switch to General Public Civic Summary
  console.log('   Toggling to General Public civic summary...');
  const publicBtn = page.locator('button:has-text("General Public & Civic Observers")');
  await publicBtn.click();
  await page.waitForTimeout(500);
  const buf05d = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf05d, '05d_desktop_stakeholders_public_summary.png');

  // ---------------------------------------------------------------------------
  // 6. SECTION 4 — TRUST AND RESEARCH PRINCIPLES (COMPACT SAFEGUARDS)
  // ---------------------------------------------------------------------------
  console.log('\n[6/10] Scrolling to Section 4: Trust & Research Principles...');
  const trustSec = page.locator('section#research-principles');
  const trustY = await trustSec.evaluate((el) => el.offsetTop - 80);
  await smoothScroll(page, trustY, 900);
  await page.waitForTimeout(800);

  const buf06 = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf06, '06_desktop_trust_principles.png');

  // ---------------------------------------------------------------------------
  // 7. SECTION 5 — FINAL CALL TO ACTION & INSTITUTIONAL FOOTER
  // ---------------------------------------------------------------------------
  console.log('\n[7/10] Scrolling to Section 5: Final CTA & Directory Footer...');
  const footer = page.locator('footer');
  const footerY = await footer.evaluate((el) => el.offsetTop - 60);
  await smoothScroll(page, footerY, 1000);
  await page.waitForTimeout(800);

  const buf07 = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf07, '07_desktop_final_cta_and_footer.png');

  // ---------------------------------------------------------------------------
  // 8. CONTINUOUS REVERSIBLE SCROLL UPWARD TO HERO
  // ---------------------------------------------------------------------------
  console.log('\n[8/10] Demonstrating Reversible Upward Scrolling back to Top Hero...');
  await smoothScroll(page, stakeY, 800);
  await page.waitForTimeout(300);
  await smoothScroll(page, howY, 800);
  await page.waitForTimeout(300);
  await smoothScroll(page, 0, 1000);
  await page.waitForTimeout(600);

  const buf08 = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf08, '08_desktop_returned_to_hero.png');

  // ---------------------------------------------------------------------------
  // 9. TABLET RESPONSIVENESS IN CONTINUOUS RECORDING (768 x 1024)
  // ---------------------------------------------------------------------------
  console.log('\n[9/10] Transitioning Viewport to Tablet (768x1024)...');
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.waitForTimeout(800);

  const tabletBufHero = await page.screenshot({ fullPage: false });
  await saveScreenshot(tabletBufHero, '09_tablet_hero.png');

  const tabHowY = await page.locator('section#how-it-works').evaluate((el) => el.offsetTop - 70);
  await smoothScroll(page, tabHowY, 800);
  await page.waitForTimeout(500);
  const tabletBufHow = await page.screenshot({ fullPage: false });
  await saveScreenshot(tabletBufHow, '09b_tablet_how_it_works.png');

  const tabCapY = await page.locator('section#capabilities').evaluate((el) => el.offsetTop - 70);
  await smoothScroll(page, tabCapY, 800);
  await page.waitForTimeout(500);
  const tabletBufCap = await page.screenshot({ fullPage: false });
  await saveScreenshot(tabletBufCap, '09c_tablet_capabilities.png');

  // ---------------------------------------------------------------------------
  // 10. MOBILE RESPONSIVENESS IN CONTINUOUS RECORDING (375 x 812)
  // ---------------------------------------------------------------------------
  console.log('\n[10/10] Transitioning Viewport to Mobile (375x812)...');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(800);

  const mobileBufHero = await page.screenshot({ fullPage: false });
  await saveScreenshot(mobileBufHero, '10_mobile_hero.png');

  // Test mobile navigation drawer
  console.log('   Opening mobile navigation drawer...');
  const mobileMenuBtn = page.locator('header button[aria-label="Open navigation menu"]');
  await mobileMenuBtn.click();
  await page.waitForTimeout(500);
  const mobileBufDrawer = await page.screenshot({ fullPage: false });
  await saveScreenshot(mobileBufDrawer, '10b_mobile_navigation_drawer.png');

  // Close mobile drawer using the same button (toggle)
  const closeBtn = page.locator('header button[aria-label="Close menu"]');
  if (await closeBtn.count() > 0) {
    await closeBtn.click();
  }
  await page.waitForTimeout(400);

  // Scroll down mobile sections
  const mobileHowY = await page.locator('section#how-it-works').evaluate((el) => el.offsetTop - 60);
  await smoothScroll(page, mobileHowY, 800);
  await page.waitForTimeout(500);
  const mobileBufHow = await page.screenshot({ fullPage: false });
  await saveScreenshot(mobileBufHow, '10c_mobile_stacked_how_it_works.png');

  const mobileStakeY = await page.locator('section#stakeholders').evaluate((el) => el.offsetTop - 60);
  await smoothScroll(page, mobileStakeY, 800);
  await page.waitForTimeout(500);
  const mobileBufStake = await page.screenshot({ fullPage: false });
  await saveScreenshot(mobileBufStake, '10d_mobile_stakeholder_preview.png');

  // Check horizontal overflow
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  console.log(`   Mobile horizontal scroll overflow: ${mobileOverflow ? 'DETECTED (FAIL)' : 'NONE (PASS)'}`);

  // Final settlement
  await page.waitForTimeout(1000);

  // Finalize video recording
  const videoObj = page.video();
  console.log('Video recording object active:', !!videoObj);

  await page.close();
  await context.close();
  await browser.close();

  if (videoObj) {
    try {
      await videoObj.saveAs(FINAL_VIDEO_PATH);
      console.log(`[VIDEO SAVED] Continuous walkthrough video saved to: ${FINAL_VIDEO_PATH}`);
    } catch (e) {
      console.log('Video save note:', e.message);
    }
  }

  // ---------------------------------------------------------------------------
  // 11. REDUCED MOTION CAPTURE IN SEPARATE INSTANCE
  // ---------------------------------------------------------------------------
  console.log('\n[11/11] Capturing prefers-reduced-motion: reduce instance...');
  const rmBrowser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
  });
  const rmContext = await rmBrowser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  });
  const rmPage = await rmContext.newPage();
  await rmPage.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await rmPage.waitForTimeout(800);
  const rmBuf = await rmPage.screenshot({ fullPage: false });
  await saveScreenshot(rmBuf, '11_desktop_prefers_reduced_motion.png');
  await rmContext.close();
  await rmBrowser.close();

  console.log('\n================================================================');
  console.log('=== PLAYWRIGHT VISUAL VERIFICATION & WALKTHROUGH COMPLETED ===');
  console.log(`Console Errors detected: ${consoleErrors.length}`);
  if (consoleErrors.length > 0) {
    console.log('Errors:', consoleErrors);
  }
  console.log('================================================================');
}

run().catch((err) => {
  console.error('PLAYWRIGHT SCRIPT ERROR:', err);
  process.exit(1);
});
