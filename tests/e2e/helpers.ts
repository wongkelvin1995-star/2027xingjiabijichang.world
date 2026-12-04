// E2E 公共部分：页面注册表、dist 检查、由 data/*.json 独立计算的期望值、页面级检查与读取工具结果的辅助函数。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { planOffers, discountApplies, applyDiscount, type Offer, type Plan } from '../../src/lib/pricing.ts';

export { expect };

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DIST = path.join(ROOT, 'dist');
const readJSON = <T>(rel: string): T => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')) as T;

// ---------------------------------------------------------------------------
// 页面注册表与 dist
// ---------------------------------------------------------------------------
export interface RegisteredPage { url: string; type: string; indexStatus: string; brandId?: string }
export const PAGES: RegisteredPage[] = readJSON<{ pages: RegisteredPage[] }>('seo-planning/PAGE-REGISTRY.json').pages;

/** 页面对应的 dist 文件：/plans/ → dist/plans/index.html，/404.html → dist/404.html */
export function distFileOf(url: string): string {
  const parts = url.split(/[?#]/)[0].split('/').filter(Boolean);
  return url.split(/[?#]/)[0].endsWith('.html') ? path.join(DIST, ...parts) : path.join(DIST, ...parts, 'index.html');
}
const HAS_DIST = fs.existsSync(DIST);
/** dist 目录不存在（例如只测远程预览站）时视为全部已构建 */
export const isBuilt = (url: string): boolean => !HAS_DIST || fs.existsSync(distFileOf(url));
/** 页面尚未构建时跳过当前测试，并在注解里写明缺少哪个 dist 文件 */
export function skipUnlessBuilt(url: string, what = `page ${url}`): void {
  const rel = path.relative(ROOT, distFileOf(url)).replace(/\\/g, '/');
  base.skip(!isBuilt(url), `${what} is not built yet: ${rel} is missing (run npm run build first)`);
}
/** 含 FAQ（<details class="faq">）的已构建注册页面 */
export const pagesWithFaq = (): string[] =>
  PAGES.map((p) => p.url).filter((u) => HAS_DIST && fs.existsSync(distFileOf(u)) && fs.readFileSync(distFileOf(u), 'utf8').includes('<details class="faq"'));

// ---------------------------------------------------------------------------
// 数据（只读 data/*.json，按 src/lib/pricing.ts 的公式独立展开报价）
// ---------------------------------------------------------------------------
export interface BrandRec {
  id: string; order: number; name: string; display: string; url: string; affiliateUrl: string | null;
  network: { nodeCount: number | null; nodeCountPlus: boolean; protocol: string | null; lineType: string | null };
  devices: Record<string, string>; support: Record<string, string>;
}
export interface DiscountRec { brandId: string; code: string; rate: number | null; discountText: string | null; applies: string | null; excludes: string | null; limits: string | null }
export interface BenchRec {
  testId: string; brandId: string; kind: string; sourceType: string; testDate: string | null; testDateEnd: string | null; testTime: string | null; pending: boolean;
  summary: { avgMs: number | null } | null; regions: { region: string; avgMs: number | null }[]; regionSpeeds: { region: string }[];
  speed: { downloadMbps: number; uploadMbps: number; latencyMs: number } | null;
}
export interface HistoryEntry { brandId: string; entryMonthly: number | null; entryPlan: string | null; minAnnual: number | null; minAnnualPlan: string | null }

export const BRANDS: BrandRec[] = readJSON<BrandRec[]>('data/brands.json').sort((a, b) => a.order - b.order);
export const PLANS: Plan[] = readJSON<Plan[]>('data/plans.json');
export const DISCOUNTS: DiscountRec[] = readJSON<DiscountRec[]>('data/discounts.json');
export const BENCHMARKS: BenchRec[] = readJSON<BenchRec[]>('data/benchmarks.json');
export const PRICE_HISTORY = readJSON<{ snapshots: { date: string; entries: HistoryEntry[] }[] }>('data/price-history.json');
export const DATA_DATE: string = readJSON<{ sourceUpdated: string | null }>('data/data-sources.json').sourceUpdated ?? '';

const brandById = new Map(BRANDS.map((b) => [b.id, b]));
export function brandOf(id: string): BrandRec {
  const b = brandById.get(id);
  if (!b) throw new Error(`unknown brand id in data: ${id}`);
  return b;
}
/** 限时/活动档（“不限时”流量包不算） */
export const isLimited = (p: { name: string; note: string | null }): boolean => /(?<!不)限时/.test(`${p.name}${p.note ?? ''}`);

export interface TestOffer extends Offer {
  brandName: string; brandUrl: string; limited: boolean;
  discount: 'yes' | 'no' | 'unknown'; discountedPrice: number | null;
}
/** 全部报价：一个套餐的每个付款周期一条，顺序与 plans.json 一致 */
export const ALL_OFFERS: TestOffer[] = PLANS.flatMap((p) => {
  const b = brandOf(p.brandId);
  const d = DISCOUNTS.find((x) => x.brandId === p.brandId) ?? null;
  return planOffers(p).map((o) => {
    const applies = discountApplies(d, o);
    return { ...o, brandName: b.display, brandUrl: b.url, limited: isLimited(p), discount: applies, discountedPrice: applies === 'yes' && d?.rate ? applyDiscount(o.price, d.rate) : null };
  });
});
/** 工具使用的常规报价：不含独享定制与限时档 */
export const REGULAR: TestOffer[] = ALL_OFFERS.filter((o) => o.type !== 'dedicated' && !o.limited);
export const offerById = (id: string): TestOffer => {
  const o = ALL_OFFERS.find((x) => x.offerId === id);
  if (!o) throw new Error(`unknown offer id: ${id}`);
  return o;
};
export const minOf = (xs: (number | null | undefined)[]): number => Math.min(...xs.filter((x): x is number => x != null));

// ---------------------------------------------------------------------------
// 控制台错误：每个测试自动收集，测试结束时断言为空（只忽略 favicon 404）
// ---------------------------------------------------------------------------
export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const { url, lineNumber } = msg.location();
    let pathname = '';
    try { pathname = new URL(url).pathname; } catch { /* 无来源地址 */ }
    if (/Failed to load resource/i.test(msg.text()) && /\/favicon\.[a-z]+$/i.test(pathname)) return;
    errors.push(`console.error: ${msg.text()}${url ? ` (${url}${lineNumber ? `:${lineNumber}` : ''})` : ''}`);
  });
  page.on('pageerror', (err) => errors.push(`uncaught exception: ${err.message}`));
  return errors;
}

export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors = trackErrors(page);
      await use(errors);
      expect(errors, 'console errors / uncaught page errors during this test').toEqual([]);
    },
    { auto: true },
  ],
});

