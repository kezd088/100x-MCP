import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = resolve(root, 'dist/site');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
execFileSync('git', ['archive', '--format=tar.gz', '-o', resolve(out, '100x-mcp.tar.gz'), 'HEAD', '.agents', '.claude-plugin', 'plugins'], { cwd: root, stdio: 'inherit' });
for (const file of ['install.sh', 'install.ps1', 'INSTALL.md']) copyFileSync(resolve(root, file), resolve(out, file));
console.log(`已生成 ${out}`);
