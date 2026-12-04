// src/lib/pricing.ts 单元测试。直接导入 TS 源文件（Node ≥ 22.18 / 23.6 内置类型剥离，无需构建）。
// 运行：npm run test:calc（= node --test tests/unit/）
// 约定：纯函数用固定样例（数值取自 2026-12-03 资料，写成字面量，资料更新不影响这些测试）；
// 真实 data/*.json 只用来检查不变量与优惠码人工核对表。
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CYCLES, CYCLE_LABEL, CYCLE_MONTHS, BUDGET_BANDS, round, monthlyEquivalent, costPerGB, effectiveCostPerGB, wastedCost,
  budgetBand, applyDiscount, savingVsMonthly, breakEvenMonths, planOffers, discountApplies,
  fmtCNY, fmtPerGB, fmtGB, fmtPct, USAGE_RATES, estimateMonthlyGB,
} from '../../src/lib/pricing.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJSON = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const PLANS = readJSON('data/plans.json');
const DISCOUNTS = readJSON('data/discounts.json');

/** 浮点比较：除法结果与字面量之间允许极小误差 */
const near = (actual, expected, eps = 1e-9) => assert.ok(actual != null && Math.abs(actual - expected) <= eps, `${actual} 与预期 ${expected} 相差超过 ${eps}`);
/** 合成套餐（字段与 data/plans.json 相同） */
const synth = (over) => ({ id: 'fx-1', brandId: 'fx', name: '测试档', group: '周期套餐', type: 'cycle', trafficGB: 100, trafficPeriod: 'month', prices: {}, oneTimePrice: null, note: null, raw: '', ...over });

describe('周期与预算档常量', () => {
  test('CYCLES 顺序、月数与中文名', () => {
    assert.deepEqual(CYCLES.map((c) => c.key), ['monthly', 'quarterly', 'semiannual', 'annual', 'biennial', 'triennial']);
    assert.deepEqual(CYCLES.map((c) => c.months), [1, 3, 6, 12, 24, 36]);
    assert.deepEqual(CYCLES.map((c) => c.label), ['月付', '季付', '半年付', '年付', '两年付', '三年付']);
    assert.equal(CYCLE_LABEL.once, '一次性');
    assert.equal(CYCLE_MONTHS.annual, 12);
    assert.equal(CYCLE_MONTHS.once, undefined, '一次性流量包没有周期月数，不能参与折合月费换算');
  });

  test('BUDGET_BANDS 首尾相接、无空档，URL 与 key 对应', () => {
    assert.equal(BUDGET_BANDS[0].min, 0);
    assert.equal(BUDGET_BANDS.at(-1).max, Infinity);
    for (let i = 0; i < BUDGET_BANDS.length - 1; i++) assert.equal(BUDGET_BANDS[i].max, BUDGET_BANDS[i + 1].min, `${BUDGET_BANDS[i].key} 与下一档之间有空档或重叠`);
    for (const b of BUDGET_BANDS) assert.equal(b.url, `/budget/${b.key}/`);
  });

  test('budgetBand 边界：下限含、上限不含', () => {
    const cases = [[0, 'under-10'], [9.99, 'under-10'], [10, '10-20'], [19.99, '10-20'], [20, '20-50'], [49.99, '20-50'], [50, '50-plus'], [1249, '50-plus']];
    for (const [v, key] of cases) assert.equal(budgetBand(v), key, `¥${v}/月`);
    for (const b of BUDGET_BANDS) {
      assert.equal(budgetBand(b.min), b.key, `${b.key} 下限`);
      if (Number.isFinite(b.max)) {
        assert.equal(budgetBand(b.max - 0.01), b.key, `${b.key} 上限前一分`);
        assert.notEqual(budgetBand(b.max), b.key, `${b.key} 上限应归入下一档`);
      }
    }
  });
});

