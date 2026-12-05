// Runs the prototype house checks (tokens.mjs and align.mjs, unchanged) and the Playwright UI
// suite against one ephemeral serve.mjs instance bound to a free loopback port.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const houseChecksDir = resolve(repoRoot, '..', '..', 'house-style', 'checks');
const serveScript = resolve(repoRoot, 'ui', 'house-kit', 'tools', 'serve.mjs');
const kitCss = resolve(repoRoot, 'ui', 'house-kit', 'kit.css');
const playwrightCli = resolve(repoRoot, 'node_modules', 'playwright', 'cli.js');

function startServer() {
  return new Promise((ok, fail) => {
    const child = spawn(process.execPath, [serveScript, '0'], {
      cwd: repoRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      fail(new Error(`serve.mjs did not report a port within 10 s (output: ${out.trim()})`));
    }, 10_000);

    child.stdout.on('data', chunk => {
      out += chunk.toString('utf8');
      const m = out.match(/http:\/\/(?:localhost|127\.0\.0\.1):(\d+)\//);
      if (m && !settled) {
        settled = true;
        clearTimeout(timer);
        ok({ child, url: `http://127.0.0.1:${m[1]}` });
      }
    });
    child.stderr.on('data', chunk => {
      out += chunk.toString('utf8');
    });
    child.on('exit', code => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        fail(new Error(`serve.mjs exited early with code ${code}: ${out.trim()}`));
      }
    });
  });
}

function runStep(label, args, { env = {}, capture = false } = {}) {
  return new Promise((ok, fail) => {
    console.log(`\n=== ${label} ===`);
    const child = spawn(process.execPath, args, {
      cwd: repoRoot,
      stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
      env: { ...process.env, ...env },
    });
    let output = '';
    if (capture) {
      child.stdout.on('data', chunk => {
        const text = chunk.toString('utf8');
        output += text;
        process.stdout.write(text);
      });
      child.stderr.on('data', chunk => {
        const text = chunk.toString('utf8');
        output += text;
        process.stderr.write(text);
      });
    }
    child.on('error', fail);
    child.on('exit', code => ok({ code: code ?? 1, output }));
  });
}

const extraPwArgs = process.argv.slice(2);
const server = await startServer();
let exitCode = 0;

try {
  const pageUrl = `${server.url}/index.html`;
  const tokensScript = resolve(houseChecksDir, 'tokens.mjs');
  const alignScript = resolve(houseChecksDir, 'align.mjs');

  if (!existsSync(tokensScript) || !existsSync(alignScript)) {
    throw new Error(`House checks not found at ${houseChecksDir}`);
  }

  const tokensRes = await runStep('house-style tokens.mjs', [tokensScript, pageUrl, kitCss], { capture: true });
  if (tokensRes.code !== 0 || /\b0 tokens compared\b/.test(tokensRes.output)) {
    if (tokensRes.code === 0) console.error('tokens.mjs compared 0 tokens (page did not finish loading).');
    exitCode = tokensRes.code || 1;
  }

  let alignRes = await runStep('house-style align.mjs', [alignScript, pageUrl], { capture: true });
  if (alignRes.code === 0 && /\b0 pairs compared\b/.test(alignRes.output)) {
    alignRes = await runStep('house-style align.mjs (retry after cold load)', [alignScript, pageUrl], { capture: true });
  }
  if (alignRes.code !== 0 || /\b0 pairs compared\b/.test(alignRes.output)) {
    if (alignRes.code === 0) console.error('align.mjs compared 0 pairs (page did not finish loading).');
    if (exitCode === 0) exitCode = alignRes.code || 1;
  }

  const pwRes = await runStep(
    'Playwright UI suite',
    [playwrightCli, 'test', ...extraPwArgs],
    { env: { AGORA_BASE_URL: server.url } }
  );
  if (pwRes.code !== 0 && exitCode === 0) exitCode = pwRes.code;
} finally {
  server.child.kill();
}

process.exit(exitCode);
