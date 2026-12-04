// src/lib/score.ts 单元测试：固定锚点、缺项不出总分、确定性；以及真实数据上的评分不变量。
// 运行：npm run test:calc（= node --test tests/unit/）
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { scoreBrand, WEIGHTS, ANCHORS } from '../../src/lib/score.ts';

// data.ts 按 Vite 习惯直接 import JSON（不带 import attributes）。在 Node 里把这类 JSON 当作
// `export default <json>` 的模块加载，只影响本测试进程。
registerHooks({
  load(url, context, nextLoad) {
    if (url.startsWith('file:') && url.endsWith('.json') && !context.importAttributes?.type) {
      return { format: 'module', source: `export default ${fs.readFileSync(fileURLToPath(url), 'utf8')};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
const data = await import('../../src/lib/data.ts');

const FACTS_MIN = { cycleKinds: 0, tiers: 0, hasAnnualSmall: false, hasNonExpiring: false, thirdParty: 'unknown', refund: 'unknown', supportChannels: 0, support247: false, payMethods: 0, unlimitedDevices: false };
const FACTS_MAX = { cycleKinds: 6, tiers: 4, hasAnnualSmall: true, hasNonExpiring: true, thirdParty: 'yes', refund: 'supported', supportChannels: 2, support247: true, payMethods: 3, unlimitedDevices: true };
const plan = (over) => ({ id: 'sc-1', brandId: 'sc', name: '测试档', group: '周期套餐', type: 'cycle', trafficGB: 300, trafficPeriod: 'month', prices: {}, oneTimePrice: null, note: null, raw: '', ...over });
const NETWORK_LABELS = ['网络稳定性', '实际测速表现'];
const oneDecimal = (v) => v == null || Math.round(v * 10) / 10 === v;
const quarterStep = (v) => v == null || Number.isInteger(v * 4);
const deepFreeze = (o) => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
};

describe('权重与锚点', () => {
  test('六项权重合计 100，价格与单位流量两项由各自锚点满分构成', () => {
    assert.deepEqual(WEIGHTS.map((w) => w.key), ['price', 'unit', 'stability', 'speed', 'flex', 'service']);
    assert.equal(WEIGHTS.reduce((s, w) => s + w.max, 0), 100);
    const max = Object.fromEntries(WEIGHTS.map((w) => [w.key, w.max]));
    assert.equal(ANCHORS.entryMonthly.max + ANCHORS.minYearly.max, max.price);
    assert.equal(ANCHORS.mainstreamPerGB.max + ANCHORS.bestPerGB.max, max.unit);
    for (const [k, a] of Object.entries(ANCHORS)) assert.ok(a.best < a.worst, `${k}：best 应小于 worst（越便宜越高分）`);
  });
});

describe('套餐价格维度（满分 25）', () => {
  const price = (plans) => scoreBrand(plans, FACTS_MIN).dims.price;

  test('两个锚点都在最优端：满分', () => {
    const r = scoreBrand([plan({ prices: { monthly: ANCHORS.entryMonthly.best, annual: ANCHORS.minYearly.best } })], FACTS_MIN);
    assert.equal(r.dims.price, 25);
    assert.equal(r.inputs.entryMonthly, 15);
    assert.equal(r.inputs.minYearly, 80);
    assert.equal(r.inputs.minYearlyPlan, '测试档（年付）');
  });

  test('两个锚点都在最差端：0 分；没有年付时按 12 个月月付计算一年', () => {
    const r = scoreBrand([plan({ prices: { monthly: ANCHORS.entryMonthly.worst } })], FACTS_MIN);
    assert.equal(r.dims.price, 0);
    assert.equal(r.inputs.minYearly, 35 * 12);
    assert.equal(r.inputs.minYearlyPlan, '测试档（月付×12）');
  });

  test('锚点之间线性插值', () => {
    // 月付 ¥25：(35-25)/(35-15)=0.5 → 7.5；一年 ¥190：(300-190)/(300-80)=0.5 → 5
    assert.equal(price([plan({ prices: { monthly: 25, annual: 190 } })]), 12.5);
  });

  test('超出锚点范围时截取在 0 与满分之间', () => {
    assert.equal(price([plan({ prices: { monthly: 5, annual: 50 } })]), 25);
    assert.equal(price([plan({ prices: { monthly: 100, annual: 1000 } })]), 0);
  });

  test('年付小包参与“维持一年最低实付”', () => {
    const r = scoreBrand([plan({ prices: { monthly: 35 } }), plan({ id: 'sc-2', type: 'annual-small', name: '小包', trafficGB: 60, prices: { annual: 80 } })], FACTS_MIN);
    assert.equal(r.inputs.minYearly, 80);
    assert.equal(r.inputs.minYearlyPlan, '小包（年付）');
    assert.equal(r.dims.price, 10);
  });

  test('限时档不参与入门价与年度成本', () => {
    const r = scoreBrand([plan({ prices: { monthly: 20 } }), plan({ id: 'sc-2', name: '节假日限时', note: '限时开放', prices: { monthly: 5, annual: 30 } })], FACTS_MIN);
    assert.equal(r.inputs.entryMonthly, 20);
    assert.equal(r.inputs.minYearly, 240);
    near(r.inputs.bestPerGB, 20 / 300);
  });

  // score.ts、data.ts 与 scripts/snapshot-prices.mjs 统一用 /(?<!不)限时/ 判定限时档。
  test('名称或备注含“不限时”的常规周期套餐不应被当作限时档', () => {
    const r = scoreBrand([plan({ name: '不限时尊享版', prices: { monthly: 20 } })], FACTS_MIN);
    assert.equal(r.inputs.entryMonthly, 20);
  });
});

describe('单位流量成本维度（满分 20）', () => {
  test('主流档与最低每 GB 成本都在最优锚点：满分', () => {
    // 月付 ¥24 / 300 GB = ¥0.08/GB（主流档锚点最优端）；季付 ¥45 / 900 GB = ¥0.05/GB（最低每 GB 锚点最优端）
    const r = scoreBrand([plan({ prices: { monthly: 24, quarterly: 45 } })], FACTS_MIN);
    assert.equal(r.dims.unit, 20);
    near(r.inputs.mainstreamPerGB, 0.08);
    near(r.inputs.bestPerGB, 0.05);
    assert.equal(r.inputs.bestPerGBPlan, '测试档（季付）');
  });

  test('都在最差端：0 分', () => {
    assert.equal(scoreBrand([plan({ prices: { monthly: 75 } })], FACTS_MIN).dims.unit, 0);
  });

  test('主流档取月流量最接近 300 GB 的月付档', () => {
    const plans = [
      plan({ id: 'sc-1', name: '小', trafficGB: 100, prices: { monthly: 10 } }),
      plan({ id: 'sc-2', name: '中', trafficGB: 280, prices: { monthly: 30 } }),
      plan({ id: 'sc-3', name: '大', trafficGB: 500, prices: { monthly: 40 } }),
    ];
    const r = scoreBrand(plans, FACTS_MIN);
    assert.equal(r.inputs.mainstreamPlan, '中');
    near(r.inputs.mainstreamPerGB, 30 / 280);
  });

  test('结果与套餐输入顺序无关（距离相同时取价格较低的一档）', () => {
    const a = plan({ id: 'sc-1', name: 'A', trafficGB: 200, prices: { monthly: 20 } });
    const b = plan({ id: 'sc-2', name: 'B', trafficGB: 400, prices: { monthly: 30 } });
    const r1 = scoreBrand([a, b], FACTS_MAX);
    const r2 = scoreBrand([b, a], FACTS_MAX);
    assert.deepEqual(r1, r2);
    assert.equal(r1.inputs.mainstreamPlan, 'A');
  });
});

describe('缺项处理：数据不足的维度不出分、不生成总分', () => {
  const plans = [plan({ prices: { monthly: 20, annual: 200 } })];

  test('网络两项缺失：只计 65 分维度，total 为 null', () => {
    const r = scoreBrand(plans, FACTS_MAX);
    assert.equal(r.dims.stability, null);
    assert.equal(r.dims.speed, null);
    assert.equal(r.ratedMax, 65);
    assert.equal(r.total, null);
    assert.deepEqual(r.missing, NETWORK_LABELS);
    assert.equal(r.ratedTotal, Math.round((r.dims.price + r.dims.unit + r.dims.flex + r.dims.service) * 10) / 10);
  });

  test('网络两项齐全：满分 100，total 等于各项之和', () => {
    const r = scoreBrand(plans, FACTS_MAX, { stability: 12, speed: 9 });
    assert.equal(r.ratedMax, 100);
    assert.deepEqual(r.missing, []);
    assert.equal(r.total, r.ratedTotal);
    assert.equal(r.total, Math.round((r.dims.price + r.dims.unit + 12 + 9 + r.dims.flex + r.dims.service) * 10) / 10);
  });

  test('只缺一项也不生成总分', () => {
    const r = scoreBrand(plans, FACTS_MAX, { stability: 12, speed: null });
    assert.equal(r.ratedMax, 85);
    assert.equal(r.total, null);
    assert.deepEqual(r.missing, ['实际测速表现']);
  });

  test('没有常规周期套餐：价格与单位流量两项为 null', () => {
    for (const ps of [[plan({ type: 'annual-small', trafficGB: 60, prices: { annual: 99 } })], []]) {
      const r = scoreBrand(ps, FACTS_MAX);
      assert.equal(r.dims.price, null);
      assert.equal(r.dims.unit, null);
      assert.equal(r.inputs.entryMonthly, null);
      assert.equal(r.ratedMax, 20);
      assert.deepEqual(r.missing, ['套餐价格', '单位流量成本', ...NETWORK_LABELS]);
      assert.equal(r.total, null);
    }
  });
});

describe('套餐灵活性与售后两项（各满分 10）', () => {
  test('全部条件满足时恰好 10 分，下限不低于 0', () => {
    const max = scoreBrand([], FACTS_MAX).dims;
    assert.equal(max.flex, 10);
    assert.equal(max.service, 10);
    const min = scoreBrand([], FACTS_MIN).dims;
    assert.equal(min.service, 0);
    assert.ok(min.flex >= 0 && min.flex <= 1, `最少条件下灵活性为 ${min.flex}`);
  });

  test('客服渠道数量超过 2 个不再加分', () => {
    assert.equal(scoreBrand([], { ...FACTS_MAX, supportChannels: 9 }).dims.service, 10);
    assert.equal(scoreBrand([], { ...FACTS_MIN, supportChannels: 9 }).dims.service, scoreBrand([], { ...FACTS_MIN, supportChannels: 2 }).dims.service);
  });

  test('任意条件组合都落在 [0, 10]，且条件变好不会降分', () => {
    for (const cycleKinds of [0, 1, 2, 3, 4, 6]) for (const tiers of [0, 1, 2, 3, 4, 7]) for (const hasAnnualSmall of [false, true]) for (const hasNonExpiring of [false, true]) for (const thirdParty of ['no', 'unknown', 'yes']) {
      const f = { ...FACTS_MIN, cycleKinds, tiers, hasAnnualSmall, hasNonExpiring, thirdParty };
      const flex = scoreBrand([], f).dims.flex;
      assert.ok(flex >= 0 && flex <= 10, JSON.stringify(f));
      assert.ok(scoreBrand([], { ...f, hasAnnualSmall: true }).dims.flex >= flex);
      assert.ok(scoreBrand([], { ...f, hasNonExpiring: true }).dims.flex >= flex);
      assert.ok(scoreBrand([], { ...f, thirdParty: 'yes' }).dims.flex >= flex);
      assert.ok(scoreBrand([], { ...f, cycleKinds: cycleKinds + 1 }).dims.flex >= flex);
      assert.ok(scoreBrand([], { ...f, tiers: tiers + 1 }).dims.flex >= flex);
    }
    for (const refund of ['none', 'unknown', 'ask', 'supported']) for (const support247 of [false, true]) for (const supportChannels of [0, 1, 2, 5]) for (const payMethods of [0, 1, 2, 3, 6]) for (const unlimitedDevices of [false, true]) {
      const f = { ...FACTS_MIN, refund, support247, supportChannels, payMethods, unlimitedDevices };
      const service = scoreBrand([], f).dims.service;
      assert.ok(service >= 0 && service <= 10, JSON.stringify(f));
      assert.ok(scoreBrand([], { ...f, support247: true }).dims.service >= service);
      assert.ok(scoreBrand([], { ...f, unlimitedDevices: true }).dims.service >= service);
      assert.ok(scoreBrand([], { ...f, supportChannels: supportChannels + 1 }).dims.service >= service);
      assert.ok(scoreBrand([], { ...f, payMethods: payMethods + 1 }).dims.service >= service);
    }
  });
});

describe('确定性', () => {
  test('同样输入得到同样结果，且不修改输入对象', () => {
    const plans = deepFreeze([plan({ prices: { monthly: 20, quarterly: 57, annual: 204 } }), plan({ id: 'sc-2', type: 'annual-small', trafficGB: 70, prices: { annual: 99 } })]);
    const facts = deepFreeze({ ...FACTS_MAX, tiers: 2 });
    const before = JSON.stringify([plans, facts]);
    const a = scoreBrand(plans, facts);
    const b = scoreBrand(plans, facts);
    assert.deepEqual(a, b);
    assert.equal(JSON.stringify([plans, facts]), before);
  });

  test('价格、单位流量与合计保留一位小数；灵活性与售后按 0.25 分的规则步长计分', () => {
    const r = scoreBrand([plan({ prices: { monthly: 23.3, quarterly: 66.6, annual: 251.1 } })], { ...FACTS_MAX, tiers: 3, payMethods: 2, refund: 'ask', supportChannels: 1 });
    assert.ok(oneDecimal(r.dims.price), `price=${r.dims.price}`);
    assert.ok(oneDecimal(r.dims.unit), `unit=${r.dims.unit}`);
    assert.ok(oneDecimal(r.ratedTotal), `ratedTotal=${r.ratedTotal}`);
    assert.ok(quarterStep(r.dims.flex), `flex=${r.dims.flex}`);
    assert.ok(quarterStep(r.dims.service), `service=${r.dims.service}`);
  });
});

describe('真实数据（src/lib/data.ts）', () => {
  const max = Object.fromEntries(WEIGHTS.map((w) => [w.key, w.max]));

  test('每个品牌都只评已具备数据的 65 分维度，不生成 100 分制总分', () => {
    assert.ok(data.brands.length > 0);
    for (const b of data.brands) {
      const s = data.scoreOf(b.id);
      assert.equal(s.total, null, `${b.id} 不应有总分`);
      assert.equal(s.ratedMax, 65, b.id);
      assert.deepEqual(s.missing, NETWORK_LABELS, b.id);
      assert.notEqual(s.dims.price, null, `${b.id} 缺少价格得分`);
      assert.notEqual(s.dims.unit, null, `${b.id} 缺少单位流量成本得分`);
    }
  });

  test('各项得分在 [0, 满分] 内，合计与已评满分一致', () => {
    for (const b of data.brands) {
      const s = data.scoreOf(b.id);
      let sum = 0;
      for (const [k, v] of Object.entries(s.dims)) {
        if (v == null) continue;
        assert.ok(v >= 0 && v <= max[k], `${b.id}.${k}=${v}`);
        // 价格与单位流量两项经锚点公式四舍五入到 0.1 分；灵活性与售后两项由 0.5 / 0.75 分的规则累加，步长 0.25
        assert.ok(k === 'flex' || k === 'service' ? quarterStep(v) : oneDecimal(v), `${b.id}.${k}=${v}`);
        sum += v;
      }
      assert.equal(s.ratedTotal, Math.round(sum * 10) / 10, b.id);
      assert.ok(s.ratedTotal <= s.ratedMax, b.id);
    }
  });

  test('评分输入与品牌摘要一致，得分不依赖其他品牌', () => {
    for (const b of data.brands) {
      const s = data.scoreOf(b.id);
      const sum = data.summaryOf(b.id);
      assert.equal(s.inputs.entryMonthly, sum.entry?.price ?? null, `${b.id} 入门月付：评分与摘要不一致`);
      assert.equal(s.inputs.minYearly, sum.cheapestYear?.cost ?? null, b.id);
      if (s.inputs.entryMonthly != null) assert.ok(s.inputs.minYearly <= s.inputs.entryMonthly * 12, b.id);
      assert.deepEqual(scoreBrand(data.plansOf(b.id), data.brandFacts(b)), s, `${b.id} 单独计算的得分与 scoreOf 不同`);
    }
  });
});

function near(actual, expected, eps = 1e-9) {
  assert.ok(actual != null && Math.abs(actual - expected) <= eps, `${actual} 与预期 ${expected} 相差超过 ${eps}`);
}
