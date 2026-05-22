#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_VIEWPORT = { w: 1280, h: 800 };
const projectArg = process.argv[2];
const projectPath = path.resolve(projectArg ? projectArg : process.cwd());

function log(message) {
  process.stderr.write(`[verify-detect] ${message}\n`);
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function getPortFromUrl(url) {
  try {
    const u = new URL(url);
    if (u.port) {
      return u.port;
    }
    return u.protocol === 'https:' ? '443' : '80';
  } catch {
    return '';
  }
}

function getStartCmdFromScripts(scripts) {
  if (typeof scripts?.dev === 'string' && scripts.dev.trim()) {
    return 'npm run dev';
  }
  if (typeof scripts?.start === 'string' && scripts.start.trim()) {
    return 'npm run start';
  }
  return 'npm run dev';
}

function makeResult(partial) {
  return {
    type: 'unknown',
    startCmd: '',
    url: '',
    cdpPort: null,
    readyWhen: '',
    viewport: DEFAULT_VIEWPORT,
    hint: '',
    ...partial
  };
}

function makeWebResult(url, startCmd) {
  const port = getPortFromUrl(url);
  return makeResult({
    type: 'web',
    startCmd,
    url,
    cdpPort: null,
    readyWhen: port ? `port:${port}` : '',
    hint: ''
  });
}

function printJson(result) {
  const finalResult = {
    ...result,
    viewport: result?.viewport ?? DEFAULT_VIEWPORT
  };
  process.stdout.write(`${JSON.stringify(finalResult)}\n`);
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function detectProject(targetPath) {
  const verifyPath = path.join(targetPath, '.spectrai', 'verify.json');
  if (await fileExists(verifyPath)) {
    try {
      const raw = await fs.readFile(verifyPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return makeResult({
          type: 'unknown',
          hint: '.spectrai/verify.json 必须是 JSON 对象'
        });
      }
      return {
        ...parsed,
        viewport: parsed.viewport ?? DEFAULT_VIEWPORT
      };
    } catch (error) {
      log(`无法解析 .spectrai/verify.json: ${error?.message || String(error)}`);
      return makeResult({
        type: 'unknown',
        hint: '.spectrai/verify.json 解析失败，请检查 JSON 格式'
      });
    }
  }

  const packageJsonPath = path.join(targetPath, 'package.json');
  if (!(await fileExists(packageJsonPath))) {
    return makeResult({
      type: 'unknown',
      hint: '未找到 package.json，仅支持 Node 项目'
    });
  }

  try {
    const raw = await fs.readFile(packageJsonPath, 'utf8');
    const pkg = JSON.parse(raw);
    const dependencies = pkg?.dependencies && typeof pkg.dependencies === 'object' ? pkg.dependencies : {};
    const devDependencies =
      pkg?.devDependencies && typeof pkg.devDependencies === 'object' ? pkg.devDependencies : {};
    const scripts = pkg?.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : {};

    const hasDep = (name) => hasOwn(dependencies, name) || hasOwn(devDependencies, name);
    const startCmd = getStartCmdFromScripts(scripts);
    const devScript = typeof scripts.dev === 'string' ? scripts.dev : '';

    if (hasDep('electron')) {
      return makeResult({
        type: 'electron',
        startCmd,
        cdpPort: 9222,
        readyWhen: 'port:9222',
        hint: '检测到 Electron 项目，请在启动参数中添加 --remote-debugging-port=9222 以便远程验证截图。'
      });
    }

    if (hasDep('vite')) {
      return makeWebResult('http://localhost:5173', startCmd);
    }

    if (hasDep('next')) {
      return makeWebResult('http://localhost:3000', startCmd);
    }

    if (hasDep('react-scripts')) {
      return makeWebResult('http://localhost:3000', 'npm start');
    }

    if (hasDep('@angular/cli')) {
      return makeWebResult('http://localhost:4200', startCmd);
    }

    if (hasDep('@vue/cli-service') || /(^|\s)vue(\s|$)/.test(devScript)) {
      return makeWebResult('http://localhost:8080', startCmd);
    }

    return makeResult({
      type: 'unknown',
      hint: '请在项目根创建 .spectrai/verify.json，示例: { type, startCmd, url, ... }'
    });
  } catch (error) {
    log(`无法解析 package.json: ${error?.message || String(error)}`);
    return makeResult({
      type: 'unknown',
      hint: 'package.json 解析失败，请检查 JSON 格式或在 .spectrai/verify.json 中显式配置'
    });
  }
}

(async () => {
  try {
    const result = await detectProject(projectPath);
    printJson(result);
  } catch (error) {
    log(`检测失败: ${error?.message || String(error)}`);
    printJson(
      makeResult({
        type: 'unknown',
        hint: '检测过程中出现异常，请检查项目结构或手动提供 .spectrai/verify.json'
      })
    );
  }
})();
