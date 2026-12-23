// Creates the couple's accounts directly in your database.
// The password is read at run time and is never stored in the repository.
//
//   DILDAR_PASSWORD='your password' npm run seed -- Sima Mohammed
//   Change the password of existing accounts (and sign them out everywhere):
//   DILDAR_PASSWORD='new password' npm run seed -- --reset Sima Mohammed
//   (add --local to use the local test database instead of your Cloudflare one)
import { pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const local = args.includes('--local');
const persist = args.find((a) => a.startsWith('--persist-to='))?.split('=')[1]; // separate local databases for the parallel tests
const reset = args.includes('--reset');
const names = args.filter((a) => !a.startsWith('--'));
const password = process.env.DILDAR_PASSWORD;
if (!password || names.length < 1) {
  console.error("Usage: DILDAR_PASSWORD='password' npm run seed -- Name1 Name2 [--local]");
  process.exit(1);
}
if (password.length < 8) {
  console.warn(`Note: this password has only ${password.length} characters. Longer is safer, since anyone on the internet can try to sign in.`);
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const stmts = [];
for (const name of names) {
  const id = randomUUID();
  const username = name.trim().toLowerCase();
  const salt = randomBytes(16).toString('base64url');
  const iterations = 100_000; // must match server/src/auth.ts
  // same recipe as the Worker: PBKDF2-SHA256 over the NFKC-normalised password, salt used as text
  const hash = pbkdf2Sync(Buffer.from(password.normalize('NFKC')), Buffer.from(salt), iterations, 32, 'sha256').toString('base64');
  if (reset) {
    stmts.push(
      `UPDATE users SET password_hash = ${q(hash)}, salt = ${q(salt)}, iterations = ${iterations} WHERE email = ${q(username)};`,
      `DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email = ${q(username)});`,
      `DELETE FROM login_attempts WHERE email = ${q(username)};`,
    );
  } else {
    stmts.push(
      `INSERT INTO users (id, email, password_hash, salt, iterations) VALUES (${q(id)}, ${q(username)}, ${q(hash)}, ${q(salt)}, ${iterations});`,
      `INSERT INTO profiles (user_id, display_name) VALUES (${q(id)}, ${q(name.trim())});`,
      `INSERT INTO devices (user_id) VALUES (${q(id)});`,
    );
  }
}

const dir = mkdtempSync(join(tmpdir(), 'dildar-seed-'));
const file = join(dir, 'seed.sql');
writeFileSync(file, stmts.join('\n'));
try {
  execFileSync('npx', ['wrangler', 'd1', 'execute', 'dildar', local ? '--local' : '--remote', ...(local && persist ? ['--persist-to', persist] : []), '--yes', '--file', file], { stdio: 'inherit' });
  console.log(`\n${reset ? 'Password changed for' : 'Created'} ${names.length} account(s): ${names.map((n) => n.trim().toLowerCase()).join(', ')}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
