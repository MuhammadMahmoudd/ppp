// Signs both people in on two emulated phones, pairs them and turns Spicy Mode on (local test database only).
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const URL = process.env.E2E_URL || 'http://127.0.0.1:8787/';
const PASSWORD = process.env.E2E_PASSWORD || 'e2e-test-password'; // throwaway; run.mjs seeds the same one
const T = 20000;

async function couple(size) {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const mk = async (name) => {
    const ctx = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true, permissions: ['camera', 'microphone'] });
    await ctx.addInitScript(() => { try { localStorage.setItem('dildar.onboarding.v1', '1'); } catch {} });
    const p = await ctx.newPage();
    p.errs = [];
    p.on('pageerror', (e) => p.errs.push(e.message));
    p.on('console', (m) => m.type() === 'error' && !/status of 409/.test(m.text()) && p.errs.push(m.text()));
    p.on('dialog', (d) => d.accept());
    await p.goto(URL, { waitUntil: 'networkidle' });
    await p.locator('input').nth(0).fill(name);
    await p.locator('input').nth(1).fill(PASSWORD);
    await p.getByText('چوونەژوورەوە', { exact: true }).last().click();
    await p.getByText('دواتر', { exact: true }).click({ timeout: T });
    await p.getByText('من تەمەنم ١٨ ساڵ', { exact: false }).click({ timeout: T });
    return p;
  };
  const A = await mk('sima');
  const B = await mk('mohammed');
  await A.getByText('من کۆدەکە دروست دەکەم').click();
  const code = (await A.getByText(/^\d{3} \d{3}$/).textContent({ timeout: T })).replace(/\s/g, '');
  await B.getByText('کۆدم هەیە').click();
  await B.locator('input').last().fill(code);
  await B.getByText('پەیوەستبوون', { exact: true }).last().click();
  await A.waitForTimeout(2500);
  // local test database only: turn Spicy Mode on for both so its games can be measured too
  execSync(`npx wrangler d1 execute dildar --local ${process.env.E2E_STATE ? `--persist-to ${process.env.E2E_STATE}` : ''} --command "update couples set spicy_enabled_a=1, spicy_enabled_b=1, adult_confirmed_a=1, adult_confirmed_b=1"`, { stdio: 'ignore' });
  await Promise.all([A, B].map((p) => p.reload({ waitUntil: 'networkidle' })));
  await A.waitForTimeout(1500);
  return { browser, A, B };
}

/** A opens a game, B joins it from the invite banner. */
async function openGame(A, B, game) {
  await A.locator('[aria-label="یاری"]').last().click();
  await A.locator(`[data-testid="game-card-${game}"]`).first().click({ timeout: 8000 });
  await A.locator('[data-testid="game-start"]').click({ timeout: 8000 });
  await A.waitForURL(/\/games\/.+/, { timeout: T });
  await B.getByText('بەشداربوون', { exact: true }).click({ timeout: T });
  await B.waitForURL(/\/games\/.+/, { timeout: T });
}
const home = (A, B) => Promise.all([A, B].map((p) => p.goto(URL, { waitUntil: 'networkidle' })));

module.exports = { couple, openGame, home };