describe('基础计算', () => {
  test('round：消除二进制误差后四舍五入', () => {
    assert.equal(round(1.005, 2), 1.01);
    assert.equal(round(0.125), 0.13);
    assert.equal(round(1.234, 1), 1.2);
    assert.equal(round(2.5, 0), 3);
  });

  test('monthlyEquivalent = 实付 ÷ 周期月数；月数非法时抛错', () => {
    assert.equal(monthlyEquivalent(204, 12), 17);
    assert.equal(monthlyEquivalent(57, 3), 19);
    near(monthlyEquivalent(109, 12), 9.083333333333334);
    for (const bad of [0, -1, NaN]) assert.throws(() => monthlyEquivalent(100, bad), RangeError, `months=${bad}`);
  });

  test('costPerGB：总流量不大于 0 时返回 null', () => {
    assert.equal(costPerGB(20, 100), 0.2);
    assert.equal(costPerGB(130, 1000), 0.13);
    assert.equal(costPerGB(0, 100), 0);
    for (const bad of [0, -5, NaN]) assert.equal(costPerGB(20, bad), null, `totalGB=${bad}`);
  });

  test('effectiveCostPerGB：按实际用量计价，用量截取在 0 到总量之间', () => {
    assert.equal(effectiveCostPerGB(20, 100, 50), 0.4);
    assert.equal(effectiveCostPerGB(20, 100, 150), 0.2, '超过总量按总量计');
    assert.equal(effectiveCostPerGB(20, 100, 0), null);
    assert.equal(effectiveCostPerGB(20, 100, -5), null);
    assert.equal(effectiveCostPerGB(20, 0, 50), null);
  });

  test('wastedCost：未用完流量按名义单价折算的金额', () => {
    assert.equal(wastedCost(20, 100, 40), 12);
    assert.equal(wastedCost(204, 1200, 300), 153);
    assert.equal(wastedCost(20, 100, 100), 0);
    assert.equal(wastedCost(20, 100, 150), 0, '超额使用不产生负浪费');
    assert.equal(wastedCost(20, 100, -10), 20, '负用量按 0 计');
    assert.equal(wastedCost(20, 0, 10), 0);
  });

  test('applyDiscount：折后价保留两位小数；折扣率必须在 (0, 1]', () => {
    assert.equal(applyDiscount(25, 0.8), 20);
    assert.equal(applyDiscount(19.99, 0.7), 13.99);
    assert.equal(applyDiscount(199, 0.7), 139.3);
    assert.equal(applyDiscount(408, 0.7), 285.6);
    assert.equal(applyDiscount(1.005, 1), 1.01);
    assert.equal(applyDiscount(100, 1), 100);
    for (const bad of [0, -0.1, 1.2, NaN, 80]) assert.throws(() => applyDiscount(100, bad), RangeError, `rate=${bad}`);
  });

  test('savingVsMonthly：长周期相对连续月付的节省金额与比例', () => {
    assert.deepEqual(savingVsMonthly(20, 204, 12), { saved: 36, ratio: 0.15 });
    assert.deepEqual(savingVsMonthly(20, 57, 3), { saved: 3, ratio: 0.05 });
    assert.deepEqual(savingVsMonthly(0, 100, 12), { saved: -100, ratio: 0 });
    const worse = savingVsMonthly(10, 130, 12);
    assert.equal(worse.saved, -10);
    near(worse.ratio, -10 / 120);
  });

  test('breakEvenMonths：年付总价不高于同期月付累计所需的月数，超过 12 个月返回 null', () => {
    assert.equal(breakEvenMonths(20, 204), 11);
    assert.equal(breakEvenMonths(43, 408), 10);
    assert.equal(breakEvenMonths(20, 240), 12, '恰好 12 个月持平');
    assert.equal(breakEvenMonths(19.99, 59.97), 3, '浮点误差不应多算一个月');
    assert.equal(breakEvenMonths(20, 260), null, '年付比 12 个月月付还贵');
    assert.equal(breakEvenMonths(0, 100), null);
    assert.equal(breakEvenMonths(-5, 100), null);
  });
});

