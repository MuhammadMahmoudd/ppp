// Really plays the live games on two phones: moves, wins, rematches, and that both screens agree.
// Run: npm run test:play
const fs = require('fs');
const path = require('path');
const { couple, openGame, home } = require('./couple.cjs');
const OUT = process.env.E2E_OUT || path.join(__dirname, 'screenshots', 'play');
fs.mkdirSync(OUT, { recursive: true });
const [SHARD, SHARDS] = (process.env.E2E_SHARD || '0/1').split('/').map(Number);
const ONLY = (process.env.PLAY_ONLY || '').split(',').filter(Boolean);
const T = 12000;
const START = 'دەستپێبکە';
const REMATCH = 'دووبارە یاری بکەینەوە';
const must = (ok, why) => { if (!ok) throw new Error(why); };
const room = (p) => p.locator('[data-testid="game-room"]');
const tap = (p, name, n = 0) => p.getByRole('button', { name, exact: true }).nth(n).click({ timeout: T });
const poll = async (fn, why, ms = T) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await fn().catch(() => false)) return; await new Promise((r) => setTimeout(r, 80)); } throw new Error(why); };
/** result card on both phones, one taps rematch, it disappears on both */
async function rematch(A, B) {
  await Promise.all([A, B].map((p) => p.getByText(REMATCH, { exact: true }).waitFor({ timeout: T })));
  const url = A.url();
  await B.waitForTimeout(500);
  await B.getByText(REMATCH, { exact: true }).click();
  await Promise.all([A, B].map((p) => p.getByText(REMATCH, { exact: true }).waitFor({ state: 'detached', timeout: T })));
  must(A.url() === url, 'rematch left the room');
}
/** finger drag through points, given as fractions of the box */
async function drag(p, box, pts, ms = 12) {
  const at = ([x, y]) => [box.x + box.width * x, box.y + box.height * y];
  await p.mouse.move(...at(pts[0]));
  await p.mouse.down();
  for (const q of pts.slice(1)) { await p.mouse.move(...at(q), { steps: 3 }); await p.waitForTimeout(ms); }
  await p.mouse.up();
}
const puck = (p) => p.evaluate(() => {
  const t = document.querySelector('[data-testid="hockey-table"]').getBoundingClientRect();
  const r = document.querySelector('[data-testid="hockey-puck"]').getBoundingClientRect();
  return [(r.x + r.width / 2 - t.x) / t.width, (r.y + r.height / 2 - t.y) / t.height];
});

