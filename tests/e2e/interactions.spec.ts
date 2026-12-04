// 全站通用交互（只在 w390 与 w1440 运行）：页头搜索、移动端导航、页头控件尺寸、FAQ 折叠、断点之间的标题字号、跳到正文链接。
import type { Locator, Page } from '@playwright/test';
import { test, expect, BRANDS, HEADING_RANGES, isBuilt, pagesWithFaq, skipUnlessBuilt } from './helpers.ts';

const isMobile = (name: string): boolean => name === 'w390';

/** 打开页头搜索框，返回对话框、输入框与结果区 */
async function openSearch(page: Page): Promise<{ dialog: Locator; input: Locator; results: Locator }> {
  await page.goto('/');
  const dialog = page.locator('dialog#site-search');
  const openBtn = page.locator('header [data-search-open]');
  await expect(dialog).toBeHidden();
  await expect(openBtn).toBeVisible();
  await openBtn.click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('open', '');
  const input = dialog.locator('#site-search-input');
  await expect(input).toBeFocused();
  return { dialog, input, results: dialog.locator('#site-search-results') };
}

test.describe('header search dialog', () => {
  test('opens from the header, finds plans by "300" and a brand by name, Escape closes it', async ({ page }) => {
    skipUnlessBuilt('/');
    const { dialog, input, results } = await openSearch(page);
    await expect(results).toHaveAttribute('aria-live', 'polite');

    // 流量关键词：至少一条结果，且全部链接指向 dist 中存在的站内页面
    await input.fill('300');
    const links = results.locator('a[href]');
    await expect(links.first()).toBeVisible();
    await expect(results).toContainText(/共 \d+ 条结果/);
    const hrefs = await links.evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
    expect(hrefs.length, 'search "300" should return result links').toBeGreaterThan(0);
    const broken = hrefs.filter((h) => !h.startsWith('/') || !isBuilt(h.split('#')[0]));
    expect(broken, 'search results must link to pages that exist in dist').toEqual([]);

    // 品牌名（data/brands.json 编辑顺序第一家）：结果里有该品牌资料页
    const brand = BRANDS[0];
    await input.fill(brand.display);
    await expect(results.locator(`a[href="${brand.url}"]`).first()).toBeVisible();
    await expect(results.locator(`a[href="${brand.url}"]`).first()).toContainText(brand.display);

    // 无结果时给出提示，而不是空白
    await input.fill('不存在的品牌qzxv');
    await expect(results.locator('.result-empty')).toBeVisible();

    // 清空查询后按 Escape 关闭
    await input.fill('');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(dialog).not.toHaveAttribute('open');

    // 关闭按钮也能关闭
    await page.locator('header [data-search-open]').click();
    await expect(dialog).toBeVisible();
    await dialog.locator('[data-search-close]').click();
    await expect(dialog).toBeHidden();
  });

  test('a single Escape closes the dialog while a query is still typed', async ({ page }) => {
    skipUnlessBuilt('/');
    const { dialog, input, results } = await openSearch(page);
    await input.fill('300');
    await expect(results.locator('a[href]').first()).toBeVisible();
    await page.keyboard.press('Escape');
    const closedAtOnce = await dialog.evaluate((d) => !(d as HTMLDialogElement).open);
    if (!closedAtOnce) {
      // 先确认第二次 Escape 能关上（不是焦点陷阱），再报告第一次只清空了输入框
      const cleared = (await input.inputValue()) === '';
      await page.keyboard.press('Escape');
      const closedOnSecond = await dialog.evaluate((d) => !(d as HTMLDialogElement).open);
      expect(
        closedAtOnce,
        `Escape with a typed query did not close #site-search${cleared ? ' — it only cleared the <input type="search"> (Chrome default)' : ''}; ${closedOnSecond ? 'a second Escape closed it' : 'a second Escape did not close it either'}`,
      ).toBe(true);
    }
  });
});