describe('planOffers', () => {
  test('六个周期的常规套餐：顺序、折合月费、总流量与每 GB 成本', () => {
    // 样例数值取自 2026-12-03 资料中的灵动云「拂风」；prices 故意打乱键顺序
    const plan = synth({ id: 'fx-1', name: '拂风', trafficGB: 100, prices: { triennial: 540, annual: 204, monthly: 20, biennial: 384, quarterly: 57, semiannual: 108 } });
    const offers = planOffers(plan);
    assert.deepEqual(offers.map((o) => o.cycle), CYCLES.map((c) => c.key), '报价按 CYCLES 顺序输出');
    assert.deepEqual(offers.map((o) => o.offerId), CYCLES.map((c) => `fx-1-${c.key}`));
    assert.deepEqual(offers.map((o) => o.cycleLabel), CYCLES.map((c) => c.label));
    assert.deepEqual(offers.map((o) => o.months), [1, 3, 6, 12, 24, 36]);
    assert.deepEqual(offers.map((o) => o.price), [20, 57, 108, 204, 384, 540]);
    assert.deepEqual(offers.map((o) => o.perMonth), [20, 19, 18, 17, 16, 15]);
    assert.deepEqual(offers.map((o) => o.monthlyGB), [100, 100, 100, 100, 100, 100]);
    assert.deepEqual(offers.map((o) => o.totalGB), [100, 300, 600, 1200, 2400, 3600]);
    [0.2, 0.19, 0.18, 0.17, 0.16, 0.15].forEach((v, i) => near(offers[i].perGB, v, 1e-12));
    for (const o of offers) {
      assert.equal(o.planId, 'fx-1');
      assert.equal(o.brandId, 'fx');
      assert.equal(o.planName, '拂风');
      assert.equal(o.type, 'cycle');
      assert.equal(o.note, null);
    }
  });

  test('年付小包：只有年付一条报价，折合月费按 12 个月计', () => {
    const [o, ...rest] = planOffers(synth({ id: 'fx-2', type: 'annual-small', name: '年付轻量版', trafficGB: 70, prices: { annual: 109 }, note: '每 30 天刷新' }));
    assert.equal(rest.length, 0);
    assert.equal(o.cycle, 'annual');
    assert.equal(o.months, 12);
    assert.equal(o.price, 109);
    near(o.perMonth, 109 / 12);
    assert.equal(o.totalGB, 840);
    near(o.perGB, 109 / 840);
    assert.equal(o.note, '每 30 天刷新');
    assert.equal(budgetBand(o.perMonth), 'under-10', '折合月费低于 10 元，但需要一次付清年费');
  });

  test('不限时流量包：一条“一次性”报价，不换算月费', () => {
    const offers = planOffers(synth({ id: 'fx-3', type: 'non-expiring', name: '悠云·长享包', trafficGB: 160, trafficPeriod: 'once', oneTimePrice: 199 }));
    assert.equal(offers.length, 1);
    const [o] = offers;
    assert.equal(o.offerId, 'fx-3-once');
    assert.equal(o.cycle, 'once');
    assert.equal(o.cycleLabel, '一次性');
    assert.equal(o.months, null);
    assert.equal(o.price, 199);
    assert.equal(o.perMonth, null, '一次性流量包不得强行换算月费');
    assert.equal(o.monthlyGB, null);
    assert.equal(o.totalGB, 160);
    near(o.perGB, 199 / 160);
  });

  test('不限时流量包忽略周期价格；缺一次性价格时不产生报价', () => {
    assert.equal(planOffers(synth({ type: 'non-expiring', trafficPeriod: 'once', oneTimePrice: 100, prices: { monthly: 10 } })).length, 1);
    assert.deepEqual(planOffers(synth({ type: 'non-expiring', trafficPeriod: 'once', oneTimePrice: null })), []);
  });

  test('一次性流量 + 一次性价格的非不限时套餐也按一次性处理', () => {
    const offers = planOffers(synth({ type: 'cycle', trafficPeriod: 'once', oneTimePrice: 50, prices: { monthly: 10 } }));
    assert.deepEqual(offers.map((o) => o.cycle), ['once']);
    assert.equal(offers[0].perMonth, null);
  });

  test('TB 级套餐与无流量额度的定制套餐', () => {
    const [tb] = planOffers(synth({ trafficGB: 1000, prices: { monthly: 130 } }));
    near(tb.perGB, 0.13, 1e-12);
    assert.equal(fmtGB(tb.totalGB), '1 TB');
    // 资料只写“¥999/月，细节以客服报价为准”的定制套餐：有月付报价，但不计算每 GB 成本
    const [custom] = planOffers(synth({ type: 'dedicated', trafficGB: null, trafficPeriod: 'once', prices: { monthly: 999 } }));
    assert.equal(custom.cycle, 'monthly');
    assert.equal(custom.perMonth, 999);
    assert.equal(custom.monthlyGB, null);
    assert.equal(custom.totalGB, null);
    assert.equal(custom.perGB, null);
  });

  test('没有任何价格的周期套餐不产生报价', () => {
    assert.deepEqual(planOffers(synth({ prices: {} })), []);
  });

  test('真实资料不变量：每个套餐都能完整展开，数值自洽', () => {
    const ids = new Set();
    for (const p of PLANS) {
      for (const k of Object.keys(p.prices)) assert.ok(CYCLE_MONTHS[k], `${p.id} 含未知周期键「${k}」，planOffers 会静默丢弃该价格`);
      const offers = planOffers(p);
      const once = p.type === 'non-expiring' || (p.oneTimePrice != null && p.trafficPeriod === 'once');
      assert.equal(offers.length, once ? (p.oneTimePrice != null ? 1 : 0) : Object.keys(p.prices).length, `${p.id} 报价条数`);
      for (const o of offers) {
        assert.ok(!ids.has(o.offerId), `重复的 offerId ${o.offerId}`);
        ids.add(o.offerId);
        assert.ok(Number.isFinite(o.price) && o.price > 0, `${o.offerId} 价格`);
        if (o.cycle === 'once') {
          assert.equal(o.months, null);
          assert.equal(o.perMonth, null, `${o.offerId} 一次性报价不得有折合月费`);
          assert.equal(o.monthlyGB, null);
        } else {
          assert.equal(o.months, CYCLE_MONTHS[o.cycle]);
          near(o.perMonth * o.months, o.price);
          if (o.monthlyGB != null) assert.equal(o.totalGB, o.monthlyGB * o.months);
          if (o.totalGB) near(o.perGB, o.price / o.totalGB);
        }
        if (o.perGB != null) assert.ok(o.perGB > 0, `${o.offerId} 每 GB 成本`);
      }
    }
    assert.ok(ids.size > 0);
  });
});

