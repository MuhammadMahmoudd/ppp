const { chromium } = require('playwright');
// Two browsers play the couple against `wrangler dev`. Run via: npm run test:e2e
const path = require('path');
const URL = process.env.E2E_URL || 'http://127.0.0.1:8787/';
const OUT = process.env.E2E_OUT || path.join(__dirname, 'screenshots');
require('fs').mkdirSync(OUT, { recursive: true });
const T = 20000;
const TAP_TO_OPEN = 'دەستی لێبدە بۆ کردنەوە';
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function user(browser, name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera', 'microphone'] });
  await ctx.addInitScript(() => { try { localStorage.setItem('dildar.onboarding.v1', '1'); } catch {} }); // skip the first-run walkthrough
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push('pageerror: ' + e.message));
  p.on('console', (m) => m.type() === 'error' && !/status of 409/.test(m.text()) && p.errs.push('console: ' + m.text()));
  p.on('dialog', (d) => d.accept());
  p.on('response', async (r) => { if (r.status() >= 400 && r.url().includes('/api/')) log(name, 'HTTP', r.status(), r.request().method(), r.url().replace(/^https?:\/\/[^/]+/, ''), (await r.text().catch(() => '')).slice(0, 120)); });
  await p.goto(URL, { waitUntil: 'networkidle' });
  p.uname = name;
  return p;
}
const shot = (p, n) => p.screenshot({ path: path.join(OUT, `${p.uname}-${n}.png`) });

// throwaway password for the local test database only (run.mjs seeds the same one)
const PASSWORD = process.env.E2E_PASSWORD || 'e2e-test-password';

