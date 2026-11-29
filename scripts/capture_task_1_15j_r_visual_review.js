/**
 * scripts/capture_task_1_15j_r_visual_review.js
 * ===============================================
 * TASK 1.15J-R-V: FINAL VISUAL REVIEW & EVIDENCE CAPTURE
 *
 * Captures real rendered screenshots across Desktop (1440x900),
 * Tablet (768x1024), and Mobile (375x812), plus records a single continuous
 * walkthrough video demonstrating all 7 required points:
 * 1. Initial page load
 * 2. Header transparency
 * 3. Scroll down through all eight sections
 * 4. Persistent 3D animation and section transitions
 * 5. Scroll upward to demonstrate reversibility
 * 6. Header frosted transition
 * 7. Mobile navigation drawer
 *
 * Saves artifacts to:
 * - docs/screenshots/task_1_15j_r_final_review/
 * - docs/recordings/task_1_15j_r_final_visual_review.webm
 */

const fs = require('fs');
const path = require('path');
const { chromium } = require(path.join(__dirname, '../frontend/node_modules/playwright-core'));

const CONVERSATION_ID = 'b2cf02aa-2b64-42a3-bc59-22d93f80d1a8';
const ARTIFACT_DIR = path.join('C:\\Users\\sanal\\.gemini\\antigravity\\brain', CONVERSATION_ID);
const ARTIFACT_SCREENSHOT_DIR = path.join(ARTIFACT_DIR, 'screenshots');
const DOCS_SCREENSHOT_DIR = path.join(__dirname, '..', 'docs', 'screenshots', 'task_1_15j_r_final_review');
const DOCS_RECORDING_DIR = path.join(__dirname, '..', 'docs', 'recordings');
const FINAL_VIDEO_PATH = path.join(DOCS_RECORDING_DIR, 'task_1_15j_r_final_visual_review.webm');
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
  await page.evaluate(async ({ targetY, durationMs }) => {
    const startY = window.scrollY;
    const distance = targetY - startY;
    const startTime = performance.now();
    return new Promise((resolve) => {
      function step(now) {
        const elapsed = now - startTime;
        const p = Math.min(elapsed / durationMs, 1);
        // easeInOutQuad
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
  }, { targetY, durationMs });
  await page.waitForTimeout(200);
}

async function run() {
  console.log('================================================================');
  console.log('=== STARTING TASK 1.15J-R-V FINAL VISUAL REVIEW & EVIDENCE ===');
  console.log('================================================================');
  console.log('Target:', BASE_URL);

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

  const tempVideoDir = path.join(DOCS_RECORDING_DIR, 'temp_video_1_15j_r_v');
  if (!fs.existsSync(tempVideoDir)) fs.mkdirSync(tempVideoDir, { recursive: true });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: {
      dir: tempVideoDir,
      size: { width: 1440, height: 900 },
    },
  });

  const page = await context.newPage();

  // Audit console errors
  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('Failed to load resource')) {
      consoleErrors.push(msg.text());
    }
  });

  // ---------------------------------------------------------------------------
  // 1. INITIAL LOAD & TRANSPARENT NAVIGATION (DESKTOP: 1440 x 900)
  // ---------------------------------------------------------------------------
  console.log('\n[1/7] Initial Page Load & Transparent Header...');
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000); // Settle WebGL2 ribbons

  const header = page.locator('header');
  const headerClassInitial = await header.getAttribute('class');
  console.log(`   Header initial class: "${headerClassInitial}"`);
  console.log(`   Header is transparent: ${headerClassInitial.includes('bg-transparent')}`);

  const buf01 = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf01, '01_desktop_hero_transparent_nav.png');

  // Interactive mouse movement over hero
  await page.mouse.move(250, 300);
  await page.waitForTimeout(400);
  await page.mouse.move(1150, 650);
  await page.waitForTimeout(400);
  await page.mouse.move(720, 450);
  await page.waitForTimeout(300);

  // ---------------------------------------------------------------------------
  // 2. HEADER SCROLL & FROSTED GLASS TRANSITION
  // ---------------------------------------------------------------------------
  console.log('\n[2/7] Scrolling to demonstrate Frosted Glass Header...');
  await smoothScroll(page, 320, 800);
  await page.waitForTimeout(500);

  const headerClassScrolled = await header.getAttribute('class');
  console.log(`   Header scrolled class: "${headerClassScrolled}"`);
  console.log(`   Header is frosted: ${headerClassScrolled.includes('backdrop-blur')}`);

  const buf02 = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf02, '02_desktop_header_frosted_glass.png');

  // Demonstrate Dropdown Menu
  console.log('   Testing navigation dropdown (Platform hub)...');
  const platformHub = page.locator('header nav button:has-text("Platform")');
  await platformHub.click();
  await page.waitForTimeout(500);
  const buf02b = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf02b, '02b_desktop_dropdown_platform_open.png');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // ---------------------------------------------------------------------------
  // 3. FIRST CONTENT SECTION: PLATFORM ARCHITECTURE (SECTION A)
  // ---------------------------------------------------------------------------
  console.log('\n[3/7] Scrolling down through Section A: Platform Architecture...');
  const introSec = page.locator('section#platform-intro');
  const introY = await introSec.evaluate((el) => el.offsetTop - 80);
  await smoothScroll(page, introY, 1000);
  await page.waitForTimeout(600);
  const buf03 = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf03, '03_desktop_first_content_section_intro.png');

  // ---------------------------------------------------------------------------
  // 4. MIDDLE SECTIONS: HOW IT WORKS (SECTION B) & CAPABILITIES (SECTION C)
  // ---------------------------------------------------------------------------
  console.log('\n[4/7] Scrolling through Middle Sections (Methodology & Capabilities)...');
  const howItWorksSec = page.locator('section#how-it-works');
  const howItWorksY = await howItWorksSec.evaluate((el) => el.offsetTop - 80);
  await smoothScroll(page, howItWorksY, 1100);
  await page.waitForTimeout(600);
  const buf04a = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf04a, '04a_desktop_methodology_section.png');

  const capSec = page.locator('section#capabilities');
  const capY = await capSec.evaluate((el) => el.offsetTop - 80);
  await smoothScroll(page, capY, 1100);
  await page.waitForTimeout(600);
  const buf04b = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf04b, '04b_desktop_capabilities_grid.png');

  // ---------------------------------------------------------------------------
  // 5. DECISION HUBS (SECTION D) & FEATURED LEGISLATION (SECTION E)
  // ---------------------------------------------------------------------------
  console.log('\n[5/7] Scrolling through Decision Hubs & Featured Bills...');
  const persSec = page.locator('section#perspectives');
  const persY = await persSec.evaluate((el) => el.offsetTop - 80);
  await smoothScroll(page, persY, 1100);
  await page.waitForTimeout(600);
  const buf05a = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf05a, '05a_desktop_decision_hubs.png');

  const featSec = page.locator('section#featured-intelligence');
  const featY = await featSec.evaluate((el) => el.offsetTop - 80);
  await smoothScroll(page, featY, 1100);
  await page.waitForTimeout(600);
  const buf05b = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf05b, '05b_desktop_featured_legislation.png');

  // ---------------------------------------------------------------------------
  // 6. STAKEHOLDER VALUE (SECTION F) & TRUST PRINCIPLES (SECTION G)
  // ---------------------------------------------------------------------------
  console.log('\n[6/7] Scrolling through Stakeholder Framework & Trust Principles...');
  const stakeSec = page.locator('section#stakeholders');
  const stakeY = await stakeSec.evaluate((el) => el.offsetTop - 80);
  await smoothScroll(page, stakeY, 1100);
  await page.waitForTimeout(600);
  const buf06a = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf06a, '06a_desktop_stakeholder_value.png');

  const trustSec = page.locator('section#research-principles');
  const trustY = await trustSec.evaluate((el) => el.offsetTop - 80);
  await smoothScroll(page, trustY, 1100);
  await page.waitForTimeout(600);
  const buf06b = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf06b, '06b_desktop_trust_principles.png');

  // ---------------------------------------------------------------------------
  // 7. FOOTER AND FINAL CTA (SECTION H)
  // ---------------------------------------------------------------------------
  console.log('\n[7/7] Scrolling to Section H: Footer & Final CTA...');
  const footer = page.locator('footer[data-testid="mercury-footer"]');
  const footerY = await footer.evaluate((el) => el.offsetTop - 80);
  await smoothScroll(page, footerY, 1100);
  await page.waitForTimeout(700);
  const buf07 = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf07, '07_desktop_footer_and_final_cta.png');

  // ---------------------------------------------------------------------------
  // 8. UPWARD SCROLLING REVERSIBILITY DEMONSTRATION
  // ---------------------------------------------------------------------------
  console.log('\n--- DEMONSTRATING UPWARD SCROLLING REVERSIBILITY ---');
  console.log('Smooth scrolling upward to Decision Hubs...');
  await smoothScroll(page, persY, 1200);
  await page.waitForTimeout(400);

  console.log('Smooth scrolling upward to Methodology...');
  await smoothScroll(page, howItWorksY, 1200);
  await page.waitForTimeout(500);
  const buf08 = await page.screenshot({ fullPage: false });
  await saveScreenshot(buf08, '08_desktop_upward_scroll_reversibility.png');

  console.log('Smooth scrolling upward to Hero Top...');
  await smoothScroll(page, 0, 1400);
  await page.waitForTimeout(600);

  const headerClassReturned = await header.getAttribute('class');
  console.log(`   Header returned to top class: "${headerClassReturned}"`);
  console.log(`   Header returned to transparent: ${headerClassReturned.includes('bg-transparent')}`);

  // ---------------------------------------------------------------------------
  // 9. MOBILE NAVIGATION DRAWER & MOBILE VIEWS IN CONTINUOUS WALKTHROUGH
  // ---------------------------------------------------------------------------
  console.log('\n--- TRANSITIONING TO MOBILE VIEWPORT (375x812) IN WALKTHROUGH ---');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(800);

  // Capture Mobile Hero
  console.log('Capturing Mobile Hero (375x812)...');
  const bufMobileHero = await page.screenshot({ fullPage: false });
  await saveScreenshot(bufMobileHero, '09_mobile_hero_view_375x812.png');

  // Open Mobile Navigation Drawer
  console.log('Opening Mobile Navigation Drawer...');
  const mobileMenuBtn = page.locator('header button[aria-label="Open navigation menu"]');
  await mobileMenuBtn.click();
  await page.waitForTimeout(600);

  const mobileDrawer = page.locator('header div[role="dialog"][aria-label="Mobile navigation"]');
  const isDrawerOpen = await mobileDrawer.isVisible();
  console.log(`   Mobile drawer opened: ${isDrawerOpen}`);

  const bufMobileDrawer = await page.screenshot({ fullPage: false });
  await saveScreenshot(bufMobileDrawer, '10_mobile_navigation_drawer_open.png');

  // Close Mobile Drawer
  console.log('Closing Mobile Navigation Drawer...');
  const closeBtn = page.locator('header button[aria-label="Close menu"]');
  await closeBtn.click();
  await page.waitForTimeout(500);

  // Mobile Middle Section
  console.log('Scrolling to Mobile Middle Section (How It Works)...');
  const mobileHowItWorksY = await page.locator('section#how-it-works').evaluate((el) => el.offsetTop - 60);
  await smoothScroll(page, mobileHowItWorksY, 1200);
  await page.waitForTimeout(600);
  const bufMobileMid = await page.screenshot({ fullPage: false });
  await saveScreenshot(bufMobileMid, '11_mobile_middle_section_how_it_works.png');

  // Mobile Decision Hubs
  console.log('Scrolling to Mobile Decision Hubs...');
  const mobilePersY = await page.locator('section#perspectives').evaluate((el) => el.offsetTop - 60);
  await smoothScroll(page, mobilePersY, 1200);
  await page.waitForTimeout(600);
  const bufMobilePers = await page.screenshot({ fullPage: false });
  await saveScreenshot(bufMobilePers, '12_mobile_decision_hubs.png');

  // Mobile Footer
  console.log('Scrolling to Mobile Footer...');
  const mobileFooterY = await page.locator('footer[data-testid="mercury-footer"]').evaluate((el) => el.offsetTop - 60);
  await smoothScroll(page, mobileFooterY, 1200);
  await page.waitForTimeout(600);
  const bufMobileFooter = await page.screenshot({ fullPage: false });
  await saveScreenshot(bufMobileFooter, '13_mobile_footer_and_cta.png');

  // Check Mobile Overflow
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  console.log(`   Mobile horizontal scroll overflow: ${mobileOverflow ? 'DETECTED (FAIL)' : 'NONE (PASS)'}`);

  // ---------------------------------------------------------------------------
  // 10. TABLET SCREENSHOTS (768 x 1024)
  // ---------------------------------------------------------------------------
  console.log('\n--- CAPTURING TABLET VIEWPORT (768x1024) ---');
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.waitForTimeout(800);

  // Tablet Hero
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(600);
  const bufTabletHero = await page.screenshot({ fullPage: false });
  await saveScreenshot(bufTabletHero, '14_tablet_hero_view_768x1024.png');

  // Tablet Capabilities
  const tabCapY = await page.locator('section#capabilities').evaluate((el) => el.offsetTop - 70);
  await smoothScroll(page, tabCapY, 1000);
  await page.waitForTimeout(600);
  const bufTabletMid = await page.screenshot({ fullPage: false });
  await saveScreenshot(bufTabletMid, '15_tablet_middle_section_capabilities.png');

  // Tablet Decision Hubs
  const tabPersY = await page.locator('section#perspectives').evaluate((el) => el.offsetTop - 70);
  await smoothScroll(page, tabPersY, 1000);
  await page.waitForTimeout(600);
  const bufTabletPers = await page.screenshot({ fullPage: false });
  await saveScreenshot(bufTabletPers, '16_tablet_decision_hubs.png');

  // Tablet Footer
  const tabFooterY = await page.locator('footer[data-testid="mercury-footer"]').evaluate((el) => el.offsetTop - 70);
  await smoothScroll(page, tabFooterY, 1000);
  await page.waitForTimeout(600);
  const bufTabletFooter = await page.screenshot({ fullPage: false });
  await saveScreenshot(bufTabletFooter, '17_tablet_footer_and_cta.png');

  // Check Tablet Overflow
  const tabletOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  console.log(`   Tablet horizontal scroll overflow: ${tabletOverflow ? 'DETECTED (FAIL)' : 'NONE (PASS)'}`);

  // Final wait before closing video
  await page.waitForTimeout(1000);

  const videoObj = page.video();
  console.log('Video recording object exists:', !!videoObj);

  await page.close();
  await context.close();
  await browser.close();

  // Save/move video
  if (videoObj) {
    try {
      await videoObj.saveAs(FINAL_VIDEO_PATH);
      console.log(`\n[VIDEO SAVED via saveAs] Walkthrough Video persisted to: ${FINAL_VIDEO_PATH}`);
    } catch (saveErr) {
      console.log('saveAs note, checking tempVideoDir...');
      const videoFiles = fs.readdirSync(tempVideoDir).filter((f) => f.endsWith('.webm'));
      if (videoFiles.length > 0) {
        fs.copyFileSync(path.join(tempVideoDir, videoFiles[0]), FINAL_VIDEO_PATH);
        console.log(`[VIDEO COPIED] Walkthrough Video persisted to: ${FINAL_VIDEO_PATH}`);
      }
    }
  }

  const finalSize = fs.existsSync(FINAL_VIDEO_PATH) ? fs.statSync(FINAL_VIDEO_PATH).size : 0;
  console.log(`Walkthrough Video final file size: ${(finalSize / 1024 / 1024).toFixed(2)} MB`);

  console.log('\n================================================================');
  console.log('=== EVIDENCE CAPTURE COMPLETED SUCCESSFULLY ===');
  console.log(`Screenshots Gallery: ${DOCS_SCREENSHOT_DIR}`);
  console.log(`Walkthrough Video:   ${FINAL_VIDEO_PATH}`);
  console.log(`Console Errors:      ${consoleErrors.length}`);
  console.log('================================================================');
}

run().catch((err) => {
  console.error('\n❌ EVIDENCE CAPTURE FAILED:', err);
  process.exit(1);
});
