// Full end-to-end check on Cloudflare's local runtime:
// build the web app → fresh local D1 → `wrangler dev` → two browsers pair, chat, play, snap.
// Needs Playwright with Chromium (npx playwright install chromium).
//   node e2e/run.mjs          the whole flow (flow.cjs)
//   node e2e/run.mjs fit      every game must fit a small phone (fit.cjs), split over 4 local servers
//   node e2e/run.mjs play     plays the live games on two phones (play.cjs)
//   SKIP_BUILD=1 reuses dist/ · SHARDS=1 runs the fit check one by one
import { execSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';

const env = { ...process.env, EXPO_NO_TELEMETRY: '1', CI: '1', WRANGLER_SEND_METRICS: 'false', EXPO_PUBLIC_API_URL: '' };
const script = ['fit', 'play'].includes(process.argv[2]) ? process.argv[2] : 'flow';
const shards = script === 'flow' ? 1 : Number(process.env.SHARDS || 4);
if (!process.env.SKIP_BUILD) execSync('npx expo export --platform web --output-dir dist', { stdio: 'inherit', env });

const run = (cmd, extra = {}) =>
  new Promise((ok, no) => {
    const p = spawn(cmd, { shell: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...env, ...extra } });
    let log = '';
    const eat = (d) => { log += d; if (extra.LIVE) process.stdout.write(d); };
    p.stdout.on('data', eat);
    p.stderr.on('data', eat);
    p.on('close', (code) => (code ? no(new Error(`${cmd}\n${extra.LIVE ? '' : log}`)) : ok(log)));
  });

/** one isolated server with its own database, plus the browser script against it */
async function shard(i) {
  const state = `.wrangler/e2e-${i}`;
  const port = 8787 + i;
  rmSync(state, { recursive: true, force: true });
  mkdirSync(state, { recursive: true });
  await run(`npx wrangler d1 migrations apply dildar --local --persist-to ${state}`);
  await run(`node server/seed.mjs Sima Mohammed --local --persist-to=${state}`, { DILDAR_PASSWORD: 'e2e-test-password' });
  const dev = spawn('npx', ['wrangler', 'dev', '--port', String(port), '--inspector-port', String(9300 + i), '--ip', '127.0.0.1', '--persist-to', state], { env, stdio: 'ignore', detached: true });
  try {
    const base = `http://127.0.0.1:${port}/`;
    for (let n = 0; n < 60; n++) {
      if (await fetch(`${base}api/health`).then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    await run(`node e2e/${script}.cjs`, { E2E_URL: base, E2E_STATE: state, E2E_SHARD: `${i}/${shards}`, LIVE: '1' });
  } finally {
    try {
      process.kill(-dev.pid);
    } catch {
      // already stopped
    }
  }
}

const results = await Promise.allSettled(Array.from({ length: shards }, (_, i) => shard(i)));
const failed = results.filter((r) => r.status === 'rejected');
failed.forEach((r) => console.error(r.reason.message));
process.exit(failed.length ? 1 : 0);