// ---------------------------------------------------------------------------
// 页面级 DOM 检查（一次 evaluate 收集，Node 侧逐项软断言）
// ---------------------------------------------------------------------------
export interface Offender { el: string; text: string; near: string; right: number; width: number }
export interface DomAudit {
  lang: string | null;
  h1: string[];
  scrollWidth: number;
  innerWidth: number;
  offenders: Offender[];
  badImages: string[];
  badBlankLinks: string[];
  smallTargets: string[];
  tableIssues: string[];
  typeIssues: string[];
}

/**
 * 规格第十六章的标题字号范围（px）。H1 在 768–1023px 的平板宽度上规格未单独规定，取移动端下限到桌面端上限。
 * 正文、表格、按钮字号由 global.css 统一设定，这里只检查最容易被页面单独覆盖的 H1–H3。
 */
export const HEADING_RANGES = (vw: number): Record<'H1' | 'H2' | 'H3', [number, number]> => ({
  H1: vw < 768 ? [26, 32] : vw < 1024 ? [26, 42] : [36, 42],
  H2: [24, 28],
  H3: [18, 22],
});

export async function auditDom(page: Page): Promise<DomAudit> {
  const vwNow = page.viewportSize()?.width ?? 1440;
  return page.evaluate((ranges) => {
    const vw = window.innerWidth;
    const clip = (s: string, n = 60): string => {
      const t = s.replace(/\s+/g, ' ').trim();
      return t.length > n ? `${t.slice(0, n)}…` : t;
    };
    const desc = (el: Element): string => {
      const cls = (el.getAttribute('class') ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 6).join('.');
      return `<${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${cls ? `.${cls}` : ''}>`;
    };
    const near = (el: Element): string => {
      const s = el.parentElement?.closest('[id]');
      return s ? `#${s.id}` : 'body';
    };
    const shown = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return false;
      const s = getComputedStyle(el);
      return s.display !== 'none' && s.visibility !== 'hidden';
    };

    // 1) 横向溢出：只在 document 级出现溢出时找出“最宽的越界元素”（排除被祖先 overflow 裁剪的、与父元素同框的）
    const de = document.documentElement;
    const scrollWidth = de.scrollWidth;
    let offenders: { el: string; text: string; near: string; right: number; width: number }[] = [];
    if (scrollWidth > vw + 1) {
      const boxes = new Map<Element, DOMRect>();
      for (const el of Array.from(document.body.querySelectorAll('*'))) {
        const r = el.getBoundingClientRect();
        if ((r.width === 0 && r.height === 0) || r.right <= vw + 1) continue;
        let clipped = false;
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
          if (getComputedStyle(p).overflowX !== 'visible') { clipped = true; break; }
        }
        if (!clipped) boxes.set(el, r);
      }
      const list: typeof offenders = [];
      for (const [el, r] of boxes) {
        const pr = el.parentElement ? boxes.get(el.parentElement) : undefined;
        if (pr && Math.abs(pr.right - r.right) < 1 && Math.abs(pr.left - r.left) < 1) continue;
        list.push({ el: desc(el), text: clip(el.textContent ?? '', 50), near: near(el), right: Math.round(r.right), width: Math.round(r.width) });
      }
      offenders = list.sort((a, b) => b.width - a.width || b.right - a.right).slice(0, 5);
    }

    // 2) 图片：alt 非空且有 width/height 属性
    const badImages = Array.from(document.images)
      .filter((i) => !(i.getAttribute('alt') ?? '').trim() || !(i.getAttribute('width') ?? '').trim() || !(i.getAttribute('height') ?? '').trim())
      .map((i) => `<img src="${i.getAttribute('src')}" alt=${JSON.stringify(i.getAttribute('alt'))} width=${JSON.stringify(i.getAttribute('width'))} height=${JSON.stringify(i.getAttribute('height'))}> in ${near(i)}`);

    // 3) target=_blank 必须带 rel=noopener
    const badBlankLinks = Array.from(document.querySelectorAll('a[target]'))
      .filter((a) => (a.getAttribute('target') ?? '').trim().toLowerCase() === '_blank' && !(a.getAttribute('rel') ?? '').toLowerCase().split(/\s+/).includes('noopener'))
      .map((a) => `<a href="${a.getAttribute('href')}" rel="${a.getAttribute('rel') ?? ''}">${clip(a.textContent ?? '', 30)}</a> in ${near(a)}`);

    // 4) 正文内按钮与输入框最小高度 44px（页头的全局控件在 interactions.spec 单独检查）
    const targets = Array.from(document.querySelectorAll('main button, main input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), main select, main textarea, main .btn, main .chip, main [role="button"]'));
    const smallTargets = [...new Set(targets)]
      .filter((el) => shown(el) && el.getBoundingClientRect().height < 43.5)
      .map((el) => `${desc(el)} "${clip((el as HTMLElement).innerText || el.getAttribute('aria-label') || el.getAttribute('name') || el.getAttribute('placeholder') || '', 24)}" height=${Math.round(el.getBoundingClientRect().height * 10) / 10}px in ${near(el)}`);

    // 5) 表格：dtable 的每个非空 <td> 带 data-label；768px 以下 dtable 变成卡片（display:block），其他表格不得依赖横向滚动
    const tableIssues: string[] = [];
    for (const t of Array.from(document.querySelectorAll('table'))) {
      const isCard = t.classList.contains('dtable');
      if (isCard) {
        const missing = Array.from(t.querySelectorAll('td')).filter((td) => !(td.getAttribute('data-label') ?? '').trim() && (td.textContent ?? '').trim());
        if (missing.length) tableIssues.push(`${desc(t)} in ${near(t)}: ${missing.length} non-empty <td> without data-label, e.g. "${clip(missing[0].textContent ?? '', 30)}"`);
      }
      if (vw < 768 && shown(t)) {
        const display = getComputedStyle(t).display;
        if (isCard && display !== 'block') tableIssues.push(`${desc(t)} in ${near(t)}: display is "${display}" at ${vw}px, expected card layout (block)`);
        if (!isCard && t.scrollWidth > t.clientWidth + 1) tableIssues.push(`${desc(t)} "${clip(t.textContent ?? '', 30)}" in ${near(t)}: needs horizontal scrolling at ${vw}px (content ${t.scrollWidth}px in ${t.clientWidth}px) — not a .dtable, so it does not turn into cards`);
      }
      // 表格不得超出自己的容器：只在栏位内越界时整页不一定溢出（例如首页左右两栏），上面的整页检查发现不了
      if (shown(t) && t.parentElement) {
        const tw = t.getBoundingClientRect().width;
        const pw = t.parentElement.getBoundingClientRect().width;
        if (tw > pw + 1) tableIssues.push(`${desc(t)} "${clip(t.textContent ?? '', 30)}" in ${near(t)}: ${Math.round(tw)}px wide inside a ${Math.round(pw)}px container at ${vw}px`);
      }
    }

    // 6) 标题字号、字重与行高（规格第十六章）：H1 字重 700，H2/H3 600–700，标题行高 1.25–1.45
    const typeIssues: string[] = [];
    for (const h of Array.from(document.querySelectorAll('h1, h2, h3'))) {
      if (!shown(h)) continue;
      const s = getComputedStyle(h);
      const size = parseFloat(s.fontSize);
      const weight = Number(s.fontWeight);
      const lh = s.lineHeight === 'normal' ? null : parseFloat(s.lineHeight) / size;
      const [lo, hi] = ranges[h.tagName as 'H1' | 'H2' | 'H3'];
      const problems: string[] = [];
      if (size < lo - 0.25 || size > hi + 0.25) problems.push(`font-size ${Math.round(size * 10) / 10}px (expected ${lo}–${hi}px)`);
      if (h.tagName === 'H1' ? weight < 700 : weight < 600 || weight > 700) problems.push(`font-weight ${weight}`);
      if (lh != null && (lh < 1.25 - 0.005 || lh > 1.45 + 0.005)) problems.push(`line-height ${lh.toFixed(2)}`);
      if (problems.length) typeIssues.push(`${h.tagName.toLowerCase()}${desc(h).slice(h.tagName.length + 1, -1)} "${clip(h.textContent ?? '', 24)}" in ${near(h)}: ${problems.join(', ')}`);
    }

    return {
      lang: document.documentElement.getAttribute('lang'),
      h1: Array.from(document.querySelectorAll('h1')).map((h) => (h.textContent ?? '').replace(/\s+/g, ' ').trim()),
      scrollWidth,
      innerWidth: vw,
      offenders,
      badImages,
      badBlankLinks,
      smallTargets,
      tableIssues,
      typeIssues,
    };
  }, HEADING_RANGES(vwNow));
}