async function signIn(p, username) {
  await p.locator('input').nth(0).fill(username);
  await p.locator('input').nth(1).fill(PASSWORD);
  await p.getByText('چوونەژوورەوە', { exact: true }).last().click();
  await p.getByText('دواتر', { exact: true }).waitFor({ timeout: T }); // key backup step
  await shot(p, '1-keys');
  await p.getByText('دواتر', { exact: true }).click();
  await p.getByText('من تەمەنم ١٨ ساڵ', { exact: false }).waitFor({ timeout: T });
  await p.getByText('من تەمەنم ١٨ ساڵ', { exact: false }).click();
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const A = await user(browser, 'A');
  const B = await user(browser, 'B');
  try {
    await signIn(A, 'sima');
    log('A signed in (Sima)');
    await A.getByText('من کۆدەکە دروست دەکەم').click();
    const codeText = await A.getByText(/^\d{3} \d{3}$/).textContent({ timeout: T });
    const code = codeText.replace(/\s/g, '');
    log('A code', code);
    await shot(A, '2-code');

    await signIn(B, 'mohammed');
    log('B signed in (Mohammed)');
    await B.getByText('کۆدم هەیە').click();
    await B.locator('input').last().fill(code);
    await B.getByText('پەیوەستبوون', { exact: true }).last().click();
    log('B redeemed');

    // names are already set by the seed, so the profile step is skipped
    log('paired, profiles already named');
    await A.waitForTimeout(2500);
    await shot(A, '4-home');
    await shot(B, '4-home');

    // A opens chat and sends a message
    await A.locator('[aria-label="چات"]').last().click();
    await B.locator('[aria-label="چات"]').last().click();
    const box = A.getByPlaceholder('نامەیەک بنووسە…');
    await box.waitFor({ timeout: T });
    await box.fill('سڵاو گیانەکەم ❤️');
    await box.press('Enter');
    log('A sent');
    await B.getByText('سڵاو گیانەکەم ❤️').waitFor({ timeout: T });
    log('B RECEIVED the message');
    // B replies with the send button; A sees it live
    const boxB = B.getByPlaceholder('نامەیەک بنووسە…');
    await boxB.fill('منیش بیرت دەکەم 🌙');
    await B.getByLabel('ناردن').first().click();
    await A.getByText('منیش بیرت دەکەم 🌙').waitFor({ timeout: T });
    log('A RECEIVED the reply');
    await A.getByText('بینرا').first().waitFor({ timeout: T }).then(() => log('A sees "seen" receipt'), () => log('no seen receipt shown'));
    await A.waitForTimeout(1500);
    await shot(A, '5-chat');
    await shot(B, '5-chat');

    // ── live game: A starts Truth or Dare, B joins from the invite banner ──
    await A.locator('[aria-label="یاری"]').last().click();
    await A.getByText('ڕاستی یان بوێری').first().click();
    await A.locator('[data-testid="game-start"]').click({ timeout: T });
    await A.waitForURL(/\/games\//, { timeout: T });
    log('A is in the room', A.url().split('/').pop().slice(0, 8));
    await B.getByText('بەشداربوون', { exact: true }).waitFor({ timeout: T });
    log('B got the game invite banner');
    await B.getByText('بەشداربوون', { exact: true }).click();
    await B.waitForURL(/\/games\//, { timeout: T });
    log('B joined the room');
    await A.waitForTimeout(1500);
    await shot(A, '6-room');
    await shot(B, '6-room');
    const before = new Set((await A.innerText('body')).split('\n'));
    await A.getByText('ڕاستی', { exact: true }).first().click();
    await A.waitForTimeout(1200);
    const fresh = (await A.innerText('body')).split('\n').filter((l) => l.trim().length > 12 && !before.has(l));
    log('A drew:', fresh[0]);
    const bText = await B.innerText('body');
    log(fresh.some((l) => bText.includes(l)) ? 'B sees the SAME card' : 'B does NOT show the card');
    await shot(A, '7-card');
    await shot(B, '7-card');
    await A.getByLabel('گەڕانەوە').first().click();
    await B.getByLabel('گەڕانەوە').first().click();
    await A.waitForURL((u) => !/\/games\//.test(u.toString()), { timeout: T });
    await B.waitForURL((u) => !/\/games\//.test(u.toString()), { timeout: T });

    // ── snap: A takes a photo and sends it, B opens it once ──
    await A.locator('[aria-label="کامێرا"]').last().click();
    await A.getByLabel('وێنە بگرە — ڕایبگرە بۆ ڤیدیۆ').first().click({ timeout: T });
    await A.locator('[aria-label^="ناردن بۆ"]').first().click({ timeout: T });
    log('A sent a snap');
    await B.locator('[aria-label="کامێرا"]').last().click();
    const stack = B.getByLabel(TAP_TO_OPEN).first();
    await stack.waitFor({ timeout: T });
    log('B sees the incoming snap');
    await stack.click();
    await B.waitForTimeout(800);
    // the sender allowed saving (default): B keeps the snap in the encrypted vault before it disappears
    await B.getByText('پاشەکەوت لە گەنجینە', { exact: true }).click({ timeout: T });
    await B.waitForTimeout(1500);
    await shot(B, '8a-after-save-click');
    await B.getByText('لە گەنجینە پاشەکەوت کرا', { exact: false }).waitFor({ timeout: T });
    log('B saved the snap to the vault');
    await B.waitForTimeout(1200);
    await shot(B, '8-snap-view');
    await B.waitForTimeout(6000); // 5 s timer → auto-close
    await shot(B, '9-after-snap');
    log((await B.getByLabel(TAP_TO_OPEN).count()) === 0 ? 'snap is gone after viewing' : 'snap still listed');

    // ── smoke test: every new game opens for BOTH players without errors ──
    const NEW_GAMES = ['کەشتی تێکشکاندن', 'خاڵ و چوارگۆشە', 'پێنج لە ڕیز', 'یاری بیرەوەری', 'مار و پەیژە',
      'تاقیکردنەوەی گونجان', 'ڕستەکە تەواو بکە', 'چیرۆکسازی', 'ڕاوی وێنە',
      'بەرد، کاغەز، مقەست', 'پێشبڕکێی ژمێریاری', 'پێشبڕکێی نووسین', 'پێشبڕکێی خێرایی', '2048', 'سودوکو',
      'هۆکی هەوایی', 'تۆپی پەنجە'];
    let gi = 0;
    for (const title of NEW_GAMES) {
      gi++;
      const before = A.errs.length + B.errs.length;
      try {
        await A.locator('[aria-label="یاری"]').last().click();
        await A.getByText(title, { exact: true }).first().click({ timeout: 8000 });
        await A.locator('[data-testid="game-start"]').click({ timeout: 8000 });
        await A.waitForURL(/\/games\//, { timeout: T });
        await B.getByText('بەشداربوون', { exact: true }).click({ timeout: T });
        await B.waitForURL(/\/games\//, { timeout: T });
        await A.waitForTimeout(1200);
        await shot(A, `g${String(gi).padStart(2, '0')}-A`);
        await shot(B, `g${String(gi).padStart(2, '0')}-B`);
        const grew = A.errs.length + B.errs.length - before;
        log(grew ? 'NEW-GAME FAIL' : 'new game ok', title, grew ? (A.errs.concat(B.errs)).slice(-2).join(' | ') : '');
        if (grew) process.exitCode = 1;
      } catch (e) {
        log('NEW-GAME FAIL', title, e.message.split('\n')[0]);
        process.exitCode = 1;
        await shot(A, `g${String(gi).padStart(2, '0')}-A-fail`);
      }
      for (const p of [A, B]) {
        await p.locator('[aria-label="گەڕانەوە"]').first().click({ timeout: 4000 }).catch(() => undefined);
      }
      await A.waitForTimeout(400);
    }

    // ── real play: moves must sync between the two phones ──
    const openGame = async (title) => {
      await A.locator('[aria-label="یاری"]').last().click();
      await A.getByText(title, { exact: true }).last().click({ timeout: 8000 }); // the grid card (earlier rows are 'continue' sessions)
      await A.locator('[data-testid="game-start"]').click({ timeout: 8000 });
      await A.waitForURL(/\/games\//, { timeout: T });
      await B.getByText('بەشداربوون', { exact: true }).click({ timeout: T });
      await B.waitForURL(/\/games\//, { timeout: T });
    };
    const leave = async () => {
      for (const p of [A, B]) await p.locator('[aria-label="گەڕانەوە"]').first().click({ timeout: 4000 }).catch(() => undefined);
      await A.waitForTimeout(400);
    };
    try {
      // Gomoku: A (starter) plays, then B must be able to play (proves the move reached B)
      await openGame('پێنج لە ڕیز');
      await A.locator('[aria-label="8,8"]').click({ timeout: T });
      await A.getByText('بەرد دابنێ', { exact: true }).click({ timeout: T });
      await B.locator('[aria-label="8,9"]').click({ timeout: T });
      await B.getByText('بەرد دابنێ', { exact: true }).click({ timeout: T });
      await A.locator('[aria-label="9,9"]').click({ timeout: T }); // A's second turn proves B's move came back
      log('Gomoku: moves synced both ways');
      await shot(A, 'p1-gomoku-A');
      await leave();

      // Rock-Paper-Scissors: both pick in secret, then both see the reveal
      await openGame('بەرد، کاغەز، مقەست');
      await A.getByText('دەستپێبکە', { exact: true }).click({ timeout: T });
      await A.locator('[aria-label="بەرد"]').first().click({ timeout: T });
      await B.locator('[aria-label="کاغەز"]').first().click({ timeout: T });
      await A.getByText('ئەنجامی دوا خول', { exact: false }).waitFor({ timeout: T }); // "result of the last round"
      await B.getByText('ئەنجامی دوا خول', { exact: false }).waitFor({ timeout: T });
      log('RPS: secret picks revealed on both phones');
      await shot(A, 'p2-rps-A');
      await leave();
    } catch (e) {
      log('PLAY FAIL', e.message.split('\n').slice(0, 4).join(' | '));
      process.exitCode = 1;
      await shot(A, 'p-fail-A');
      await shot(B, 'p-fail-B');
      await leave();
    }

    // ── birthday gift: B (Mohammed) writes a gift, A (Sima) sees the 🎁 button and opens it ──
    await B.goto(URL + 'closeness/gift', { waitUntil: 'networkidle' });
    await B.locator('textarea, input').nth(1).fill('ڕۆژی لەدایکبوونت پیرۆز بێت جانەکەم ❤️');
    await B.getByText('ناردنی هەدیە 🎁', { exact: true }).click({ timeout: T });
    await A.getByText('هەدیەیەکت هەیە! 🎁').first().waitFor({ timeout: T });
    log('A sees the gift button');
    await A.waitForTimeout(1500);
    await shot(A, '10-gift-button');
    await A.getByText('هەدیەیەکت هەیە! 🎁').first().click({ force: true }); // it pulses, so skip the 'stable' wait
    await A.getByText('ئێستا بیکەرەوە', { exact: true }).click({ timeout: T });
    await A.getByText('ڕۆژی لەدایکبوونت پیرۆز بێت جانەکەم ❤️').waitFor({ timeout: T });
    log('A opened the gift and read the letter');
    await A.waitForTimeout(2500);
    await shot(A, '11-gift-open');
  } catch (e) {
    log('FAILED:', e.message.split('\n').slice(0, 6).join(' | '));
    process.exitCode = 1;
    await shot(A, 'fail');
    await shot(B, 'fail');
  }
  for (const p of [A, B]) if (p.errs.length) process.exitCode = 1;
  for (const p of [A, B]) log(p.uname, 'errors:', p.errs.length ? '\n  ' + p.errs.slice(0, 8).join('\n  ') : 'none');
  await browser.close();
})();
