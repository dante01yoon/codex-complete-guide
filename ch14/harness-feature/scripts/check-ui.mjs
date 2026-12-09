import { once } from 'node:events';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { devServerUrl, startDevServer } from '../src/dev-server.ts';

const profiles = [
  { name: 'mobile', viewport: { width: 390, height: 844 }, isMobile: true },
  { name: 'desktop', viewport: { width: 1440, height: 900 }, isMobile: false },
];
const timeout = 15_000;

async function inspectPage(browser, url, output, { name, viewport, isMobile }) {
  const context = await browser.newContext({ viewport, isMobile, hasTouch: isMobile });
  try {
    const page = await context.newPage();
    const consoleLogs = [];
    const errors = [];
    page.on('console', (message) => {
      consoleLogs.push({ level: message.type(), text: message.text() });
    });
    page.on('pageerror', (error) => errors.push({ type: 'javascript', text: error.message }));
    page.on('requestfailed', (request) => {
      errors.push({ type: 'network', url: request.url(), text: request.failure()?.errorText });
    });
    page.on('response', (response) => {
      if (response.status() >= 400) {
        errors.push({ type: 'http', url: response.url(), status: response.status() });
      }
    });

    let httpStatus = null;
    let title = null;
    try {
      const response = await page.goto(url, { waitUntil: 'load', timeout });
      httpStatus = response?.status() ?? null;
      title = await page.title();
    } catch (error) {
      errors.push({ type: 'navigation', text: error.message });
    }

    let screenshot = join(output, `${name}.png`);
    try {
      await page.screenshot({ path: screenshot, timeout });
    } catch (error) {
      errors.push({ type: 'screenshot', text: error.message });
      screenshot = null;
    }

    const consoleErrors = consoleLogs.filter(({ level }) => level === 'error').length;
    return {
      name, viewport, url: page.url(), title, httpStatus, screenshot,
      status: errors.length || consoleErrors ? 'FAIL' : 'PASS',
      errors: [...errors],
      console: [...consoleLogs],
    };
  } finally {
    await context.close();
  }
}

async function main() {
  const target = process.argv[2] ? new URL(process.argv[2]) : null;
  if (target && !['http:', 'https:'].includes(target.protocol)) {
    throw new Error('검사할 URL은 http:// 또는 https://로 시작해야 합니다.');
  }

  const server = target ? null : startDevServer();
  try {
    if (server) await once(server, 'listening');
    const url = target?.href ?? devServerUrl(server);
    const output = await mkdtemp(join(tmpdir(), 'ev-ui-check-'));
    const browser = await chromium.launch({ channel: 'chrome', timeout });
    try {
      const results = [];
      console.log(`검사 대상 ${url}`);
      for (const profile of profiles) {
        const result = await inspectPage(browser, url, output, profile);
        results.push(result);
        const { width, height } = result.viewport;
        const warnings = result.console.filter(({ level }) => level === 'warning').length;
        const consoleErrors = result.console.filter(({ level }) => level === 'error').length;
        console.log(`${result.status} ${profile.name} ${width}×${height} | HTTP ${result.httpStatus ?? '미확인'}`
          + ` | 브라우저 오류 ${result.errors.length} | 콘솔 ${result.console.length}건 (오류 ${consoleErrors}, 경고 ${warnings})`);
        if (result.screenshot) console.log(`  ${result.screenshot}`);
      }

      const report = join(output, 'report.json');
      await writeFile(report, `${JSON.stringify({ url, results }, null, 2)}\n`);
      console.log(`상세 보고서 ${report}`);
      if (results.some(({ status }) => status === 'FAIL')) process.exitCode = 1;
    } finally {
      await browser.close();
    }
  } finally {
    server?.close();
  }
}

main().catch((error) => {
  console.error(`화면 검사를 실행하지 못했습니다. ${error.message}`);
  process.exitCode = 1;
});
