#!/usr/bin/env node

import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const MODULE_DIR =
  typeof import.meta.dirname === 'string'
    ? import.meta.dirname
    : path.dirname(fileURLToPath(import.meta.url));

const DETECT_SCRIPT = path.join(MODULE_DIR, 'verify-detect.mjs');
const CAPTURE_SCRIPT = path.join(MODULE_DIR, 'verify-capture.mjs');
const SHARE_SCRIPT = path.join(MODULE_DIR, 'share-file.mjs');
const DEFAULT_TIMEOUT = 60000;
const DEFAULT_VIEWPORT = { w: 1280, h: 800 };

let appChild = null;
let startedByUs = false;
let appStopRequested = false;

function log(message) {
  process.stderr.write(`[verify] ${message}\n`);
}

function printUsage() {
  const usage = [
    'Usage:',
    '  node tools/verify.mjs [--project .] [--skip-start] [--timeout 60000] [--title "my-shot"]',
    '',
    'Options:',
    '  --project <path>  Project path (default: current working directory)',
    '  --skip-start      Do not start app automatically',
    '  --timeout <ms>    App ready timeout in milliseconds (default: 60000)',
    '  --title <string>  Optional title used in screenshot filename',
    '  --help            Show this help message',
  ].join('\n');

  process.stdout.write(`${usage}\n`);
}

function parseArgs(argv) {
  const parsed = {
    project: process.cwd(),
    skipStart: false,
    timeout: DEFAULT_TIMEOUT,
    title: '',
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--project') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('Missing value for --project');
      }
      parsed.project = value;
      i += 1;
      continue;
    }

    if (arg === '--skip-start') {
      parsed.skipStart = true;
      continue;
    }

    if (arg === '--timeout') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('Missing value for --timeout');
      }

      const timeout = Number.parseInt(value, 10);
      if (!Number.isFinite(timeout) || timeout <= 0) {
        throw new Error('--timeout must be a positive integer');
      }

      parsed.timeout = timeout;
      i += 1;
      continue;
    }

    if (arg === '--title') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('Missing value for --title');
      }
      parsed.title = value;
      i += 1;
      continue;
    }

    if (arg === '--help' || arg === '-h') {
      parsed.help = true;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  parsed.project = path.resolve(parsed.project);
  return parsed;
}

function lastNonEmptyLine(text) {
  if (!text) return '';
  const lines = String(text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > 0 ? lines[lines.length - 1] : '';
}

function writePrefixed(text, prefix) {
  if (!text) return;
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  for (const line of lines) {
    if (line.length > 0) {
      process.stderr.write(`${prefix}${line}\n`);
    }
  }
}

function runNodeTool(scriptPath, args, options = {}) {
  const label = options.label || path.basename(scriptPath);
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: options.cwd || process.cwd(),
    env: options.env || process.env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  if (result.error) {
    throw new Error(`${label} failed to start: ${result.error.message}`);
  }

  if (result.stderr) {
    writePrefixed(result.stderr, `[${label}] `);
  }

  if (result.status !== 0) {
    if (result.stdout) {
      writePrefixed(result.stdout, `[${label}] `);
    }
    throw new Error(`${label} exited with code ${result.status}`);
  }

  return {
    stdout: result.stdout || '',
    stderr: result.stderr || '',
  };
}

function sanitizeTitle(input) {
  if (!input) return '';
  const sanitized = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  return sanitized;
}

function pipeAppOutput(stream) {
  if (!stream) return;
  let pending = '';

  stream.on('data', (chunk) => {
    pending += chunk.toString();
    let newlineIndex = pending.indexOf('\n');

    while (newlineIndex !== -1) {
      const line = pending.slice(0, newlineIndex).replace(/\r$/, '');
      if (line.length > 0) {
        process.stderr.write(`[app] ${line}\n`);
      }
      pending = pending.slice(newlineIndex + 1);
      newlineIndex = pending.indexOf('\n');
    }
  });

  stream.on('end', () => {
    const line = pending.replace(/\r$/, '').trim();
    if (line.length > 0) {
      process.stderr.write(`[app] ${line}\n`);
    }
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hasChildExited() {
  return Boolean(appChild && appChild.exitCode !== null);
}

function childExitHint() {
  if (!appChild) return 'app process not found';
  const code = appChild.exitCode;
  const signal = appChild.signalCode;
  return `app exited early (code=${code ?? 'null'}, signal=${signal ?? 'null'})`;
}

async function canConnectPort(port) {
  return await new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    let settled = false;

    const finish = (ok) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };

    socket.setTimeout(1200);
    socket.on('connect', () => finish(true));
    socket.on('timeout', () => finish(false));
    socket.on('error', () => finish(false));
  });
}

async function waitForPortReady(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (hasChildExited()) {
      throw new Error(childExitHint());
    }

    const ok = await canConnectPort(port);
    if (ok) {
      return;
    }

    await delay(500);
  }

  throw new Error(`timeout waiting for port:${port} (${timeoutMs}ms)`);
}

async function waitFallbackReady(timeoutMs) {
  const fallbackMs = 10000;
  const deadline = Date.now() + timeoutMs;
  const target = Date.now() + fallbackMs;

  while (Date.now() < target) {
    if (hasChildExited()) {
      throw new Error(childExitHint());
    }

    if (Date.now() >= deadline) {
      throw new Error(`timeout waiting app ready (${timeoutMs}ms)`);
    }

    await delay(250);
  }
}