const list = (items: string[], max = 8): string => `\n  - ${items.slice(0, max).join('\n  - ')}${items.length > max ? `\n  … and ${items.length - max} more` : ''}`;

/** 对已加载页面做通用检查（软断言，便于一次看到全部问题） */
export async function checkLoadedPage(page: Page): Promise<void> {
  const a = await auditDom(page);
  const where = `${new URL(page.url()).pathname} @ ${a.innerWidth}px`;
  expect.soft(a.lang, `${where}: <html lang> must be zh-CN`).toBe('zh-CN');
  expect.soft(a.h1.length, `${where}: expected exactly one <h1>, found ${a.h1.length}: ${JSON.stringify(a.h1)}`).toBe(1);
  expect.soft(a.h1.filter((t) => !t), `${where}: <h1> must not be empty`).toEqual([]);
  expect
    .soft(
      a.scrollWidth,
      `${where}: horizontal overflow — document scrollWidth ${a.scrollWidth}px > innerWidth ${a.innerWidth}px. Widest offending elements:${list(a.offenders.map((o) => `${o.el} "${o.text}" right=${o.right}px width=${o.width}px (in ${o.near})`))}`,
    )
    .toBeLessThanOrEqual(a.innerWidth + 1);
  expect.soft(a.badImages, `${where}: every <img> needs a non-empty alt and width/height attributes:${list(a.badImages)}`).toEqual([]);
  expect.soft(a.badBlankLinks, `${where}: links with target=_blank must have rel containing noopener:${list(a.badBlankLinks)}`).toEqual([]);
  expect.soft(a.smallTargets, `${where}: buttons / inputs in <main> must be at least 44px tall:${list(a.smallTargets)}`).toEqual([]);
  expect.soft(a.tableIssues, `${where}: tables must carry data-label cells, become cards below 768px and fit their container:${list(a.tableIssues)}`).toEqual([]);
  expect.soft(a.typeIssues, `${where}: headings must follow the type scale (H1 ${HEADING_RANGES(a.innerWidth).H1.join('–')}px, H2 24–28px, H3 18–22px; weight 600–700; line-height 1.25–1.45):${list(a.typeIssues)}`).toEqual([]);
}

