// 交互工具（只在 w390 与 w1440 运行）：空状态 → 真实输入 → 结果与独立计算一致 → 非法输入回到提示，且结果区带 aria-live。
// 期望值只来自 data/*.json 与 src/lib/pricing.ts 的公式（见 helpers.ts），不读取页面内嵌的数据。
import type { Locator, Page } from '@playwright/test';
import {
  test, expect, BRANDS, PLANS, REGULAR, DISCOUNTS, BENCHMARKS, PRICE_HISTORY, DATA_DATE, brandOf, offerById, isLimited, minOf,
  skipUnlessBuilt, toolRoot, expectHint, expectNoJunk, readRows, readStats, readCards, money, readShortlist, type TestOffer,
} from './helpers.ts';
import {
  fmtCNY, fmtPerGB, fmtGB, fmtPct, round, costPerGB, monthlyEquivalent, effectiveCostPerGB, wastedCost, savingVsMonthly, breakEvenMonths,
  budgetBand, applyDiscount, estimateMonthlyGB, planOffers, BUDGET_BANDS, CYCLES,
} from '../../src/lib/pricing.ts';
import { ANCHORS } from '../../src/lib/score.ts';

const host = (url: string, tool: string): void => skipUnlessBuilt(url, `${tool} host page ${url}`);
const resultOf = async (root: Locator): Promise<Locator> => {
  const out = root.locator('[data-result]').first();
  await expect(out, 'result region must announce updates').toHaveAttribute('aria-live', 'polite');
  return out;
};
const wide = (page: Page): boolean => (page.viewportSize()?.width ?? 0) >= 768;
const uniq = <T>(xs: T[]): T[] => [...new Set(xs)];
/** 文本以给定数值开头（其后不再紧跟数字，避免 ¥2 误配 ¥20） */
const startsWithValue = (text: string | undefined, value: string): void =>
  expect(text ?? '', `"${text}" should start with ${value}`).toMatch(new RegExp(`^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\d.])`));

// ---------------------------------------------------------------------------
// 01 预算智能匹配
// ---------------------------------------------------------------------------
/** 预算匹配结果：条数、显示行数、首行为最低每GB成本、每行折合月费不超过预算 */
async function expectBudgetMatches(out: Locator, expected: TestOffer[], budget: number): Promise<void> {
  await expect(out).toContainText(`共 ${expected.length} 条报价`);
  const rows = await readRows(out.locator('table').first());
  expect(rows.length, 'rows shown (max 12)').toBe(Math.min(expected.length, 12));
  expect(rows[0]['每GB成本'], 'first row = lowest cost per GB among matches').toBe(fmtPerGB(minOf(expected.map((o) => o.perGB))));
  for (const r of rows) expect(money(r['折合月费']), `折合月费 within budget: ${JSON.stringify(r)}`).toBeLessThanOrEqual(budget);
  await expectNoJunk(out);
}