const PLAYS = {
  async tictactoe(A, B) {
    const cell = (p, i) => room(p).getByRole('button').nth(i).click({ timeout: T });
    const turn = [[A, 0], [B, 3], [A, 1], [B, 4], [A, 2]];
    for (const [p, i] of turn) { await p.getByText('نۆرەی تۆیە').waitFor({ timeout: T }); await cell(p, i); }
    await rematch(A, B);
    // turning the phone sideways must not leave the game
    await A.setViewportSize({ width: 844, height: 390 });
    await A.waitForTimeout(600);
    must(await room(A).isVisible(), 'turning the phone closed the game');
    await A.screenshot({ path: path.join(OUT, 'sideways.png') });
    await A.setViewportSize({ width: 390, height: 664 });
  },
  async connect4(A, B) {
    for (const [p, i] of [[A, 0], [B, 1], [A, 0], [B, 1], [A, 0], [B, 1], [A, 0]]) { await p.getByText('نۆرەی تۆیە').waitFor({ timeout: T }); await room(p).getByRole('button').nth(i).click({ timeout: T }); }
    await A.screenshot({ path: path.join(OUT, 'connect4-win.png') });
    await rematch(A, B);
  },
  async gomoku(A, B) {
    for (let i = 0; i < 9; i++) {
      const p = i % 2 ? B : A;
      await p.getByText('نۆرەی تۆیە').waitFor({ timeout: T });
      await p.getByLabel(`${i % 2 ? 9 : 7},${(i >> 1) + 5}`, { exact: true }).click({ timeout: T });
      await p.getByText('بەرد دابنێ', { exact: true }).click({ timeout: T });
    }
    await A.screenshot({ path: path.join(OUT, 'gomoku-win.png') });
    await rematch(A, B);
  },
  async snakes_ladders(A, B) {
    let rolls = 0;
    for (const end = Date.now() + 14000; Date.now() < end && rolls < 5;) {
      for (const p of [A, B]) {
        const b = p.getByText('زار بهاوێژە', { exact: false }).last();
        if (await b.isVisible().catch(() => false)) { await b.click({ timeout: 1000 }).then(() => rolls++, () => undefined); }
      }
      await A.waitForTimeout(150);
    }
    must(rolls >= 4, `only ${rolls} rolls worked`);
  },
  async air_hockey(A, B) {
    await A.waitForTimeout(3600);
    const boxes = await Promise.all([A, B].map((p) => p.locator('[data-testid="hockey-table"]').boundingBox()));
    // both chase the puck with a finger; sample smoothness meanwhile
    const chase = async (p, box, ms) => {
      await p.mouse.move(box.x + box.width / 2, box.y + box.height * 0.84);
      await p.mouse.down();
      const seen = [];
      for (const end = Date.now() + ms; Date.now() < end;) {
        const [x, y] = await puck(p);
        seen.push(y);
        const ty = y > 0.5 ? (Math.floor(Date.now() / 400) % 2 ? y - 0.05 : Math.min(0.95, y + 0.12)) : 0.8;
        await p.mouse.move(box.x + box.width * x, box.y + box.height * ty);
        await p.waitForTimeout(16);
      }
      await p.mouse.up();
      return seen;
    };
    const [a, b] = await Promise.all([chase(A, boxes[0], 9000), chase(B, boxes[1], 9000)]);
    await A.screenshot({ path: path.join(OUT, 'hockey.png') });
    const halves = (s) => new Set(s.map((y) => (y > 0.55 ? 'mine' : y < 0.45 ? 'theirs' : ''))).size;
    must(halves(a) >= 2 && halves(b) >= 2, 'the puck never changed sides');
    const score = (p) => room(p).locator('[aria-label^="تۆ "], [aria-label^="Sima "], [aria-label^="Mohammed "]').evaluateAll((e) => e.slice(0, 2).map((x) => x.getAttribute('aria-label').replace(/\D/g, '')).join('-'));
    await poll(async () => (await score(A)).split('-').reverse().join('-') === (await score(B)), `scores differ: ${await score(A)} / ${await score(B)}`);
    return `score ${await score(A)}`;
  },
  async flick_soccer(A, B) {
    for (let k = 0; k < 2; k++) {
      const [shooter, keeper] = k % 2 ? [B, A] : [A, B];
      await keeper.getByRole('button', { name: 'چەپ', exact: true }).click({ timeout: T });
      const area = await shooter.locator('[data-testid="pitch"]').boundingBox();
      await poll(() => shooter.getByText('پەنجەت لە تۆپەکەوە', { exact: false }).isVisible(), 'shooter never got the ball');
      await drag(shooter, area, [[0.5, 0.82], [0.52, 0.76], [0.54, 0.69], [0.56, 0.62], [0.58, 0.55], [0.6, 0.48]], 24);
      const words = /گۆڵ!|گرتی|لای دەرەوە|بەسەر دارەکەدا|دار!/;
      await Promise.all([A, B].map((p) => p.getByText(words).first().waitFor({ timeout: T })));
      const [x, y] = await Promise.all([A, B].map((p) => p.getByText(words).first().innerText()));
      must(x === y, `different results: ${x} / ${y}`);
      if (!k) await A.screenshot({ path: path.join(OUT, 'flick.png') });
    }
  },
  async game_2048(A, B) {
    await tap(A, START);
    await A.waitForTimeout(3600);
    const box = await room(A).boundingBox();
    for (let i = 0; i < 14; i++) await drag(A, box, i % 2 ? [[0.5, 0.5], [0.5, 0.65]] : [[0.4, 0.55], [0.6, 0.55]], 60);
    const mine = await A.locator('[data-testid="my-score"]').innerText();
    must(Number(mine) > 0, 'swipes did nothing');
    await poll(async () => (await B.locator('[data-testid="their-score"]').innerText()) === mine, 'partner does not see the score');
    await A.screenshot({ path: path.join(OUT, '2048.png') });
    return `score ${mine}`;
  },
  async sudoku(A, B) {
    await tap(A, START);
    await A.getByLabel('1-1', { exact: true }).waitFor({ timeout: T });
    const empty = await room(A).locator('[aria-label^="1-"],[aria-label^="2-"]').evaluateAll((e) => e.filter((x) => !x.innerText.trim()).map((x) => x.getAttribute('aria-label')));
    await A.getByLabel(empty[0], { exact: true }).click();
    await A.getByLabel('5', { exact: true }).click();
    must((await A.getByLabel(empty[0], { exact: true }).innerText()).trim() === '5', 'digit was not placed');
  },
  async math_race(A, B) {
    await tap(A, START);
    await A.waitForTimeout(3800);
    for (let r = 0; r < 2; r++) {
      const q = room(A).getByText(/^\d+ [+−–×÷-] \d+$/).first();
      await q.waitFor({ timeout: T });
      const [x, op, y] = (await q.innerText()).split(' ');
      const v = { '+': +x + +y, '×': x * y, '÷': x / y }[op] ?? x - y;
      for (const p of [A, B]) for (const d of String(v)) await tap(p, d); // the right answer sends itself
      await A.waitForTimeout(3200);
    }
  },
  async typing_race(A, B) {
    await tap(A, START);
    await A.waitForTimeout(3800);
    const input = A.getByLabel('لێرە بنووسە…');
    await input.fill('ئەمە دەقێکی درێژە کە بە یەک جار دانراوە');
    must((await input.inputValue()) === '', 'pasting was accepted');
    await input.pressSequentially('ئەمڕۆ', { delay: 40 });
    must((await input.inputValue()).length === 5, 'typing did not work');
  },
  async reaction_race(A, B) {
    await tap(A, START);
    await Promise.all([A, B].map(async (p) => { await p.getByText('ئێستا!', { exact: true }).waitFor({ timeout: T }); await p.getByText('ئێستا!', { exact: true }).click(); }));
    const text = () => room(A).innerText();
    await poll(async () => /\d{2,}/.test(await text()), 'the quick tap was not measured');
  },
  async draw_guess(A, B) {
    await tap(A, 'وشەیەکم بدەرێ');
    const canvas = room(A).locator('svg').last();
    await canvas.waitFor({ timeout: T });
    await A.waitForTimeout(400);
    await drag(A, await canvas.boundingBox(), [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8], [0.2, 0.2]], 30);
    await poll(async () => (await room(B).locator('svg path').count()) > 0, 'the drawing did not arrive');
    await B.screenshot({ path: path.join(OUT, 'draw-B.png') });
  },
  async memory_match(A, B) {
    await tap(A, START);
    await A.getByText('نۆرەی تۆیە').waitFor({ timeout: T });
    const cards = room(A).locator('[tabindex="0"]');
    for (const i of [0, 1]) await cards.nth(i).click({ timeout: T });
    await poll(async () => (await room(B).innerText()) !== '', 'partner board empty');
  },
  async battleship(A, B) {
    for (const p of [A, B]) { await tap(p, 'هەڕەمەکی'); await tap(p, 'ئامادەم ✓'); }
    await A.getByText('نۆرەی تۆیە').waitFor({ timeout: T });
    await A.getByLabel('10', { exact: true }).click({ timeout: T });
    await poll(async () => /💥|💦|•|ئاو|لێدرا/.test(await room(A).innerText()) || (await B.getByText('نۆرەی تۆیە').isVisible()), 'the shot was not answered');
  },
  async dots_boxes(A, B) {
    await A.getByText('نۆرەی تۆیە').waitFor({ timeout: T });
    await A.getByLabel('1', { exact: true }).click({ timeout: T });
    await B.getByText('نۆرەی تۆیە').waitFor({ timeout: T });
  },
  async rps(A, B) {
    await tap(A, START);
    for (let r = 0; r < 3; r++) {
      await tap(A, 'بەرد');
      await tap(B, 'مقەست');
      await A.waitForTimeout(900);
    }
    await rematch(A, B);
  },
};

(async () => {
  const { browser, A, B } = await couple({ width: 390, height: 664 });
  let bad = 0;
  for (const g of Object.keys(PLAYS).filter((x) => !ONLY.length || ONLY.includes(x)).filter((_, i) => i % SHARDS === SHARD)) {
    const t = Date.now();
    try {
      await openGame(A, B, g);
      await A.waitForTimeout(500);
      const note = await PLAYS[g](A, B);
      console.log(`✓ ${g}${note ? ` (${note})` : ''} ${((Date.now() - t) / 1000).toFixed(1)}s`);
    } catch (e) {
      bad++;
      console.log(`✗ ${g}: ${e.message.split('\n').slice(0, 3).join(' | ')}`);
      await Promise.all([[A, 'A'], [B, 'B']].map(([p, n]) => p.screenshot({ path: path.join(OUT, `${g}-fail-${n}.png`) })));
    }
    await home(A, B);
  }
  for (const [n, p] of [['A', A], ['B', B]]) if (p.errs.length) { bad++; console.log(n, 'errors:', p.errs.slice(0, 5).join('\n  ')); }
  console.log(bad ? `PLAY: ${bad} problem(s)` : 'PLAY: ok');
  process.exitCode = bad ? 1 : 0;
  await browser.close();
})();
