// Fit check: opens every game for both players on a small phone (iPhone Safari with its bars showing)
// and fails if a game room scrolls sideways/vertically or hides a button. Run: npm run test:fit
const { couple, openGame, home } = require('./couple.cjs');
const fs = require('fs');
const path = require('path');
const OUT = process.env.E2E_OUT || path.join(__dirname, 'screenshots', 'fit');
fs.mkdirSync(OUT, { recursive: true });
const [W, H] = (process.env.FIT_SIZE || '375x553').split('x').map(Number); // iPhone SE in Safari: the smallest common case
const ONLY = (process.env.FIT_ONLY || '').split(',').filter(Boolean);
const [SHARD, SHARDS] = (process.env.E2E_SHARD || '0/1').split('/').map(Number);
const GAMES = ['truth_dare', 'dice', 'would_you_rather', 'strip', 'roleplay', 'tease_timer', 'know_me', 'never_have_i', 'two_truths', 'who_more',
  'tictactoe', 'connect4', 'draw_guess', 'date_night', 'battleship', 'dots_boxes', 'gomoku', 'memory_match', 'snakes_ladders', 'compat_quiz',
  'finish_sentence', 'story_builder', 'photo_hunt', 'rps', 'math_race', 'typing_race', 'reaction_race', 'game_2048', 'sudoku', 'air_hockey', 'flick_soccer'];
/** games that must never scroll at all, in any phase */
const LIVE = new Set(['tictactoe', 'connect4', 'draw_guess', 'battleship', 'dots_boxes', 'gomoku', 'memory_match', 'snakes_ladders', 'rps', 'math_race',
  'typing_race', 'reaction_race', 'game_2048', 'sudoku', 'air_hockey', 'flick_soccer']);
const START = ['دەستپێبکە', 'وشەیەکم بدەرێ', 'پرسیاری نوێ', 'ڕستەی نوێ', 'دابەشکردن', 'دابەشکردنی ڕۆڵەکان', 'گەڕی داهاتوو', 'ڕاستی', 'هەڵدان'];

const measure = () => {
  const vw = innerWidth, vh = innerHeight;
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== 'hidden'; };
  const room = document.querySelector('[data-testid="game-room"]') || document.body;
  let scroll = 0;
  for (const el of room.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    if (!/auto|scroll/.test(cs.overflowY) || !vis(el) || el.tagName === 'TEXTAREA') continue;
    scroll = Math.max(scroll, el.scrollHeight - el.clientHeight);
  }
  const hidden = [];
  for (const b of room.querySelectorAll('[role="button"],button,input,textarea')) {
    if (!vis(b) || b.getAttribute('aria-disabled') === 'true') continue;
    const r = b.getBoundingClientRect();
    if (r.bottom > vh + 1 || r.top < -1 || r.right > vw + 1 || r.left < -1) hidden.push((b.getAttribute('aria-label') || b.innerText || b.tagName).slice(0, 24).replace(/\n/g, ' '));
  }
  return { scroll, hidden, body: document.scrollingElement.scrollHeight - innerHeight };
};

(async () => {
  const { browser, A, B } = await couple({ width: W, height: H });
  let bad = 0;
  const rows = [];
  for (const g of GAMES.filter((x) => !ONLY.length || ONLY.includes(x)).filter((_, i) => i % SHARDS === SHARD)) {
    const row = { game: g };
    const note = async (p, who, phase) => {
      const m = await p.evaluate(measure);
      await p.screenshot({ path: path.join(OUT, `${g}-${phase}-${who}.png`) });
      const fail = m.body > 1 || (LIVE.has(g) ? m.scroll > 1 || m.hidden.length > 0 : false);
      if (fail) bad++;
      row[`${phase}-${who}`] = `${fail ? '✗' : '✓'}${m.scroll > 1 ? ` scroll ${m.scroll}` : ''}${m.hidden.length ? ` hidden[${m.hidden.join('|')}]` : ''}${m.body > 1 ? ` page ${m.body}` : ''}`;
    };
    try {
      await openGame(A, B, g);
      await A.waitForTimeout(900);
      await note(A, 'A', '1');
      await note(B, 'B', '1');
      let moved = false;
      for (const label of START) {
        const btn = A.getByText(label, { exact: true }).last();
        if (await btn.isVisible().catch(() => false)) { await btn.click({ timeout: 3000 }).catch(() => undefined); moved = true; break; }
      }
      if (g === 'battleship') {
        for (const p of [A, B]) { await p.getByText('هەڕەمەکی', { exact: true }).click(); await p.getByText('ئامادەم ✓', { exact: true }).click(); }
        moved = true;
      }
      if (g === 'date_night') await A.getByText('فیلمی هاوکات', { exact: true }).click();
      if (moved || g === 'air_hockey' || g === 'date_night') {
        await A.waitForTimeout(/reaction|air_hockey|2048|math|typing/.test(g) ? 4600 : 1200); // these count down first
        await note(A, 'A', '2');
        await note(B, 'B', '2');
      }
    } catch (e) {
      row.error = e.message.split('\n')[0];
      bad++;
      await A.screenshot({ path: path.join(OUT, `${g}-fail.png`) });
    }
    rows.push(row);
    console.log(JSON.stringify(row));
    await home(A, B);
  }
  for (const [n, p] of [['A', A], ['B', B]]) { console.log(n, 'errors:', p.errs.length ? p.errs.slice(0, 5).join('\n  ') : 'none'); if (p.errs.length) bad++; }
  console.log(bad ? `FIT: ${bad} problem(s)` : `FIT: all ${rows.length} games fit ${W}x${H}`);
  process.exitCode = bad ? 1 : 0;
  await browser.close();
})();
