import { defineConfig } from '@playwright/test';

// E2E 浏览器测试：对已构建的 dist/ 运行（不会触发构建）。
//   npx playwright test                      # 自动启动 astro preview（127.0.0.1:4330）
//   E2E_BASE_URL=https://staging.example/ npx playwright test   # 测已部署的预览站，不启动本地服务
//   E2E_CHANNEL=msedge npx playwright test    # 自带 Chromium 无法启动时改用本机 Edge
const PORT = 4330;
const LOCAL_URL = `http://127.0.0.1:${PORT}/`;
const external = process.env.E2E_BASE_URL?.trim() || '';
const channel = process.env.E2E_CHANNEL?.trim() || undefined;

/** 交互与工具测试只在一个手机宽度和一个桌面宽度上运行 */
const INTERACTIVE = new Set([390, 1440]);
const WIDTHS = [320, 375, 390, 768, 1024, 1440];

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  workers: 4,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 30_000,
  expect: { timeout: 5_000 },
  reporter: [['list'], ['json', { outputFile: 'reports/e2e-results.json' }]],
  use: {
    baseURL: external || LOCAL_URL,
    browserName: 'chromium',
    channel,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    screenshot: 'only-on-failure',
    trace: 'off',
  },
  projects: WIDTHS.map((width) => ({
    name: `w${width}`,
    // 320/375/390 只模拟窄视口，保留鼠标输入（不开启 isMobile / hasTouch）
    use: { viewport: { width, height: 900 }, ...(width < 768 ? { isMobile: false, hasTouch: false } : {}) },
    ...(INTERACTIVE.has(width) ? {} : { testIgnore: /(interactions|tools)\.spec\.ts$/ }),
  })),
  webServer: external
    ? undefined
    : {
        // --ignore-lock：Astro 7 只允许一个带锁文件的 preview；别人已在跑 preview 时也能另起一个，且不碰对方的锁文件
        command: `node node_modules/astro/bin/astro.mjs preview --port ${PORT} --host 127.0.0.1 --ignore-lock`,
        url: LOCAL_URL,
        reuseExistingServer: true,
        timeout: 60_000,
        stdout: 'ignore',
        stderr: 'pipe',
      },
});