// ---------------------------------------------------------------------------
// 工具结果读取
// ---------------------------------------------------------------------------
export const norm = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();
const JUNK = /NaN|undefined|Infinity|\[object Object\]/;

/** 工具根节点：完整版（无 data-compact）或首页的 compact 版 */
export const toolRoot = (page: Page, tool: string, compact = false): Locator =>
  page.locator(`[data-tool="${tool}"]${compact ? '[data-compact="1"]' : ':not([data-compact])'}`).first();

/** 结果区不能出现 NaN / undefined / Infinity（包括移动端隐藏的部分） */
export async function expectNoJunk(loc: Locator, what = 'result region'): Promise<void> {
  const text = norm(await loc.textContent());
  expect(text.match(JUNK)?.[0] ?? null, `${what} must never show NaN / undefined / Infinity; text: "${text.slice(0, 300)}"`).toBeNull();
}

/** 空状态/提示：结果区只剩 .result-empty，且包含给定提示语 */
export async function expectHint(out: Locator, phrase: string | RegExp): Promise<void> {
  await expect(out.locator('.result-empty').first()).toBeVisible();
  await expect(out).toContainText(phrase);
  await expect(out.locator('table, .stat, article')).toHaveCount(0);
  await expectNoJunk(out);
}

/** 读取 dtable 各行：{ data-label: 文本 } */
export async function readRows(table: Locator): Promise<Record<string, string>[]> {
  return table.locator('tbody tr').evaluateAll((trs) =>
    trs.map((tr) => {
      const row: Record<string, string> = {};
      for (const td of Array.from(tr.querySelectorAll('td[data-label]'))) row[td.getAttribute('data-label') as string] = (td.textContent ?? '').replace(/\s+/g, ' ').trim();
      return row;
    }),
  );
}

