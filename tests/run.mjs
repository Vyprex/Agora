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

function parseComparedCount(output, unit) {
  const match = output.match(new RegExp(`\\b(\\d+)\\s+${unit} compared\\b`));
  return match ? Number(match[1]) : null;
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
  const tokensCount = parseComparedCount(tokensRes.output, 'tokens');
  if (tokensRes.code !== 0 || tokensCount === null || tokensCount <= 0) {
    if (tokensRes.code === 0) {
      console.error(
        tokensCount === null
          ? 'tokens.mjs did not print a "<n> tokens compared" count line.'
          : `tokens.mjs compared ${tokensCount} tokens (expected > 0).`
      );
    }
    exitCode = tokensRes.code || 1;
  }

  let alignRes = await runStep('house-style align.mjs', [alignScript, pageUrl], { capture: true });
  let alignCount = parseComparedCount(alignRes.output, 'pairs');
  if (alignRes.code === 0 && (alignCount === null || alignCount <= 0)) {
    alignRes = await runStep('house-style align.mjs (retry after cold load)', [alignScript, pageUrl], { capture: true });
    alignCount = parseComparedCount(alignRes.output, 'pairs');
  }
  if (alignRes.code !== 0 || alignCount === null || alignCount <= 0) {
    if (alignRes.code === 0) {
      console.error(
        alignCount === null
          ? 'align.mjs did not print a "<n> pairs compared" count line.'
          : `align.mjs compared ${alignCount} pairs (expected > 0).`
      );
    }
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
