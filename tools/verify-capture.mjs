#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer';

const DEFAULT_WIDTH = 1280;
const DEFAULT_HEIGHT = 800;
const DEFAULT_WAIT = 1000;
const DEFAULT_CDP_PORT = 9222;
const ELECTRON_CONNECT_ERROR = '无法连接 Electron，请确保启动时加了 --remote-debugging-port=9222 并处于运行中';

function printUsage() {
  const usage = [
    '用法:',
    '  node tools/verify-capture.mjs --mode web --url <url> --out <file> [--width 1280 --height 800] [--full-page] [--wait 1000] [--selector "#root"]',
    '  node tools/verify-capture.mjs --mode electron --cdp 9222 --out <file> [--width 1280 --height 800] [--wait 1000] [--selector "#root"]',
  ].join('\n');
  process.stderr.write(`${usage}\n`);
}

function parsePositiveInt(name, value, fallback) {
  if (value === undefined) return fallback;
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`参数 --${name} 必须是正整数`);
  }
  return parsed;
}

function parseNonNegativeInt(name, value, fallback) {
  if (value === undefined) return fallback;
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`参数 --${name} 必须是大于等于 0 的整数`);
  }
  return parsed;
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function screenshotWeb({ url, outPath, width, height, fullPage, wait, selector }) {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width, height });
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });

    if (wait > 0) {
      await waitMs(wait);
    }

    if (selector) {
      const element = await page.$(selector);
      if (!element) {
        throw new Error(`未找到选择器: ${selector}`);
      }
      await element.screenshot({ path: outPath });
    } else {
      await page.screenshot({ path: outPath, fullPage });
    }
  } finally {
    await browser.close();
  }
}

async function resolveElectronWsEndpoint(cdpPort) {
  const endpointUrl = `http://127.0.0.1:${cdpPort}/json/version`;
  let response;

  try {
    response = await fetch(endpointUrl);
  } catch {
    throw new Error(ELECTRON_CONNECT_ERROR);
  }

  if (!response.ok) {
    throw new Error(ELECTRON_CONNECT_ERROR);
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error(ELECTRON_CONNECT_ERROR);
  }

  if (!payload?.webSocketDebuggerUrl) {
    throw new Error(ELECTRON_CONNECT_ERROR);
  }

  return payload.webSocketDebuggerUrl;
}

async function screenshotElectron({ cdpPort, outPath, wait, selector }) {
  const ws = await resolveElectronWsEndpoint(cdpPort);

  let browser;
  try {
    browser = await puppeteer.connect({ browserWSEndpoint: ws });

    const pages = await browser.pages();
    const page = pages.find((item) => !item.url().startsWith('devtools://'));

    if (!page) {
      throw new Error('未找到可截图页面，请确认 Electron 窗口已打开');
    }

    if (wait > 0) {
      await waitMs(wait);
    }

    if (selector) {
      const element = await page.$(selector);
      if (!element) {
        throw new Error(`未找到选择器: ${selector}`);
      }
      await element.screenshot({ path: outPath });
    } else {
      await page.screenshot({ path: outPath });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (
      message.includes('ECONNREFUSED') ||
      message.includes('connect') ||
      message.includes('Target closed') ||
      message.includes('WebSocket')
    ) {
      throw new Error(ELECTRON_CONNECT_ERROR);
    }
    throw error;
  } finally {
    if (browser) {
      browser.disconnect();
    }
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      mode: { type: 'string' },
      url: { type: 'string' },
      cdp: { type: 'string' },
      out: { type: 'string' },
      width: { type: 'string' },
      height: { type: 'string' },
      wait: { type: 'string' },
      selector: { type: 'string' },
      'full-page': { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
    strict: true,
    allowPositionals: false,
  });

  if (values.help) {
    printUsage();
    process.exit(0);
  }

  const mode = values.mode;
  const out = values.out;

  if (!mode || !['web', 'electron'].includes(mode)) {
    throw new Error('参数 --mode 必须是 web 或 electron');
  }

  if (!out) {
    throw new Error('缺少必填参数 --out');
  }

  const width = parsePositiveInt('width', values.width, DEFAULT_WIDTH);
  const height = parsePositiveInt('height', values.height, DEFAULT_HEIGHT);
  const wait = parseNonNegativeInt('wait', values.wait, DEFAULT_WAIT);
  const selector = values.selector;
  const fullPage = Boolean(values['full-page']);

  const outPath = path.resolve(process.cwd(), out);
  await fs.mkdir(path.dirname(outPath), { recursive: true });

  if (mode === 'web') {
    if (!values.url) {
      throw new Error('web 模式缺少必填参数 --url');
    }
    await screenshotWeb({
      url: values.url,
      outPath,
      width,
      height,
      fullPage,
      wait,
      selector,
    });
  } else {
    const cdpPort = parsePositiveInt('cdp', values.cdp, DEFAULT_CDP_PORT);
    if (fullPage) {
      process.stderr.write('[verify-capture] --full-page 仅在 web 模式生效，已忽略\n');
    }

    await screenshotElectron({
      cdpPort,
      outPath,
      wait,
      selector,
    });
  }

  process.stdout.write(`${outPath}\n`);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