test.describe('BudgetFinder · /budget/', () => {
  test.beforeEach(() => host('/budget/', 'BudgetFinder'));

  test('empty state, budget match, monthly-only, GB floor, no-match and invalid input', async ({ page }) => {
    await page.goto('/budget/');
    const root = toolRoot(page, 'budget-finder');
    const out = await resultOf(root);
    await expectHint(out, '填写每月预算');

    const budget = 20;
    const pool = REGULAR.filter((o) => o.perMonth != null);
    await root.locator('input[name="budget"]').fill(String(budget));
    let expected = pool.filter((o) => (o.perMonth as number) <= budget);
    await expectBudgetMatches(out, expected, budget);
    const band = BUDGET_BANDS.find((b) => b.key === budgetBand(budget));
    await expect(out).toContainText(`「${band?.label}」`);
    const packs = REGULAR.filter((o) => o.type === 'non-expiring' && o.price <= budget);
    if (packs.length > 0) await expect(out).toContainText(`另有 ${packs.length} 个不限时流量包`);

    await root.locator('[data-cycle="monthly"]').click();
    await expect(root.locator('[data-cycle="monthly"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(root.locator('[data-cycle="any"]')).toHaveAttribute('aria-pressed', 'false');
    expected = pool.filter((o) => o.cycle === 'monthly' && (o.perMonth as number) <= budget);
    await expectBudgetMatches(out, expected, budget);

    await root.locator('[data-cycle="any"]').click();
    const minGB = 200;
    await root.locator('input[name="minGB"]').fill(String(minGB));
    expected = pool.filter((o) => (o.perMonth as number) <= budget && o.monthlyGB != null && o.monthlyGB >= minGB);
    if (expected.length > 0) await expectBudgetMatches(out, expected, budget);
    else await expectHint(out, '没有找到');
    await root.locator('input[name="minGB"]').fill('');

    // 预算低于全部报价：提示 + 给出折合月费最低的一条作参考
    await root.locator('input[name="budget"]').fill('1');
    await expectHint(out, '没有找到');
    await expect(out).toContainText(`折合月费 ${fmtCNY(minOf(pool.map((o) => o.perMonth)), 2)}`);

    for (const bad of ['0', '-5']) {
      await root.locator('input[name="budget"]').fill(bad);
      await expectHint(out, '预算需要是大于 0 的数字');
    }
    await root.locator('input[name="budget"]').fill('20');
    await root.locator('input[name="minGB"]').fill('-10');
    await expectHint(out, '每月流量下限不能为负数');
    await root.locator('input[name="minGB"]').fill('');
    await root.locator('input[name="budget"]').fill('');
    await expectHint(out, '填写每月预算');
  });
});

// ---------------------------------------------------------------------------
// 02 每GB流量成本计算
// ---------------------------------------------------------------------------
test.describe('CostCalculator · /calculator/', () => {
  test.beforeEach(() => host('/calculator/', 'CostCalculator'));

  test('manual input: per-month, per-GB, real usage; invalid input shows hints', async ({ page }) => {
    await page.goto('/calculator/');
    const root = toolRoot(page, 'cost-calculator');
    const out = await resultOf(root);
    await expectHint(out, '填写实付金额和每月流量');
    const f = (name: string, v: string) => root.locator(`input[name="${name}"]`).fill(v);

    expect(fmtPerGB(costPerGB(30, 200)), 'sanity: ¥30 for 200 GB').toBe('¥0.15/GB');
    await f('price', '30');
    await f('months', '1');
    await f('gb', '200');
    await expect.poll(() => readStats(out)).toMatchObject({ 折合月费: fmtCNY(30, 2), 名义每GB成本: '¥0.15/GB' });
    await f('used', '100');
    await expect.poll(() => readStats(out)).toMatchObject({
      实际每GB成本: fmtPerGB(effectiveCostPerGB(30, 200, 100)),
      每月未用流量对应金额: fmtCNY(wastedCost(30, 200, 100), 2),
      使用率: fmtPct(100 / 200),
    });

    // 季付：折合月费 = 实付 ÷ 3，名义每GB = 实付 ÷ (每月流量 × 3)
    await f('price', '57');
    await f('months', '3');
    await f('gb', '100');
    await f('used', '40');
    const perMonth = monthlyEquivalent(57, 3);
    await expect.poll(() => readStats(out)).toMatchObject({
      折合月费: fmtCNY(perMonth, 2),
      名义每GB成本: fmtPerGB(costPerGB(57, 300)),
      实际每GB成本: fmtPerGB(effectiveCostPerGB(perMonth, 100, 40)),
      每月未用流量对应金额: fmtCNY(wastedCost(perMonth, 100, 40), 2),
      使用率: fmtPct(40 / 100),
    });
    await expect(out).toContainText(`需一次付清 ${fmtCNY(57)}（3 个月）`);
    await expectNoJunk(out);

    for (const [name, v] of [['months', '0'], ['months', '1.5'], ['price', '-1'], ['gb', '0']] as const) {
      await f(name, v);
      await expectHint(out, '实付金额和每月流量需要大于 0，周期月数需要是不小于 1 的整数');
      await f(name, name === 'months' ? '3' : name === 'price' ? '57' : '100');
    }
    await f('months', '');
    await expectHint(out, '请填写周期月数');
    await f('months', '3');
    await f('used', '-1');
    await expectHint(out, '每月实际使用量不能为负数');
    await root.locator('[data-reset]').click();
    await expectHint(out, '填写实付金额和每月流量');
  });

  test('preset select fills price, months and GB from the data', async ({ page }) => {
    await page.goto('/calculator/');
    const root = toolRoot(page, 'cost-calculator');
    const out = await resultOf(root);
    const presets = REGULAR.filter((o) => o.months != null && o.monthlyGB != null);
    await expect(root.locator('[data-preset-note]')).toContainText(`可选 ${presets.length} 条已收录报价，数据日期 ${DATA_DATE}`);
    const pick = presets.find((o) => o.cycle === 'quarterly') ?? presets[0];
    const select = root.locator('select[name="preset"]');
    await select.selectOption(pick.offerId);
    await expect(root.locator('input[name="price"]')).toHaveValue(String(pick.price));
    await expect(root.locator('input[name="months"]')).toHaveValue(String(pick.months));
    await expect(root.locator('input[name="gb"]')).toHaveValue(String(pick.monthlyGB));
    await expect.poll(() => readStats(out)).toMatchObject({ 折合月费: fmtCNY(pick.perMonth, 2), 名义每GB成本: fmtPerGB(pick.perGB) });
    // 手动改价后不再对应所选套餐，选择被清空
    await root.locator('input[name="price"]').fill(String(pick.price + 1));
    await expect(select).toHaveValue('');
    await expectNoJunk(out);
  });
});

test.describe('compact tools · /', () => {
  test.beforeEach(() => host('/', 'compact BudgetFinder / CostCalculator'));

  test('compact BudgetFinder and CostCalculator on the home page compute from the data', async ({ page }) => {
    await page.goto('/');
    const bf = toolRoot(page, 'budget-finder', true);
    const bfOut = await resultOf(bf);
    await expectHint(bfOut, '填写每月预算');
    await bf.locator('input[name="budget"]').fill('20');
    await expectBudgetMatches(bfOut, REGULAR.filter((o) => o.perMonth != null && o.perMonth <= 20), 20);
    await bf.locator('input[name="budget"]').fill('-1');
    await expectHint(bfOut, '预算需要是大于 0 的数字');

    const cc = toolRoot(page, 'cost-calculator', true);
    const ccOut = await resultOf(cc);
    await expectHint(ccOut, '填写实付金额和每月流量');
    await cc.locator('input[name="price"]').fill('30');
    await cc.locator('input[name="months"]').fill('1');
    await cc.locator('input[name="gb"]').fill('200');
    await expect.poll(() => readStats(ccOut)).toMatchObject({ 折合月费: fmtCNY(30, 2), 名义每GB成本: fmtPerGB(costPerGB(30, 200)) });
    await cc.locator('input[name="gb"]').fill('0');
    await expectHint(ccOut, '实付金额和每月流量需要大于 0');
  });
});

// ---------------------------------------------------------------------------
// 03 年度使用成本计算
// ---------------------------------------------------------------------------
const WITHIN_YEAR = CYCLES.filter((c) => c.months <= 12);
function annualRows(prices: Partial<Record<string, number>>, gb: number | null, missing: string) {
  const monthly = prices.monthly;
  return WITHIN_YEAR.map((c) => {
    const price = prices[c.key];
    if (price == null) return { 购买周期: c.label, 单次实付: missing, '12 个月购买次数': '—', '12 个月合计': '—', 相比连续月付: '—', 每GB成本: '—', total: null as number | null };
    const total = price * (12 / c.months);
    let diff = '基准';
    if (c.key !== 'monthly') {
      if (monthly == null) diff = '无月付价可比';
      else {
        const s = savingVsMonthly(monthly, total, 12);
        diff = s.saved > 0 ? `省 ${fmtCNY(s.saved)}（${fmtPct(s.ratio)}）` : s.saved < 0 ? `多付 ${fmtCNY(-s.saved)}` : '持平';
      }
    }
    return {
      购买周期: c.label, 单次实付: fmtCNY(price), '12 个月购买次数': `${12 / c.months} 次`, '12 个月合计': fmtCNY(total), 相比连续月付: diff,
      每GB成本: fmtPerGB(gb != null && gb > 0 ? costPerGB(total, gb * 12) : null), total,
    };
  });
}
const strip = <T extends { total: number | null }>(rows: T[]) => rows.map(({ total: _t, ...rest }) => rest);
const bestOf = (rows: { 购买周期: string; total: number | null }[]) =>
  rows.filter((r) => r.total != null).reduce((b, r) => ((r.total as number) < (b.total as number) ? r : b));

test.describe('AnnualCost · /calculator/', () => {
  test.beforeEach(() => host('/calculator/', 'AnnualCost'));

  test('plan mode lists 12-month totals per cycle; custom mode; invalid input', async ({ page }) => {
    await page.goto('/calculator/');
    const root = toolRoot(page, 'annual-cost');
    const out = await resultOf(root);
    await expectHint(out, '选择品牌和套餐后');

    // 第一家品牌中，同时有月付和至少两种一年内周期的套餐
    const planId = uniq(REGULAR.filter((o) => o.months != null).map((o) => o.planId)).find((id) => {
      const os = REGULAR.filter((o) => o.planId === id && o.months != null && o.months <= 12);
      return os.some((o) => o.cycle === 'monthly') && os.length >= 3;
    }) as string;
    const offers = REGULAR.filter((o) => o.planId === planId);
    const prices = Object.fromEntries(offers.map((o) => [o.cycle, o.price]));
    const gb = offers[0].monthlyGB;
    await root.locator('select[name="brand"]').selectOption(offers[0].brandId);
    await expect(root.locator('select[name="plan"]')).toBeEnabled();
    await root.locator('select[name="plan"]').selectOption(planId);
    const exp = annualRows(prices, gb, '资料未提供');
    await expect.poll(() => readRows(out.locator('table'))).toEqual(strip(exp));
    const best = bestOf(exp);
    await expect(out.locator('.result')).toContainText(`合计支出最低的购买方式是${best.购买周期}，共 ${fmtCNY(best.total)}`);
    await expect(out).toContainText(`${brandOf(offers[0].brandId).display}「${offers[0].planName}」`);
    await expectNoJunk(out);

    // 自定义输入
    await root.locator('[data-mode="custom"]').click();
    await expect(root.locator('[data-panel="custom"]')).toBeVisible();
    await expect(root.locator('[data-panel="plan"]')).toBeHidden();
    await expectHint(out, '至少填写一个周期的价格');
    const panel = root.locator('[data-panel="custom"]');
    await panel.locator('input[name="monthly"]').fill('20');
    await panel.locator('input[name="annual"]').fill('204');
    const custom = annualRows({ monthly: 20, annual: 204 }, null, '未填写');
    await expect.poll(() => readRows(out.locator('table'))).toEqual(strip(custom));
    expect(custom[3].相比连续月付, 'sanity: ¥204/yr vs ¥20/mo').toBe('省 ¥36（15%）');
    await expect(out.locator('.result')).toContainText(`合计支出最低的购买方式是年付，共 ${fmtCNY(204)}`);

    await panel.locator('input[name="quarterly"]').fill('-1');
    await expectHint(out, '价格和流量需要是大于 0 的数字');
    await panel.locator('input[name="quarterly"]').fill('');
    await panel.locator('input[name="gb"]').fill('0');
    await expectHint(out, '价格和流量需要是大于 0 的数字');
    for (const n of ['monthly', 'annual', 'gb']) await panel.locator(`input[name="${n}"]`).fill('');
    await expectHint(out, '至少填写一个周期的价格');
  });
});

// ---------------------------------------------------------------------------
// 12 月付与年付比较
// ---------------------------------------------------------------------------
test.describe('MonthlyVsAnnual · /calculator/', () => {
  test.beforeEach(() => host('/calculator/', 'MonthlyVsAnnual'));

  test('totals, saving, break-even and verdict; annual dearer than 12× monthly; invalid input; preset', async ({ page }) => {
    await page.goto('/calculator/');
    const root = toolRoot(page, 'monthly-vs-annual');
    const out = await resultOf(root);
    await expectHint(out, '填写同一套餐的月付价和年付价');
    const f = (name: string, v: string) => root.locator(`input[name="${name}"]`).fill(v);

    expect(breakEvenMonths(20, 204), 'sanity: ¥204/yr vs ¥20/mo breaks even in month 11').toBe(11);
    await f('monthly', '20');
    await f('annual', '204');
    await expect(root.locator('input[name="monthsUsed"]')).toHaveValue('12');
    const full = savingVsMonthly(20, 204, 12);
    await expect.poll(() => readStats(out)).toMatchObject({
      '12 个月月付合计': fmtCNY(20 * 12),
      年付折合月费: fmtCNY(monthlyEquivalent(204, 12), 2),
      用满一年年付节省: fmtCNY(full.saved),
      年付回本月数: `${breakEvenMonths(20, 204)} 个月`,
    });
    await expect(out.locator('.callout')).toContainText(`如果用 12 个月，月付合计 ${fmtCNY(240)}，年付比它少花 ${fmtCNY(full.saved)}；年付在用满 11 个月时回本。`);

    await f('monthsUsed', '6');
    const six = savingVsMonthly(20, 204, 6);
    await expect(out.locator('.callout')).toContainText(`如果只用 6 个月，月付合计 ${fmtCNY(120)}，比年付少花 ${fmtCNY(-six.saved)}；要用满 11 个月年付才开始划算。`);

    await f('monthly', '10');
    await f('annual', '130');
    await expect.poll(() => readStats(out)).toMatchObject({ 用满一年年付多付: fmtCNY(10), 年付回本月数: '—' });
    await expect(out).toContainText('年付价高于 12 次月付的合计');
    await expectNoJunk(out);

    for (const v of ['13', '0', '2.5']) {
      await f('monthsUsed', v);
      await expectHint(out, '预计实际使用月数请填 1 到 12 之间的整数');
    }
    await f('monthsUsed', '12');
    await f('monthly', '0');
    await expectHint(out, '月付价和年付价都需要大于 0');
    await f('monthly', '');
    await expectHint(out, '填写同一套餐的月付价和年付价');

    // 预设：同时有月付与年付的常规套餐
    const pairs = uniq(REGULAR.map((o) => o.planId)).filter((id) => ['monthly', 'annual'].every((c) => REGULAR.some((o) => o.planId === id && o.cycle === c)));
    await expect(root.locator('[data-preset-note]')).toContainText(`共 ${pairs.length} 个已收录套餐同时有月付价和年付价`);
    const id = pairs[0];
    const m = REGULAR.find((o) => o.planId === id && o.cycle === 'monthly') as TestOffer;
    const a = REGULAR.find((o) => o.planId === id && o.cycle === 'annual') as TestOffer;
    await root.locator('select[name="preset"]').selectOption(id);
    await expect(root.locator('input[name="monthly"]')).toHaveValue(String(m.price));
    await expect(root.locator('input[name="annual"]')).toHaveValue(String(a.price));
    await expect.poll(() => readStats(out)).toMatchObject({ '12 个月月付合计': fmtCNY(m.price * 12) });
  });
});

// ---------------------------------------------------------------------------
// 套餐比较
// ---------------------------------------------------------------------------
const discountCell = (o: TestOffer): string => (o.discount === 'yes' && o.discountedPrice != null ? fmtCNY(o.discountedPrice) : o.discount === 'no' ? '不适用' : '未注明');

test.describe('PlanCompare · /plans/', () => {
  test.beforeEach(() => host('/plans/', 'PlanCompare'));

  test('compares chosen offers side by side, flags the lowest, adds and removes slots', async ({ page }) => {
    await page.goto('/plans/');
    const root = toolRoot(page, 'plan-compare');
    const out = await resultOf(root);
    await expectHint(out, '至少在两栏中各选一条报价');
    const slots = root.locator('[data-slot]');
    await expect(slots.nth(0)).toBeVisible();
    await expect(slots.nth(1)).toBeVisible();
    await expect(slots.nth(2)).toBeHidden();

    const a = REGULAR.find((o) => o.brandId === BRANDS[0].id && o.cycle === 'monthly') as TestOffer;
    const b = REGULAR.find((o) => o.brandId === BRANDS[1].id && o.cycle === 'annual') ?? (REGULAR.find((o) => o.brandId === BRANDS[1].id) as TestOffer);
    await expect(root.locator('select[name="offer1"]')).toBeDisabled();
    await root.locator('select[name="brand1"]').selectOption(a.brandId);
    await expect(root.locator('select[name="offer1"]')).toBeEnabled();
    await expect(root.locator('select[name="offer1"] option')).toHaveCount(REGULAR.filter((o) => o.brandId === a.brandId).length + 1);
    await root.locator('select[name="offer1"]').selectOption(a.offerId);
    await expect(out).toContainText('已选 1 条报价');
    let cards = await readCards(out);
    expect(cards).toHaveLength(1);
    const expectCard = (card: Record<string, string>, o: TestOffer) => {
      expect(card._title).toBe(o.brandName);
      expect(card['购买周期']).toBe(o.cycleLabel);
      startsWithValue(card['实付金额'], fmtCNY(o.price));
      expect(card['折合月费']).toBe(o.perMonth != null ? `${fmtCNY(o.perMonth, 2)}/月` : '无周期，不折算');
      startsWithValue(card['每GB成本'], o.perGB != null ? fmtPerGB(o.perGB) : '无法计算');
      startsWithValue(card['用码后实付'], discountCell(o));
    };
    expectCard(cards[0], a);

    await root.locator('select[name="brand2"]').selectOption(b.brandId);
    await root.locator('select[name="offer2"]').selectOption(b.offerId);
    await expect(out.locator('article')).toHaveCount(2);
    cards = await readCards(out);
    expectCard(cards[0], a);
    expectCard(cards[1], b);
    const minPrice = Math.min(a.price, b.price);
    expect(cards.map((c) => c['实付金额'].includes('本组最低')), '“本组最低” on the cheaper offer').toEqual([a.price === minPrice, b.price === minPrice]);
    const minPg = Math.min(a.perGB ?? Infinity, b.perGB ?? Infinity);
    expect(cards.map((c) => c['每GB成本'].includes('本组最低')), '“本组最低” on the lower cost per GB').toEqual([a.perGB === minPg, b.perGB === minPg]);
    if (a.cycle !== b.cycle) await expect(out).toContainText('所选报价的购买周期不同');
    await expectNoJunk(out);

    // 加栏 / 减栏
    const add = root.locator('[data-add]');
    await add.click();
    await expect(slots.nth(2)).toBeVisible();
    await expect(root.locator('[data-slot-hint]')).toHaveText(`当前 3 栏，最多 ${await slots.count()} 栏`);
    await add.click();
    await expect(slots.nth(3)).toBeVisible();
    await expect(add).toBeDisabled();
    await expect(root.locator('[data-slot-hint]')).toContainText('上限');
    await slots.nth(3).locator('[data-remove]').click();
    await expect(slots.nth(3)).toBeHidden();
    await expect(add).toBeEnabled();

    // 取消选择回到提示
    await root.locator('select[name="brand1"]').selectOption('');
    await expect(root.locator('select[name="offer1"]')).toBeDisabled();
    await expect(out.locator('article')).toHaveCount(1);
    await root.locator('select[name="brand2"]').selectOption('');
    await expectHint(out, '至少在两栏中各选一条报价');
  });
});

// ---------------------------------------------------------------------------
// 灵活套餐筛选
// ---------------------------------------------------------------------------
test.describe('FlexibleFinder · /plans/', () => {
  test.beforeEach(() => host('/plans/', 'FlexibleFinder'));

  test('filters by type, cycle, traffic range and budget band; impossible combination shows a hint', async ({ page }) => {
    await page.goto('/plans/');
    const root = toolRoot(page, 'flexible-finder');
    const out = await resultOf(root);
    const chip = (group: string, value: string) => root.locator(`[data-group="${group}"][data-value="${value}"]`);
    const N = REGULAR.length;
    const showing = async (rows: TestOffer[], shown = Math.min(20, rows.length)) => {
      await expect(out).toContainText(`共 ${rows.length} 条报价符合条件，当前显示 ${shown} 条`);
      await expect(out.locator('table tbody tr')).toHaveCount(shown);
    };

    // 无条件时列出全部常规报价，按实付金额从低到高
    await showing(REGULAR);
    let rows = await readRows(out.locator('table'));
    expect(rows[0]['实付金额']).toBe(fmtCNY(minOf(REGULAR.map((o) => o.price))));
    const prices = rows.map((r) => money(r['实付金额']));
    expect(prices, 'sorted by 实付金额 ascending').toEqual([...prices].sort((x, y) => x - y));
    if (N > 20) {
      await root.locator('[data-more]').click();
      await showing(REGULAR, Math.min(40, N));
    }

    await chip('type', 'non-expiring').click();
    const packs = REGULAR.filter((o) => o.type === 'non-expiring');
    await showing(packs);
    rows = await readRows(out.locator('table'));
    expect(rows.every((r) => r['折合月费'] === '无周期'), 'non-expiring packs have no monthly equivalent').toBe(true);

    await chip('cycle', 'monthly').click();
    await expectHint(out, '没有符合当前条件组合的已收录报价');
    await expect(out).toContainText('不限时流量包只有“一次性”这一种购买方式');
    await expect(root.locator('[data-more-wrap]')).toBeHidden();

    await root.locator('[data-reset]').click();
    await expect(chip('type', '')).toHaveAttribute('aria-pressed', 'true');
    await showing(REGULAR);

    await chip('range', 'r2').click();
    const inR2 = REGULAR.filter((o) => {
      const g = o.monthlyGB ?? o.totalGB;
      return g != null && g > 100 && g <= 300;
    });
    await showing(inR2);

    await chip('band', '10-20').click();
    const banded = inR2.filter((o) => o.perMonth != null && budgetBand(o.perMonth) === '10-20');
    await root.locator('select[name="sort"]').selectOption('perGB');
    if (banded.length > 0) {
      await showing(banded);
      rows = await readRows(out.locator('table'));
      expect(rows[0]['每GB成本'], 'sorted by cost per GB').toBe(fmtPerGB(minOf(banded.map((o) => o.perGB))));
    } else await expectHint(out, '没有符合当前条件组合的已收录报价');
    await expectNoJunk(out);
  });
});

// ---------------------------------------------------------------------------
// 多品牌比较
// ---------------------------------------------------------------------------
function brandFacts(id: string) {
  const os = REGULAR.filter((o) => o.brandId === id);
  const monthly = os.filter((o) => o.type === 'cycle' && o.cycle === 'monthly');
  const cyc = os.filter((o) => o.type === 'cycle' && o.perGB != null);
  const annual = os.filter((o) => o.cycle === 'annual' && (o.type === 'cycle' || o.type === 'annual-small'));
  const b = brandOf(id);
  return {
    入门月付: monthly.length ? fmtCNY(minOf(monthly.map((o) => o.price))) : '资料未注明',
    最低每GB成本: cyc.length ? fmtPerGB(minOf(cyc.map((o) => o.perGB))) : '资料未注明',
    年付最低实付: annual.length ? fmtCNY(minOf(annual.map((o) => o.price))) : '未收录年付报价',
    节点数: b.network.nodeCount != null ? `${b.network.nodeCount}${b.network.nodeCountPlus ? '+' : ''}` : '资料未注明',
  };
}

test.describe('BrandCompare · /brands/', () => {
  test.beforeEach(() => host('/brands/', 'BrandCompare'));

  test('compares 2–4 brands with values computed from the data and enforces the limit', async ({ page }) => {
    await page.goto('/brands/');
    const root = toolRoot(page, 'brand-compare');
    const out = await resultOf(root);
    await expectHint(out, '请至少选择 2 个品牌');
    const chip = (id: string) => root.locator(`[data-brand="${id}"]`);
    const [a, b, c, d, e] = BRANDS;

    await chip(a.id).click();
    await expect(chip(a.id)).toHaveAttribute('aria-pressed', 'true');
    await expectHint(out, '再选 1 个即可开始比较');
    await chip(b.id).click();
    await expect(out.locator('article')).toHaveCount(2);

    // 桌面为表格、移动端为卡片；两者内容一致
    const table = out.locator('table');
    const cardBox = out.locator('article').first();
    if (wide(page)) {
      await expect(table).toBeVisible();
      await expect(cardBox).toBeHidden();
    } else {
      await expect(table).toBeHidden();
      await expect(cardBox).toBeVisible();
    }
    const cards = await readCards(out);
    for (const [i, brand] of [a, b].entries()) {
      const want = brandFacts(brand.id);
      expect(cards[i]._title).toBe(brand.display);
      for (const [k, v] of Object.entries(want)) startsWithValue(cards[i][k], v);
    }
    const tableRows = await table.locator('tbody tr').evaluateAll((trs) =>
      Object.fromEntries(trs.map((tr) => [(tr.querySelector('th')?.textContent ?? '').trim(), Array.from(tr.querySelectorAll('td')).map((td) => (td.textContent ?? '').replace(/\s+/g, ' ').trim())])),
    );
    expect(tableRows['入门月付'], 'desktop table and mobile cards show the same values').toEqual([cards[0]['入门月付'], cards[1]['入门月付']]);

    await chip(c.id).click();
    await chip(d.id).click();
    await expect(out.locator('article')).toHaveCount(4);
    await chip(e.id).click();
    await expect(root.locator('[data-msg]')).toContainText('最多同时比较 4 个品牌');
    await expect(chip(e.id)).toHaveAttribute('aria-pressed', 'false');
    await expect(out.locator('article')).toHaveCount(4);
    await chip(a.id).click();
    await expect(out.locator('article')).toHaveCount(3);
    await expectNoJunk(out);
    await root.locator('[data-clear]').click();
    await expectHint(out, '请至少选择 2 个品牌');
  });
});

// ---------------------------------------------------------------------------
// 06 优惠价格计算
// ---------------------------------------------------------------------------
test.describe('DiscountCalc · /knowledge/discounts/', () => {
  test.beforeEach(() => host('/knowledge/discounts/', 'DiscountCalc'));

  test('free calculator and plan lookup follow the discount data; invalid input shows hints', async ({ page }) => {
    await page.goto('/knowledge/discounts/');
    const root = toolRoot(page, 'discount-calc');
    const planOut = root.locator('[data-result="plan"]');
    const freeOut = root.locator('[data-result="free"]');
    await expect(planOut).toHaveAttribute('aria-live', 'polite');
    await expect(freeOut).toHaveAttribute('aria-live', 'polite');
    await expectHint(planOut, '选择品牌和套餐周期后');
    await expectHint(freeOut, '填写原价和折扣后显示折后金额');

    // 自由计算：204 元打 8 折
    const after = applyDiscount(204, 0.8);
    expect(fmtCNY(after, 2), 'sanity: 204 × 0.8').toBe('¥163.20');
    await root.locator('input[name="price"]').fill('204');
    await root.locator('input[name="rate"]').fill('8');
    await expect.poll(() => readStats(freeOut)).toMatchObject({ 原价: fmtCNY(204), 折后实付: fmtCNY(after, 2), 节省金额: fmtCNY(round(204 - after, 2), 2) });
    await expect(freeOut).toContainText(`约为原价的 ${fmtPct(0.2)}`);
    for (const [name, v] of [['rate', '11'], ['rate', '0'], ['price', '-1']] as const) {
      await root.locator(`input[name="${name}"]`).fill(v);
      await expectHint(freeOut, '折扣请填大于 0 且不超过 10 的数字');
      await root.locator(`input[name="${name}"]`).fill(name === 'rate' ? '8' : '204');
    }
    await root.locator('input[name="price"]').fill('');
    await expectHint(freeOut, '填写原价和折扣后显示折后金额');

    // 资料写明适用：给出折后价
    const yes = REGULAR.find((o) => o.discount === 'yes' && o.discountedPrice != null) as TestOffer;
    const code = DISCOUNTS.find((x) => x.brandId === yes.brandId)?.code as string;
    await root.locator('select[name="brand"]').selectOption(yes.brandId);
    await expect(root.locator('[data-code-info]')).toContainText(code);
    await expect(root.locator('select[name="offer"] option')).toHaveCount(REGULAR.filter((o) => o.brandId === yes.brandId).length);
    await root.locator('select[name="offer"]').selectOption(yes.offerId);
    await expect(planOut).toContainText('资料写明适用');
    await expect.poll(() => readStats(planOut)).toMatchObject({
      '原价（实付金额）': fmtCNY(yes.price),
      折后实付: fmtCNY(yes.discountedPrice, 2),
      节省金额: fmtCNY(round(yes.price - (yes.discountedPrice as number), 2), 2),
    });
    await expectNoJunk(planOut);

    // 资料写明不适用：不给折后价
    const no = REGULAR.find((o) => o.discount === 'no');
    if (no) {
      await root.locator('select[name="brand"]').selectOption(no.brandId);
      await root.locator('select[name="offer"]').selectOption(no.offerId);
      await expect(planOut).toContainText('资料写明不适用');
      await expect(planOut).toContainText('不在优惠码范围内');
      await expect.poll(() => readStats(planOut)).not.toHaveProperty('折后实付');
    }
    // 只有优惠码、没有折扣幅度：不计算折后价
    const noRate = DISCOUNTS.find((x) => x.rate == null && REGULAR.some((o) => o.brandId === x.brandId));
    if (noRate) {
      await root.locator('select[name="brand"]').selectOption(noRate.brandId);
      await expect(planOut).toContainText('没有注明折扣幅度，无法计算折后价');
      await expect.poll(() => readStats(planOut)).not.toHaveProperty('折后实付');
      await expectNoJunk(planOut);
    }
  });
});

// ---------------------------------------------------------------------------
// 07 每月流量需求估算
// ---------------------------------------------------------------------------
test.describe('TrafficEstimator · /knowledge/traffic/', () => {
  test.beforeEach(() => host('/knowledge/traffic/', 'TrafficEstimator'));

  test('estimates monthly GB from daily hours, suggests a tier and lists fitting monthly plans', async ({ page }) => {
    await page.goto('/knowledge/traffic/');
    const root = toolRoot(page, 'traffic-estimator');
    const out = await resultOf(root);
    await expectHint(out, '至少填写一项用途');
    const f = (name: string, v: string) => root.locator(`input[name="${name}"]`).fill(v);

    await f('h-web', '2');
    await f('h-v1080', '1');
    const total = estimateMonthlyGB({ web: 2, v1080: 1 }, 0);
    expect(total, 'sanity: 2 h web + 1 h 1080p a day ≈ 81 GB/month').toBe(81);
    const suggest = Math.ceil((total * 1.2) / 10) * 10;
    await expect.poll(() => readStats(out)).toMatchObject({ 估算每月用量: `约 ${fmtGB(total)}`, 建议关注的每月流量: `不少于 ${fmtGB(suggest)}` });
    await expect(out).toContainText(`约 ${fmtGB(estimateMonthlyGB({ v1080: 1 }, 0))}`);
    const fit = REGULAR.filter((o) => o.cycle === 'monthly' && o.monthlyGB != null && o.monthlyGB >= suggest);
    if (fit.length > 0) {
      await expect(out).toContainText(`有 ${fit.length} 个每月流量不少于 ${fmtGB(suggest)}`);
      const rows = await readRows(out.locator('table'));
      expect(rows.length).toBe(Math.min(5, fit.length));
      expect(rows[0]['实付金额']).toBe(fmtCNY(minOf(fit.map((o) => o.price))));
    } else await expect(out).toContainText(`没有每月流量达到 ${fmtGB(suggest)} 的档位`);

    await f('download', '50');
    const withDl = estimateMonthlyGB({ web: 2, v1080: 1 }, 50);
    await expect.poll(() => readStats(out)).toMatchObject({ 估算每月用量: `约 ${fmtGB(withDl)}` });
    await expectNoJunk(out);

    await f('h-web', '25');
    await expectHint(out, '每天小时数请填 0 到 24 之间的数字');
    await f('h-web', '2');
    await f('download', '-5');
    await expectHint(out, '每天小时数请填 0 到 24 之间的数字');
    await root.locator('[data-reset]').click();
    await expectHint(out, '至少填写一项用途');
  });
});

// ---------------------------------------------------------------------------
// 用户需求匹配
// ---------------------------------------------------------------------------
test.describe('ConsumerMatch · /guide/', () => {
  test.beforeEach(() => host('/guide/', 'ConsumerMatch'));

  test('use + frequency + budget + payment give a traffic range and matching offers; invalid input shows hints', async ({ page }) => {
    await page.goto('/guide/');
    const root = toolRoot(page, 'consumer-match');
    const out = await resultOf(root);
    await expectHint(out, '先在第 1 步选择至少一种用途');

    await root.locator('[data-use="web"]').click();
    await expect(root.locator('[data-use="web"]')).toHaveAttribute('aria-pressed', 'true');
    const lo = estimateMonthlyGB({ web: 1 }, 0, 30);
    const hi = estimateMonthlyGB({ web: 3 }, 0, 30);
    await expect(out).toContainText(`估算月流量：约 ${fmtGB(lo)} – ${fmtGB(hi)}`);
    const need = Math.ceil(hi);
    const pool = REGULAR.filter((o) => o.perMonth != null && o.monthlyGB != null && o.type === 'cycle' && o.cycle === 'monthly');
    const rows = pool.filter((o) => (o.monthlyGB as number) >= need);
    await expect(out).toContainText(`共 ${rows.length} 条报价符合：每月流量不少于 ${fmtGB(need)}。`);
    const shown = await readRows(out.locator('table').first());
    expect(shown.length).toBe(Math.min(8, rows.length));
    expect(shown[0]['每GB成本']).toBe(fmtPerGB(minOf(rows.map((o) => o.perGB))));
    await expect(out).toContainText(`折合月费 ${fmtCNY(minOf(rows.map((o) => o.perMonth)), 2)}`);

    await root.locator('input[name="budget"]').fill('20');
    const inBudget = rows.filter((o) => (o.perMonth as number) <= 20);
    if (inBudget.length > 0) await expect(out).toContainText(`共 ${inBudget.length} 条报价符合：每月流量不少于 ${fmtGB(need)}、折合月费不超过 ${fmtCNY(20)}`);
    else await expect(out).toContainText('没有找到');
    await expectNoJunk(out);
    for (const bad of ['0', '-3']) {
      await root.locator('input[name="budget"]').fill(bad);
      await expectHint(out, '预算需要是大于 0 的数字');
    }
    await root.locator('input[name="budget"]').fill('');

    // 偶尔使用 + 可以预付：不限时流量包
    await root.locator('[data-freq="occasional"]').click();
    await root.locator('[data-pay="prepay"]').click();
    const hiOcc = estimateMonthlyGB({ web: 3 }, 0, 4);
    await expect(out).toContainText(`估算月流量：约 ${fmtGB(estimateMonthlyGB({ web: 1 }, 0, 4))} – ${fmtGB(hiOcc)}`);
    const packs = REGULAR.filter((o) => o.type === 'non-expiring' && o.totalGB != null && o.totalGB >= Math.ceil(hiOcc));
    if (packs.length > 0) await expect(out).toContainText(`共 ${packs.length} 个流量包的总流量不少于 ${fmtGB(Math.ceil(hiOcc))}`);

    // 下载用途需要填写下载量
    await root.locator('[data-use="download"]').click();
    await expect(root.locator('[data-download-field]')).toBeVisible();
    await root.locator('input[name="downloadGB"]').fill('-5');
    await expectHint(out, '请填写每月大约下载多少 GB');
    await root.locator('input[name="downloadGB"]').fill('50');
    await expect(out).toContainText(`约 ${fmtGB(estimateMonthlyGB({ web: 1 }, 50, 4))} – ${fmtGB(estimateMonthlyGB({ web: 3 }, 50, 4))}`);
    await expectNoJunk(out);

    await root.locator('[data-use="web"]').click();
    await root.locator('[data-use="download"]').click();
    await expect(root.locator('[data-download-field]')).toBeHidden();
    await expectHint(out, '先在第 1 步选择至少一种用途');
  });
});

// ---------------------------------------------------------------------------
// 真实网络质量比较
// ---------------------------------------------------------------------------
test.describe('NetworkBenchmark · /reviews/', () => {
  test.beforeEach(() => host('/reviews/', 'NetworkBenchmark'));

  test('lists every non-pending record and filters by brand, kind, source and region', async ({ page }) => {
    await page.goto('/reviews/');
    const root = toolRoot(page, 'network-benchmark');
    const out = await resultOf(root);
    const recs = BENCHMARKS.filter((r) => !r.pending);
    const count = async (n: number) => {
      await expect(out).toContainText(`共 ${n} 条记录`);
      await expect(out.locator('table tbody tr')).toHaveCount(n);
    };

    await count(recs.length);
    let rows = await readRows(out.locator('table'));
    const newest = recs.map((r) => r.testDate ?? '').sort().at(-1) as string;
    expect(rows[0]['日期与时段'], 'default order: newest test date first').toContain(newest);
    expect(new Set(rows.map((r) => r['来源'])), 'source column only shows recorded source types').toEqual(new Set(recs.map((r) => r.sourceType)));

    const brandId = recs[0].brandId;
    await root.locator('select[name="brand"]').selectOption(brandId);
    await count(recs.filter((r) => r.brandId === brandId).length);
    rows = await readRows(out.locator('table'));
    expect(uniq(rows.map((r) => r['品牌']))).toEqual([brandOf(brandId).display]);
    await root.locator('select[name="brand"]').selectOption('');

    await root.locator('[data-kind="latency-panel"]').click();
    const panels = recs.filter((r) => r.kind === 'latency-panel');
    await count(panels.length);
    const absent = uniq(recs.map((r) => r.sourceType)).find((s) => !panels.some((r) => r.sourceType === s));
    if (absent) {
      await root.locator(`[data-source="${absent}"]`).click();
      await expectHint(out, '没有符合当前筛选条件的实测记录');
      await root.locator('[data-source=""]').click();
    }
    await root.locator('[data-kind=""]').click();
    await count(recs.length);

    const region = recs.flatMap((r) => r.regions.map((x) => x.region))[0];
    if (region) {
      await root.locator('select[name="region"]').selectOption(region);
      await count(recs.filter((r) => r.regions.some((x) => x.region === region) || r.regionSpeeds.some((x) => x.region === region)).length);
      await expect(out).toContainText(`均含“${region}”读数`);
      await root.locator('select[name="region"]').selectOption('');
    }

    // CLAUDE.md 第 6 条：不同时段、不同来源的读数不排名，所以工具不提供按延迟或速度数值排序
    const sortValues = await root.locator('select[name="sort"] option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
    expect(sortValues, 'only date / brand ordering is offered, never a value-based sort').toEqual(['date', 'date-asc', 'brand']);
    await expect(root.locator('.callout-warn').first()).toContainText('不提供按延迟或速度高低排序');

    await root.locator('select[name="sort"]').selectOption('date-asc');
    await expect(out).toContainText('当前按测试日期从旧到新排列');
    rows = await readRows(out.locator('table'));
    const oldest = recs.map((r) => r.testDate).filter((d): d is string => d != null).sort()[0];
    expect(rows[0]['日期与时段'], 'date-asc: oldest test date first').toContain(oldest);

    await root.locator('select[name="sort"]').selectOption('brand');
    await expect(out).toContainText('当前按品牌分组');
    rows = await readRows(out.locator('table'));
    const seq = rows.map((r) => r['品牌']);
    expect(seq.filter((b, i) => i === 0 || b !== seq[i - 1]).length, 'brand: each brand’s records are contiguous').toBe(uniq(seq).length);
    await expect(out.locator('caption')).toContainText('不是名次');
    await expectNoJunk(out);
  });
});

// ---------------------------------------------------------------------------
// 历史价格查询
// ---------------------------------------------------------------------------
test.describe('PriceHistory · /price-archive/', () => {
  test.beforeEach(() => host('/price-archive/', 'PriceHistory'));

  test('shows the saved snapshots of a brand and does not compute changes from a single snapshot', async ({ page }) => {
    await page.goto('/price-archive/');
    const root = toolRoot(page, 'price-history');
    const out = await resultOf(root);
    await expectHint(out, '选择品牌后');
    const brand = BRANDS[0];
    const snaps = PRICE_HISTORY.snapshots
      .map((s) => ({ date: s.date, e: s.entries.find((x) => x.brandId === brand.id) }))
      .filter((x) => x.e)
      .sort((x, y) => x.date.localeCompare(y.date));
    await root.locator('select[name="brand"]').selectOption(brand.id);
    const cell = (v: number | null | undefined, plan: string | null | undefined) => (v != null ? `${fmtCNY(v)}${plan ? `（${plan}）` : ''}` : '该快照未记录');
    await expect.poll(() => readRows(out.locator('table'))).toEqual(
      snaps.map((s, i) => ({
        快照日期: s.date,
        入门月付: cell(s.e?.entryMonthly, s.e?.entryPlan),
        年付最低实付: cell(s.e?.minAnnual, s.e?.minAnnualPlan),
        ...(snaps.length >= 2 ? { 与上一快照相比: i === 0 ? '首个快照，无更早记录' : expect.any(String) } : {}),
      })),
    );
    if (snaps.length < 2) {
      await expect(out).toContainText(`目前只有 ${snaps.length} 个快照，无法显示变化`);
      await expect(out.locator('th', { hasText: '与上一快照相比' })).toHaveCount(0);
    }
    await expectNoJunk(out);
    await root.locator('select[name="brand"]').selectOption('');
    await expectHint(out, '选择品牌后');
  });
});

// ---------------------------------------------------------------------------
// 性价比评分计算
// ---------------------------------------------------------------------------
/** 评估标准公开的线性锚点：≤best 满分，≥worst 0 分，中间线性，保留 1 位小数 */
const anchorScore = (v: number, a: { best: number; worst: number; max: number }): number =>
  Math.round(Math.min(Math.max((a.worst - v) / (a.worst - a.best), 0), 1) * a.max * 10) / 10;

test.describe('ValueScore · /methodology/', () => {
  test.beforeEach(() => host('/methodology/', 'ValueScore'));

  test('brand mode shows raw inputs and anchor scores; custom trial; invalid input', async ({ page }) => {
    await page.goto('/methodology/');
    const root = toolRoot(page, 'value-score');
    const out = await resultOf(root);
    await expectHint(out, '选择品牌后');

    const brand = BRANDS[0];
    const cycleOffers = PLANS.filter((p) => p.brandId === brand.id && p.type === 'cycle' && !isLimited(p)).flatMap(planOffers);
    const monthly = cycleOffers.filter((o) => o.cycle === 'monthly');
    const entry = minOf(monthly.map((o) => o.price));
    const hasUnit = monthly.some((o) => o.monthlyGB) && cycleOffers.some((o) => o.perGB != null);
    const ratedMax = 10 + 10 + (monthly.length ? 25 : 0) + (hasUnit ? 20 : 0);
    await root.locator('select[name="brand"]').selectOption(brand.id);
    await expect(out).toContainText(`已评 ${ratedMax} 分中得`);
    await expect(out).toContainText('待可比实测，暂不出分');
    const rows = await readRows(out.locator('table'));
    const entryRow = rows.find((r) => r['输入项'] === '最低常规月付');
    expect(entryRow?.['数值']).toBe(fmtCNY(entry));
    expect(entryRow?.['折算得分']).toBe(`${anchorScore(entry, ANCHORS.entryMonthly)} / ${ANCHORS.entryMonthly.max}`);
    await expectNoJunk(out);

    await root.locator('[data-mode="custom"]').click();
    await expect(root.locator('[data-panel="custom"]')).toBeVisible();
    await expectHint(out, '填写任意一项数值后开始试算');
    const f = (name: string, v: string) => root.locator(`input[name="${name}"]`).fill(v);
    expect(anchorScore(25, ANCHORS.entryMonthly) + anchorScore(190, ANCHORS.minYearly), 'sanity: ¥25 entry + ¥190/yr').toBe(12.5);
    await f('entryMonthly', '25');
    await expect(out).toContainText('两项输入填齐后出分');
    await f('minYearly', '190');
    const price = round(anchorScore(25, ANCHORS.entryMonthly) + anchorScore(190, ANCHORS.minYearly), 1);
    await expect(out.locator(`[aria-label="套餐价格 ${price} / 25"]`)).toBeVisible();
    await f('mainstreamPerGB', '0.1');
    await f('bestPerGB', '0.1');
    const unit = round(anchorScore(0.1, ANCHORS.mainstreamPerGB) + anchorScore(0.1, ANCHORS.bestPerGB), 1);
    await expect(out.locator(`[aria-label="单位流量成本 ${unit} / 20"]`)).toBeVisible();
    await expectNoJunk(out);

    await f('entryMonthly', '0');
    await expectHint(out, '“最低常规月付”需要是大于 0 的数字');
    await f('entryMonthly', '-4');
    await expectHint(out, '“最低常规月付”需要是大于 0 的数字');
  });
});

// ---------------------------------------------------------------------------
// 14 个人套餐收藏清单
// ---------------------------------------------------------------------------
test.describe('Shortlist · /tools/', () => {
  test.beforeEach(() => {
    host('/tools/', 'Shortlist');
    host('/budget/', 'BudgetFinder (收藏 source)');
    host('/plans/', 'FlexibleFinder (收藏 source)');
  });

  test('收藏 in BudgetFinder and FlexibleFinder → listed on /tools/ → remove and clear empties localStorage', async ({ page }) => {
    await page.goto('/tools/');
    const listRoot = toolRoot(page, 'shortlist');
    const out = await resultOf(listRoot);
    await expectHint(out, '清单还是空的');
    await expect(listRoot.locator('[data-clear]')).toBeHidden();

    // 从预算匹配收藏第一条
    await page.goto('/budget/');
    const bf = toolRoot(page, 'budget-finder');
    await bf.locator('input[name="budget"]').fill('20');
    const btn1 = bf.locator('[data-result] table').first().locator('[data-shortlist]').first();
    await expect(btn1).toHaveText('收藏');
    await expect(btn1).toHaveAttribute('aria-pressed', 'false');
    const id1 = (await btn1.getAttribute('data-shortlist')) as string;
    await btn1.click();
    await expect(btn1).toHaveText('已收藏');
    await expect(btn1).toHaveAttribute('aria-pressed', 'true');
    expect(await readShortlist(page)).toEqual([id1]);

    // 从灵活筛选再收藏一条不同的报价；已收藏的显示“已收藏”
    await page.goto('/plans/');
    const ff = toolRoot(page, 'flexible-finder');
    const btns = ff.locator('[data-result] [data-shortlist]');
    await expect(btns.first()).toBeVisible();
    const ids = await btns.evaluateAll((bs) => bs.map((b) => b.getAttribute('data-shortlist') ?? ''));
    if (ids.includes(id1)) await expect(btns.nth(ids.indexOf(id1))).toHaveText('已收藏');
    const idx = ids.findIndex((x) => x !== id1);
    const id2 = ids[idx];
    await btns.nth(idx).click();
    await expect(btns.nth(idx)).toHaveText('已收藏');
    expect(await readShortlist(page)).toEqual([id1, id2]);

    // 清单页按加入顺序列出，数值与数据一致
    await page.goto('/tools/');
    await expect(out).toContainText('已收藏 2 条报价');
    const rows = await readRows(out.locator('table'));
    const want = (o: TestOffer) => ({
      品牌: o.brandName, 套餐: o.planName, 购买周期: o.cycleLabel, 实付金额: fmtCNY(o.price),
      折合月费: o.perMonth != null ? `${fmtCNY(o.perMonth, 2)}/月` : '无周期', 每GB成本: fmtPerGB(o.perGB),
    });
    expect(rows).toEqual([expect.objectContaining(want(offerById(id1))), expect.objectContaining(want(offerById(id2)))]);
    await expect(listRoot.locator('[data-clear]')).toBeVisible();
    await expectNoJunk(out);

    // 移除一条，再清空
    await out.locator(`[data-remove="${id1}"]`).click();
    await expect(out.locator('table tbody tr')).toHaveCount(1);
    expect(await readShortlist(page)).toEqual([id2]);
    await listRoot.locator('[data-clear]').click();
    await expectHint(out, '清单还是空的');
    await expect(listRoot.locator('[data-clear]')).toBeHidden();
    const stored = await readShortlist(page);
    expect(stored == null || (Array.isArray(stored) && stored.length === 0), `localStorage shortlist should be empty, got ${JSON.stringify(stored)}`).toBe(true);
  });
});
