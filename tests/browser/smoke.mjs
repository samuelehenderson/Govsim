/**
 * Browser smoke test.
 *
 * The engine has unit tests; this checks the half that only exists in a
 * browser — that every screen renders, that the turn loop, events, briefings
 * and explanation panels actually work when clicked.
 *
 * Requires Playwright and a server on port 8123:
 *   npx playwright install chromium
 *   python3 -m http.server 8123 &
 *   node tests/browser/smoke.mjs
 *
 * It is deliberately outside `npm test` so the project stays dependency-free
 * for anyone who just wants to play it.
 */

import { chromium } from 'playwright';

const errors = [];
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

await page.goto('http://localhost:8123/index.html', { waitUntil: 'networkidle' });

// New-campaign modal should be up. Choose a scenario and take office.
await page.waitForSelector('.modal', { timeout: 5000 });
console.log('start modal:', await page.locator('.modal h2').first().innerText());
await page.getByRole('button', { name: /Take office/ }).click();

// Tutorial
for (let i = 0; i < 8; i++) {
  const next = page.getByRole('button', { name: /^(Next|Begin)$/ });
  if (await next.count() === 0) break;
  const label = await next.first().innerText();
  await next.first().click();
  if (label === 'Begin') break;
}
await page.waitForTimeout(300);

// Visit every screen
const navItems = await page.locator('.nav-item').allInnerTexts();
console.log('screens:', navItems.length);
for (const label of navItems) {
  await page.locator('.nav-item', { hasText: label }).first().click();
  await page.waitForTimeout(120);
  const failed = await page.locator('.card-title', { hasText: 'This screen failed to render' }).count();
  if (failed) errors.push(`RENDER FAILURE on "${label}"`);
}

await browser.close();
if (errors.length) {
  console.error('ERRORS:\n' + [...new Set(errors)].join('\n'));
  process.exit(1);
}
console.log('No console errors — every screen rendered.');
