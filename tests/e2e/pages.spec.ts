// 每个注册页面（seo-planning/PAGE-REGISTRY.json，含品牌页与文章页）在六种视口宽度下的通用检查：
// HTTP 200、唯一 H1、无横向溢出、无控制台错误、图片 alt/尺寸、target=_blank 的 rel、lang、44px 控件、表格卡片化。
// dist 中还没有的页面会被跳过并注明缺少的文件。
import { test, expect, PAGES, skipUnlessBuilt, checkLoadedPage } from './helpers.ts';

for (const p of PAGES) {
  test(`page ${p.url}`, async ({ page }) => {
    test.info().annotations.push({ type: 'page', description: `${p.type} · ${p.indexStatus}` });
    skipUnlessBuilt(p.url);
    const res = await page.goto(p.url);
    expect.soft(res?.status(), `HTTP status of ${p.url}`).toBe(200);
    await checkLoadedPage(page);
  });
}

test('page /404.html', async ({ page }) => {
  skipUnlessBuilt('/404.html');
  await page.goto('/404.html');
  await checkLoadedPage(page);
});