describe('discountApplies', () => {
  const rule = (over) => ({ code: 'TEST', rate: 0.8, applies: null, excludes: null, limits: null, ...over });
  const offer = (planName, type = 'cycle', cycle = 'monthly') => ({ planName, type, cycle });

  test('没有优惠码或未注明折扣幅度：一律 unknown，不计算折后价', () => {
    assert.equal(discountApplies(null, offer('A')), 'unknown');
    assert.equal(discountApplies(undefined, offer('A')), 'unknown');
    assert.equal(discountApplies(rule({ rate: null, applies: '所有套餐' }), offer('A')), 'unknown');
    assert.equal(discountApplies(rule({ rate: 0, applies: '所有套餐' }), offer('A')), 'unknown');
  });

  test('适用范围写“所有套餐 / 全部套餐”：包括不限时流量包', () => {
    assert.equal(discountApplies(rule({ applies: '所有套餐' }), offer('闲云·随心包', 'non-expiring', 'once')), 'yes');
    assert.equal(discountApplies(rule({ applies: '全部套餐' }), offer('年付活动包', 'annual-small', 'annual')), 'yes');
  });

  test('排除条款优先于适用条款', () => {
    assert.equal(discountApplies(rule({ applies: '所有套餐', excludes: '年付版' }), offer('年付版', 'annual-small', 'annual')), 'no');
  });

  test('排除条款按全名、去括号名、短名（≥2 字）或类型词匹配', () => {
    assert.equal(discountApplies(rule({ excludes: '乘风' }), offer('乘风（Riding）')), 'no', '去掉括号说明后匹配');
    assert.equal(discountApplies(rule({ applies: '所有套餐', excludes: '闪动' }), offer('闪动 Flicker')), 'no', '短名匹配');
    assert.equal(discountApplies(rule({ applies: '所有套餐', excludes: '不限时流量包' }), offer('小流量包 · A', 'non-expiring', 'once')), 'no', '不限时类型词');
    assert.equal(discountApplies(rule({ applies: '所有套餐', excludes: '独享专线' }), offer('原生 IP', 'dedicated')), 'no', '独享类型词');
    assert.equal(discountApplies(rule({ applies: '所有套餐', excludes: '年付小包' }), offer('MINI 链接', 'annual-small', 'annual')), 'no', '年付小包类型词');
  });

  test('排除“月付”只排除月付报价；“季付及以上”只适用常规周期的非月付报价', () => {
    const d = rule({ applies: '季付及以上周期套餐', excludes: '月付' });
    assert.equal(discountApplies(d, offer('星耀版', 'cycle', 'monthly')), 'no');
    assert.equal(discountApplies(d, offer('星耀版', 'cycle', 'quarterly')), 'yes');
    assert.equal(discountApplies(d, offer('星耀版', 'cycle', 'annual')), 'yes');
    assert.equal(discountApplies(d, offer('学生版', 'annual-small', 'annual')), 'no');
    assert.equal(discountApplies(d, offer('不限时套餐', 'non-expiring', 'once')), 'no');
    assert.equal(discountApplies(rule({ applies: '季付及以上' }), offer('星耀版', 'cycle', 'monthly')), 'no');
  });

  test('适用条款点名套餐：点到的 yes，没点到的 no', () => {
    const d = rule({ applies: 'Lite、Plus、Blaze、Nova', excludes: '年付版' });
    assert.equal(discountApplies(d, offer('Plus', 'cycle', 'annual')), 'yes');
    assert.equal(discountApplies(d, offer('不限时套餐', 'non-expiring', 'once')), 'no');
    assert.equal(discountApplies(rule({ applies: 'A 计划' }), offer('A 套餐')), 'no', '一个字的短名不参与匹配');
  });

  test('适用条款写“周期套餐”：只适用常规周期套餐', () => {
    const d = rule({ applies: '周期套餐' });
    assert.equal(discountApplies(d, offer('基础版', 'cycle', 'monthly')), 'yes');
    assert.equal(discountApplies(d, offer('年付轻量版', 'annual-small', 'annual')), 'no');
    assert.equal(discountApplies(d, offer('轻量包', 'non-expiring', 'once')), 'no');
    assert.equal(discountApplies(d, offer('独享私人定制节点', 'dedicated', 'monthly')), 'no');
  });

  test('只写了排除条款、没写适用范围：未被排除的报价仍为 unknown（不擅自套用折扣）', () => {
    const d = rule({ excludes: 'MINI 链接' });
    assert.equal(discountApplies(d, offer('舒心链接', 'cycle', 'monthly')), 'unknown');
    assert.equal(discountApplies(d, offer('MINI 链接', 'annual-small', 'annual')), 'no');
    assert.equal(discountApplies(rule({}), offer('入门', 'cycle', 'monthly')), 'unknown');
  });

  // 人工核对表（依据 2026-12-03 的 data/discounts.json 原文逐条判断）。
  // 资料文字变化导致本测试失败时：先人工复核优惠码适用范围，再更新此表；不要为了通过测试修改判定逻辑。
  const EXPECTED = {
    lingdongyun: { cycle: 'yes', 'annual-small': 'no', 'non-expiring': 'no', dedicated: 'no' }, // 适用四档周期；排除穿云、不限时流量包、至尊私人定制
    muguang: { cycle: 'yes', 'annual-small': 'no', 'non-expiring': 'no', dedicated: 'no' }, // 适用“周期套餐”；排除年付轻量版
    weifeng: { cycle: 'yes', 'annual-small': 'no', 'non-expiring': 'no' }, // 适用乘风、破风、御风
    flycat: { cycle: (o) => (o.cycle === 'monthly' ? 'no' : 'yes'), 'annual-small': 'no', 'non-expiring': 'no', dedicated: 'no' }, // 季付及以上；排除月付
    dalaoyun: { '*': 'yes' }, // 所有套餐
    flyv: { cycle: 'yes', 'annual-small': 'no', 'non-expiring': 'no', dedicated: 'no' },
    wavenet: { '*': 'unknown' }, // 未写适用范围
    yinxingren: { '*': 'unknown' }, // 未注明折扣幅度
    laddercloud: { '*': 'unknown' }, // 未注明折扣幅度
    wuyou: { 'annual-small': 'no', '*': 'unknown' }, // 只写了排除 MINI 链接
    firefly: { cycle: 'yes', 'annual-small': 'no', 'non-expiring': 'no' },
    globalcloud: { dedicated: 'no', '*': 'unknown' }, // 只写了排除独享私人专线节点
    lingmao: { cycle: 'yes', 'annual-small': 'no', dedicated: 'no' },
    flashleap: { cycle: 'yes', 'annual-small': 'no' },
    kuajie: { '*': 'unknown' },
    sogo: { '*': 'unknown' },
    rabbit: { cycle: (o) => (o.planId === 'rabbit-5' ? 'no' : 'yes'), 'annual-small': 'no', 'non-expiring': 'no' }, // 节假日限时档不在点名之列
    u1s1: { 'annual-small': 'no', '*': 'unknown' },
    lightspeed: { '*': 'unknown' }, // 未注明折扣幅度
    stardream: { 'annual-small': 'no', '*': 'unknown' },
  };

  test('真实资料：每条报价的判定与人工核对表一致', () => {
    const brandIds = [...new Set(PLANS.map((p) => p.brandId))].sort();
    assert.deepEqual(Object.keys(EXPECTED).sort(), brandIds, '核对表与资料中的品牌不一致，请补充或删除对应条目');
    const problems = [];
    for (const p of PLANS) {
      const d = DISCOUNTS.find((x) => x.brandId === p.brandId) ?? null;
      const table = EXPECTED[p.brandId];
      for (const o of planOffers(p)) {
        const e = table[p.type] ?? table['*'];
        const expected = typeof e === 'function' ? e(o) : e;
        const got = discountApplies(d, o);
        if (got !== expected) problems.push(`${o.offerId}「${o.planName}」预期 ${expected}，实际 ${got}（适用：${d?.applies ?? '无'}；排除：${d?.excludes ?? '无'}）`);
        if (got === 'yes') assert.ok(d?.rate > 0 && d.rate < 1, `${o.offerId} 判定适用但折扣率无效`);
      }
    }
    assert.deepEqual(problems, []);
  });
});

