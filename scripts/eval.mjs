import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// npm run eval: the repo's evals/ through sidecut-eval, from the checker this repo pins (in
// sidecut-agentskills's own repo, its build). `npm run eval -- --help` says which runner and flags.
const root = fileURLToPath(new URL('../', import.meta.url));
const pinned = join(root, 'node_modules', 'sidecut-agentskills', 'bin', 'eval.mjs');
const cli = existsSync(pinned) ? pinned : join(root, 'bin', 'eval.mjs');
if (!existsSync(cli)) {
  console.error('The eval runner is missing. Run npm install, then npm run eval again.');
  process.exit(1);
}
const result = spawnSync(process.execPath, [cli, root, ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
