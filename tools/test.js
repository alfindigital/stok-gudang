// Menjalankan semua tes dua kali: zona waktu Jakarta dan zona waktu di belakang UTC.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const files = readdirSync(new URL('../tests', import.meta.url)).filter((f) => f.endsWith('.test.js')).map((f) => 'tests/' + f);

for (const TZ of ['Asia/Jakarta', 'America/New_York']) {
  console.log(`\n=== Zona waktu ${TZ} ===`);
  const run = spawnSync(process.execPath, ['--test', ...files], { cwd: root, stdio: 'inherit', env: { ...process.env, TZ } });
  if (run.status !== 0) process.exit(run.status || 1);
}