async function waitForReady(readyWhen, timeoutMs) {
  const portMatch = /^port:(\d+)$/.exec(String(readyWhen || '').trim());
  if (portMatch) {
    const port = Number.parseInt(portMatch[1], 10);
    log(`waiting for ${readyWhen} ...`);
    await waitForPortReady(port, timeoutMs);
    return;
  }

  log(`unsupported readyWhen="${readyWhen}", fallback to fixed 10s wait`);
  await waitFallbackReady(timeoutMs);
}

function stopAppProcess(reason = '') {
  if (!startedByUs || !appChild || appStopRequested) {
    return;
  }

  appStopRequested = true;
  const child = appChild;

  if (child.exitCode !== null || child.signalCode) {
    startedByUs = false;
    appChild = null;
    return;
  }

  const pid = child.pid;
  if (!pid) {
    startedByUs = false;
    appChild = null;
    return;
  }

  log(`stopping app process pid=${pid}${reason ? ` (${reason})` : ''}`);

  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
        stdio: 'ignore',
      });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore cleanup failure
    }
  } finally {
    startedByUs = false;
    appChild = null;
  }
}

function setupSignalHandlers() {
  process.once('SIGINT', () => {
    log('received SIGINT, cleaning up...');
    stopAppProcess('SIGINT');
    process.exit(130);
  });

  process.once('SIGTERM', () => {
    log('received SIGTERM, cleaning up...');
    stopAppProcess('SIGTERM');
    process.exit(143);
  });

  process.once('exit', () => {
    stopAppProcess('process-exit');
  });
}

function parseDetectResult(stdout) {
  const line = lastNonEmptyLine(stdout);
  if (!line) {
    throw new Error('verify-detect output is empty');
  }

  let parsed;
  try {
    parsed = JSON.parse(line);
  } catch (error) {
    throw new Error(`verify-detect output is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('verify-detect JSON must be an object');
  }

  return parsed;
}

function buildCaptureArgs(detect, outPath) {
  if (detect.type === 'web') {
    if (!detect.url) {
      throw new Error('detect result missing "url" for web mode');
    }

    const viewport = detect.viewport && typeof detect.viewport === 'object' ? detect.viewport : DEFAULT_VIEWPORT;
    const width = Number.isFinite(Number(viewport.w)) ? Number(viewport.w) : DEFAULT_VIEWPORT.w;
    const height = Number.isFinite(Number(viewport.h)) ? Number(viewport.h) : DEFAULT_VIEWPORT.h;

    return ['--mode', 'web', '--url', String(detect.url), '--out', outPath, '--width', String(width), '--height', String(height)];
  }

  if (detect.type === 'electron') {
    const cdpPort = Number.isFinite(Number(detect.cdpPort)) ? Number(detect.cdpPort) : 9222;
    return ['--mode', 'electron', '--cdp', String(cdpPort), '--out', outPath];
  }

  throw new Error(`unsupported detect.type: ${detect.type}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  setupSignalHandlers();

  log(`project=${args.project}`);

  log('step 1/4: running verify-detect...');
  const detectRun = runNodeTool(DETECT_SCRIPT, [args.project], {
    cwd: args.project,
    label: 'verify-detect',
  });
  const detect = parseDetectResult(detectRun.stdout);

  if (detect.type === 'unknown') {
    const hint = typeof detect.hint === 'string' && detect.hint.trim() ? detect.hint : 'project type unknown, please configure .spectrai/verify.json';
    process.stderr.write(`${hint}\n`);
    process.exit(2);
  }

  log(`detected type=${detect.type}`);

  try {
    if (!args.skipStart) {
      if (!detect.startCmd || !String(detect.startCmd).trim()) {
        throw new Error('detect result missing "startCmd"');
      }

      log(`step 2/4: starting app with "${detect.startCmd}" ...`);
      appChild = spawn(String(detect.startCmd), {
        cwd: args.project,
        shell: true,
        env: process.env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      startedByUs = true;
      appStopRequested = false;

      appChild.on('error', (error) => {
        log(`app process error: ${error instanceof Error ? error.message : String(error)}`);
      });

      pipeAppOutput(appChild.stdout);
      pipeAppOutput(appChild.stderr);

      await waitForReady(detect.readyWhen, args.timeout);
      log('app is ready');
    } else {
      log('step 2/4: skip start enabled');
    }

    const titleSlug = sanitizeTitle(args.title);
    const filename = titleSlug
      ? `spectrai-verify-${titleSlug}-${Date.now()}.png`
      : `spectrai-verify-${Date.now()}.png`;
    const tmpFile = path.join(os.tmpdir(), filename);

    log('step 3/4: capturing screenshot...');
    const captureArgs = buildCaptureArgs(detect, tmpFile);
    const captureRun = runNodeTool(CAPTURE_SCRIPT, captureArgs, {
      cwd: args.project,
      label: 'verify-capture',
    });

    const screenshotPath = lastNonEmptyLine(captureRun.stdout) || tmpFile;
    log(`screenshot saved: ${screenshotPath}`);

    if (!process.env.SPECTRAI_API_TOKEN || !process.env.SPECTRAI_API_TOKEN.trim()) {
      throw new Error('missing SPECTRAI_API_TOKEN, please export it and retry');
    }

    log('step 4/4: uploading screenshot...');
    const shareRun = runNodeTool(SHARE_SCRIPT, [screenshotPath], {
      cwd: args.project,
      label: 'share-file',
      env: process.env,
    });

    const url = lastNonEmptyLine(shareRun.stdout);
    if (!url) {
      throw new Error('share-file returned empty URL');
    }

    log('done');
    process.stdout.write(`${url}\n`);
  } finally {
    stopAppProcess('finalize');
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  log(`failed: ${message}`);
  stopAppProcess('error');
  process.exit(1);
});
