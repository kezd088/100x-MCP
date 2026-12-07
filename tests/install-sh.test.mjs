// install.sh 的检查链测试：用替身 codex 与隔离的 CODEX_HOME，不碰本机真实 Codex 配置。
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const installer = resolve(root, 'install.sh');

function bashAvailable() {
  try { execFileSync('bash', ['-c', 'exit 0'], { stdio: 'ignore' }); return true; } catch { return false; }
}
// bash 的 PATH 只认 POSIX 形式，Windows 盘符里的冒号会被当成分隔符。
const posix = path => path.replace(/^([A-Za-z]):/, (_, drive) => '/' + drive.toLowerCase()).replace(/\\/g, '/');

const enabled = bashAvailable();
await mkdir(resolve(root, 'work/tests'), { recursive: true });
const folder = enabled ? await mkdtemp(resolve(root, 'work/tests/install-')) : '';
const plugin = resolve(folder, 'plugin');
let site = '';

if (enabled) {
  for (const dir of ['bin', 'codex-home', 'plugin/.codex-plugin', 'plugin/scripts', 'plugin/skills/100x-creative',
    'package/.agents/plugins', 'package/plugins/100x', 'site']) {
    await mkdir(resolve(folder, dir), { recursive: true });
  }
  for (const file of ['plugin.json', 'mcp.json', '.codex-plugin/plugin.json', 'skills/100x-creative/SKILL.md']) {
    await writeFile(resolve(plugin, file), '{}');
  }
  await writeFile(resolve(plugin, 'scripts/bridge.mjs'), '');
  await writeFile(resolve(plugin, 'scripts/connect.mjs'), 'console.log("[stub] 授权向导已启动");');
  await writeFile(resolve(folder, 'package/.agents/plugins/marketplace.json'), '{"name":"100x"}');
  await writeFile(resolve(folder, 'package/plugins/100x/plugin.json'), '{"version":"9.9.9"}');
  execFileSync('tar', ['-czf', posix(resolve(folder, 'site/100x-mcp.tar.gz')), '-C', posix(resolve(folder, 'package')), '.agents', 'plugins']);
  const stub = ['#!/usr/bin/env bash',
    '[ -z "${STUB_LOG:-}" ] || printf \'%s\\n\' "$*" >> "$STUB_LOG"',
    'elsewhere() { [ -n "${STUB_ELSEWHERE:-}" ] && [ -f "$STUB_ELSEWHERE" ]; }',
    'case "$*" in',
    '  "--version") echo "codex-cli ${STUB_CODEX_VERSION:-0.155.1}" ;;',
    '  "plugin add --help") exit 0 ;;',
    '  "plugin marketplace list --json") if elsewhere; then echo \'{"marketplaces":[{"name":"100x","marketplaceSource":{"sourceType":"git","source":"https://github.com/kezd088/100x-MCP.git"}}]}\'; else echo \'{"marketplaces":[]}\'; fi ;;',
    '  "plugin marketplace remove 100x") rm "$STUB_ELSEWHERE" ;;',
    '  "plugin marketplace add "*) if elsewhere; then echo "Error: marketplace \'100x\' is already added from a different source; remove it before adding this source" >&2; exit 1; fi',
    '    echo "{\\"marketplaceName\\":\\"${STUB_MARKETPLACE:-100x}\\"}" ;;',
    `  "plugin add 100x@100x --json") echo "{\\"pluginId\\":\\"100x@100x\\",\\"installedPath\\":\\"${posix(plugin)}\\",\\"version\\":\\"9.9.9\\"}" ;;`,
    '  "plugin list --marketplace 100x --json") echo "{\\"installed\\":[{\\"pluginId\\":\\"100x@100x\\",\\"enabled\\":${STUB_ENABLED:-true}}]}" ;;',
    '  *) echo "stub: unexpected $*" >&2; exit 1 ;;', 'esac', ''].join('\n');
  await writeFile(resolve(folder, 'bin/codex'), stub);
  await chmod(resolve(folder, 'bin/codex'), 0o755);

  const archive = await readFile(resolve(folder, 'site/100x-mcp.tar.gz'));
  const server = createServer((request, response) => {
    if (request.url === '/100x-mcp.tar.gz') { response.writeHead(200); response.end(archive); return; }
    response.writeHead(404); response.end();
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  site = `http://127.0.0.1:${server.address().port}`;
  test.after(() => server.close());
}

let counter = 0;
async function sandbox() {
  const home = resolve(folder, 'home-' + ++counter);
  await mkdir(home, { recursive: true });
  const data = process.platform === 'darwin' ? resolve(home, 'Library/Application Support/100x') : resolve(home, '.local/share/100x');
  return { home, data, target: resolve(data, 'marketplace'), log: resolve(folder, `codex-${counter}.log`) };
}

async function install(args = [], env = {}, box) {
  const { home, log } = box || await sandbox();
  return new Promise((done, reject) => {
    const child = spawn('bash', [posix(installer), ...args], {
      env: {
        ...process.env, PATH: posix(resolve(folder, 'bin')) + ':' + process.env.PATH, CODEX_HOME: resolve(folder, 'codex-home'),
        HOME: posix(home), XDG_DATA_HOME: '', STUB_LOG: log, no_proxy: '*', NO_PROXY: '*', ...env,
      },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    child.on('error', reject).on('close', status => done({ status, stdout, stderr }));
  });
}

const local = () => ['--source', posix(folder)];
const calls = async log => existsSync(log) ? (await readFile(log, 'utf8')).trim().split('\n') : [];

test('安装成功时回读版本与启用状态', { skip: !enabled && '需要 bash' }, async () => {
  const result = await install(local());
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /100x 9\.9\.9 已安装并启用。/);
  assert.match(result.stdout, /发送「连接 100x」/);
});

test('--connect 在安装成功后才进入授权向导', { skip: !enabled && '需要 bash' }, async () => {
  const result = await install([...local(), '--connect']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /\[stub\] 授权向导已启动/);
});

test('来源不是 100x 插件目录就停下', { skip: !enabled && '需要 bash' }, async () => {
  const result = await install(local(), { STUB_MARKETPLACE: 'attacker' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /来源不是 100x 插件目录/);
});

test('Codex 版本低于 0.155.1 不安装', { skip: !enabled && '需要 bash' }, async () => {
  const result = await install(local(), { STUB_CODEX_VERSION: '0.155.0' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /0\.155\.1 或更新版本/);
});

test('插件没启用不算安装成功', { skip: !enabled && '需要 bash' }, async () => {
  const result = await install(local(), { STUB_ENABLED: 'false' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /尚未启用/);
});

test('未知参数不吞掉，直接报错退出', { skip: !enabled && '需要 bash' }, async () => {
  const result = await install(['--oops']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /未知参数/);
});

test('从站点下载插件包，整个替换固定目录后交给 Codex 登记', { skip: !enabled && '需要 bash' }, async () => {
  const box = await sandbox();
  await mkdir(box.target, { recursive: true });
  await writeFile(resolve(box.target, 'stale.txt'), 'old');
  const result = await install(['--source', `${site}/100x-mcp.tar.gz`], {}, box);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(existsSync(resolve(box.target, '.agents/plugins/marketplace.json')));
  assert.ok(existsSync(resolve(box.target, 'plugins/100x/plugin.json')));
  assert.equal(existsSync(resolve(box.target, 'stale.txt')), false);
  assert.deepEqual(await readdir(box.data), ['marketplace']);
  assert.ok((await calls(box.log)).includes(`plugin marketplace add ${posix(box.target)} --json`));
});

test('100x 已从别的来源登记时，先移除旧登记再登记', { skip: !enabled && '需要 bash' }, async () => {
  const box = await sandbox();
  const elsewhere = resolve(folder, `elsewhere-${counter}`);
  await writeFile(elsewhere, '');
  const result = await install(['--source', `${site}/100x-mcp.tar.gz`], { STUB_ELSEWHERE: elsewhere }, box);
  assert.equal(result.status, 0, result.stderr);
  const add = `plugin marketplace add ${posix(box.target)} --json`;
  assert.deepEqual((await calls(box.log)).filter(line => line.startsWith('plugin marketplace')),
    [add, 'plugin marketplace list --json', 'plugin marketplace remove 100x', add]);
  assert.match(result.stdout, /100x 9\.9\.9 已安装并启用。/);
});

test('插件包下载失败就停下，不登记、不动原有固定目录', { skip: !enabled && '需要 bash' }, async () => {
  const box = await sandbox();
  await mkdir(box.target, { recursive: true });
  await writeFile(resolve(box.target, 'keep.txt'), 'installed');
  const result = await install(['--source', `${site}/missing.tar.gz`], {}, box);
  assert.notEqual(result.status, 0);
  assert.equal((await calls(box.log)).some(line => line.startsWith('plugin marketplace add')), false);
  assert.equal(await readFile(resolve(box.target, 'keep.txt'), 'utf8'), 'installed');
  assert.deepEqual(await readdir(box.data), ['marketplace']);
});