test.describe('header navigation', () => {
  test('mobile nav toggle opens and closes #mobile-nav and updates aria-expanded', async ({ page }, info) => {
    test.skip(!isMobile(info.project.name), 'the toggle is hidden at ≥1024px; covered by the w390 project');
    skipUnlessBuilt('/');
    await page.goto('/');
    const toggle = page.locator('header [data-nav-toggle]');
    const nav = page.locator('#mobile-nav');
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-controls', 'mobile-nav');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(nav).toBeHidden();

    await toggle.click();
    await expect(nav).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(nav.locator('a[href]').first()).toBeVisible();

    await toggle.click();
    await expect(nav).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  test('desktop shows the main nav and hides the mobile toggle', async ({ page }, info) => {
    test.skip(isMobile(info.project.name), 'desktop layout only; covered by the w1440 project');
    skipUnlessBuilt('/');
    await page.goto('/');
    await expect(page.locator('header nav[aria-label="主导航"]')).toBeVisible();
    await expect(page.locator('header [data-nav-toggle]')).toBeHidden();
  });

  test('visible header buttons are at least 44px tall', async ({ page }) => {
    skipUnlessBuilt('/');
    await page.goto('/');
    const small = await page.locator('header button, header input, header select').evaluateAll((els) =>
      els
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
        })
        .filter((el) => el.getBoundingClientRect().height < 43.5)
        .map((el) => `<${el.tagName.toLowerCase()} ${[...el.attributes].map((a) => a.name).filter((n) => n.startsWith('data-')).join(' ')}> "${(el as HTMLElement).innerText.replace(/\s+/g, ' ').trim() || el.getAttribute('aria-label')}" height=${el.getBoundingClientRect().height}px`),
    );
    expect(small, 'CLAUDE.md: buttons and inputs must be at least 44px tall').toEqual([]);
  });
});

test.describe('FAQ', () => {
  const faqPages = pagesWithFaq().slice(0, 3);
  if (faqPages.length === 0) {
    test('FAQ <details> toggles on click', async () => {
      test.skip(true, 'no built page renders <details class="faq"> yet');
    });
  }
  for (const url of faqPages) {
    test(`FAQ <details> open and close on click and keyboard · ${url}`, async ({ page }) => {
      await page.goto(url);
      const items = page.locator('details.faq');
      expect(await items.count(), `${url} should render FAQ items`).toBeGreaterThan(0);
      const item = items.first();
      const summary = item.locator('summary');
      const answer = item.locator('.faq-a');
      await expect(item).not.toHaveAttribute('open');
      await expect(answer).toBeHidden();

      await summary.click();
      await expect(item).toHaveAttribute('open', '');
      await expect(answer).toBeVisible();
      await summary.click();
      await expect(item).not.toHaveAttribute('open');
      await expect(answer).toBeHidden();

      await summary.focus();
      await page.keyboard.press('Enter');
      await expect(item).toHaveAttribute('open', '');
    });
  }
});

test.describe('type scale between breakpoints', () => {
  // 六个项目宽度之外，抽查断点之间的宽度（大屏手机横屏、平板、小桌面），H1–H3 计算字号仍在规格第十六章范围内
  test('H1–H3 stay in the spec ranges at in-between widths', async ({ page }, info) => {
    test.skip(isMobile(info.project.name), 'the sweep sets its own widths; it runs once, in the w1440 project');
    const urls = ['/', '/plans/annual/', `/brands/${BRANDS[0].id}/`, '/404.html'].filter((u) => isBuilt(u));
    expect(urls.length, 'at least one sample page is built').toBeGreaterThan(0);
    const problems: string[] = [];
    for (const width of [480, 640, 700, 767, 800, 900, 1023, 1100, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const url of urls) {
        await page.goto(url);
        const found = await page.evaluate((ranges) => {
          const out: string[] = [];
          for (const h of Array.from(document.querySelectorAll('h1, h2, h3'))) {
            const b = h.getBoundingClientRect();
            if (!b.width && !b.height) continue;
            const [lo, hi] = ranges[h.tagName as 'H1' | 'H2' | 'H3'];
            const size = parseFloat(getComputedStyle(h).fontSize);
            if (size < lo - 0.25 || size > hi + 0.25) out.push(`${h.tagName} ${size.toFixed(1)}px not in ${lo}–${hi} "${(h.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 20)}"`);
          }
          return out;
        }, HEADING_RANGES(width));
        problems.push(...found.map((f) => `${width}px ${url}: ${f}`));
      }
    }
    expect(problems, 'headings outside the spec type scale at in-between widths').toEqual([]);
  });
});

test.describe('skip link', () => {
  test('"跳到正文" is the first tab stop, becomes visible on focus and jumps to #main', async ({ page }) => {
    skipUnlessBuilt('/');
    await page.goto('/');
    const skip = page.locator('body a[href="#main"]').first();
    await expect(skip).toHaveCount(1);
    await expect(page.locator('#main')).toHaveCount(1);
    await page.keyboard.press('Tab');
    await expect(skip).toBeFocused();
    const box = await skip.boundingBox();
    expect(box && box.width > 20 && box.height > 20, `focused skip link should be visible, box=${JSON.stringify(box)}`).toBe(true);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#main$/);
  });
});