/** 读取 .stat 卡片：{ 标签: 数值文本 } */
export async function readStats(scope: Locator): Promise<Record<string, string>> {
  return scope.locator('.stat').evaluateAll((els) =>
    Object.fromEntries(els.map((e) => [(e.querySelector('.stat-label')?.textContent ?? '').trim(), (e.querySelector('.stat-value')?.textContent ?? '').replace(/\s+/g, ' ').trim()])),
  );
}

/** 读取卡片里的 <dt>/<dd> 键值 */
export async function readCards(scope: Locator): Promise<Record<string, string>[]> {
  return scope.locator('article').evaluateAll((arts) =>
    arts.map((a) => {
      const o: Record<string, string> = { _title: (a.querySelector('h4')?.textContent ?? '').trim() };
      for (const dt of Array.from(a.querySelectorAll('dt'))) o[(dt.textContent ?? '').trim()] = (dt.nextElementSibling?.textContent ?? '').replace(/\s+/g, ' ').trim();
      return o;
    }),
  );
}

/** 从 “¥19.00/月” 这类文本中取出数字 */
export const money = (s: string): number => {
  const m = s.replace(/,/g, '').match(/¥\s*(-?\d+(?:\.\d+)?)/);
  if (!m) throw new Error(`no ¥ amount in "${s}"`);
  return Number(m[1]);
};

export const SHORTLIST_KEY = 'va2027.shortlist';
export const readShortlist = (page: Page): Promise<unknown> =>
  page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw == null ? null : JSON.parse(raw);
  }, SHORTLIST_KEY);