describe('格式化', () => {
  test('fmtCNY：整数不带小数，否则两位小数；空值显示破折号', () => {
    assert.equal(fmtCNY(20), '¥20');
    assert.equal(fmtCNY(1249), '¥1249');
    assert.equal(fmtCNY(19.9), '¥19.90');
    assert.equal(fmtCNY(13.993), '¥13.99');
    assert.equal(fmtCNY(19.999), '¥20', '四舍五入后为整数时不带小数');
    assert.equal(fmtCNY(1.005), '¥1.01');
    assert.equal(fmtCNY(0), '¥0');
    assert.equal(fmtCNY(20, 2), '¥20.00');
    assert.equal(fmtCNY(109 / 12, 1), '¥9.1');
    for (const v of [null, undefined, NaN]) assert.equal(fmtCNY(v), '—');
  });

  test('fmtPerGB：低于 ¥0.1 保留三位小数', () => {
    assert.equal(fmtPerGB(0.2), '¥0.20/GB');
    assert.equal(fmtPerGB(0.15), '¥0.15/GB');
    assert.equal(fmtPerGB(0.1), '¥0.10/GB');
    assert.equal(fmtPerGB(0.09), '¥0.090/GB');
    assert.equal(fmtPerGB(0.058), '¥0.058/GB');
    assert.equal(fmtPerGB(0.175), '¥0.18/GB', '与 fmtCNY 一样四舍五入：0.175 的二进制值略小于 0.175，直接 toFixed(2) 会得到 ¥0.17');
    for (const v of [null, undefined, NaN]) assert.equal(fmtPerGB(v), '—');
  });

  test('fmtGB：1000 GB 及以上一律显示为 TB（1 TB = 1000 GB），同一栏不再 GB、TB 混排', () => {
    assert.equal(fmtGB(100), '100 GB');
    assert.equal(fmtGB(999), '999 GB');
    assert.equal(fmtGB(1000), '1 TB');
    assert.equal(fmtGB(1500), '1.5 TB');
    assert.equal(fmtGB(3600), '3.6 TB');
    // 不是整百的周期总流量也换成 TB，并保留到 GB 位（例：120 GB × 12 个月 = 1440 GB）
    assert.equal(fmtGB(1050), '1.05 TB');
    assert.equal(fmtGB(1440), '1.44 TB');
    assert.equal(fmtGB(9960), '9.96 TB');
    assert.equal(fmtGB(21600), '21.6 TB');
    assert.equal(fmtGB(0), '0 GB');
    assert.equal(fmtGB(null), '—');
  });

  test('fmtPct：保留一位小数', () => {
    assert.equal(fmtPct(0.15), '15%');
    assert.equal(fmtPct(0.1234), '12.3%');
    assert.equal(fmtPct(1 / 3), '33.3%');
    assert.equal(fmtPct(0), '0%');
    assert.equal(fmtPct(1), '100%');
  });
});

