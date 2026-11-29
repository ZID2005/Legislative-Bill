const fs = require('fs');
const path = require('path');
const { chromium } = require(path.join(__dirname, '../frontend/node_modules/playwright-core'));

const OUT_DIR = path.join(__dirname, '../docs/screenshots/task_1_15l_initial');
if (!fs.existsSync(OUT_DIR)) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
}

async function run() {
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
      '--use-angle=d3d11'
    ]
  });

  const viewports = [
    { name: 'desktop_1440', width: 1440, height: 900 },
    { name: 'laptop_1280', width: 1280, height: 800 },
    { name: 'tablet_768', width: 768, height: 1024 },
    { name: 'mobile_375', width: 375, height: 812 },
  ];

  for (const vp of viewports) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    await page.goto('http://localhost:3000', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);

    const header = await page.$('header');
    if (header) {
      await header.screenshot({ path: path.join(OUT_DIR, `header_${vp.name}_transparent.png`) });
    }
    await page.screenshot({ path: path.join(OUT_DIR, `page_${vp.name}_top.png`) });

    // Scroll down to check scrolled frosted state
    await page.evaluate(() => window.scrollTo(0, 300));
    await page.waitForTimeout(500);

    if (header) {
      await header.screenshot({ path: path.join(OUT_DIR, `header_${vp.name}_scrolled.png`) });
    }

    await page.close();
  }

  await browser.close();
  console.log('Initial capture complete!');
}

run().catch(console.error);