describe('流量估算', () => {
  const rate = (key) => {
    const r = USAGE_RATES.find((x) => x.key === key);
    assert.ok(r, `USAGE_RATES 缺少 ${key}`);
    return r.gbPerHour;
  };

  test('USAGE_RATES：key 唯一、数值为正，说明文字与数值一致', () => {
    assert.equal(new Set(USAGE_RATES.map((r) => r.key)).size, USAGE_RATES.length);
    for (const r of USAGE_RATES) {
      assert.ok(r.gbPerHour > 0, r.key);
      assert.ok(r.hint.includes(`${r.gbPerHour} GB/小时`), `${r.key} 的说明「${r.hint}」与数值 ${r.gbPerHour} 不一致`);
    }
  });

  test('estimateMonthlyGB：各用途 每天小时数 × 每小时流量 × 天数 之和，加每月下载量', () => {
    assert.equal(estimateMonthlyGB({}), 0);
    for (const r of USAGE_RATES) assert.equal(estimateMonthlyGB({ [r.key]: 1 }), round(r.gbPerHour * 30, 1), r.key);
    assert.equal(estimateMonthlyGB({ web: 2, v1080: 1 }, 20), round(2 * rate('web') * 30 + rate('v1080') * 30 + 20, 1));
    assert.equal(estimateMonthlyGB({ v4k: 1 }, 0, 31), round(rate('v4k') * 31, 1));
    assert.equal(estimateMonthlyGB({ web: 2 }, 0, 30) * 2, estimateMonthlyGB({ web: 4 }, 0, 30));
  });

  test('estimateMonthlyGB：负数与未知用途按 0 计，结果保留一位小数', () => {
    assert.equal(estimateMonthlyGB({ web: -3 }), 0);
    assert.equal(estimateMonthlyGB({}, -50), 0);
    assert.equal(estimateMonthlyGB({ unknown: 5 }), 0);
    const v = estimateMonthlyGB({ music: 1, web: 1.5 });
    assert.equal(v, round(v, 1));
  });
});
