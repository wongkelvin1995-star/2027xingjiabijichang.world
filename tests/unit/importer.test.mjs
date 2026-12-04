// 资料导入（scripts/import-brands.mjs → data/*.json）与数据入口（src/lib/data.ts）的一致性测试。
// 只读取 source-data/ 与 data/，不运行导入脚本，不写任何文件。
// 运行：npm run test:calc（= node --test tests/unit/）
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const abs = (rel) => path.join(ROOT, ...rel.split('/'));
const readJSON = (rel) => JSON.parse(fs.readFileSync(abs(rel), 'utf8'));
const readText = (rel) => fs.readFileSync(abs(rel), 'utf8').replace(/\r\n/g, '\n').replace(/^﻿/, '');

// 导入脚本只应在被直接运行时执行导入：先记下生成物的修改时间，再导入模块取 BRAND_REGISTRY。
const GENERATED = ['data/brands.json', 'data/plans.json', 'data/discounts.json', 'data/benchmarks.json', 'data/data-sources.json', 'reports/DATA-IMPORT-REVIEW.md'];
const mtimes = () => Object.fromEntries(GENERATED.map((f) => [f, fs.statSync(abs(f)).mtimeMs]));
const mtimesBefore = mtimes();
const { BRAND_REGISTRY } = await import('../../scripts/import-brands.mjs');
const mtimesAfter = mtimes();

// data.ts 按 Vite 习惯直接 import JSON（不带 import attributes），这里在本测试进程内把 JSON 当作 ES 模块加载。
registerHooks({
  load(url, context, nextLoad) {
    if (url.startsWith('file:') && url.endsWith('.json') && !context.importAttributes?.type) {
      return { format: 'module', source: `export default ${fs.readFileSync(fileURLToPath(url), 'utf8')};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
const data = await import('../../src/lib/data.ts');
const { CYCLE_MONTHS, planOffers, discountApplies, applyDiscount, budgetBand } = await import('../../src/lib/pricing.ts');

const BRANDS = readJSON('data/brands.json');
const PLANS = readJSON('data/plans.json');
const DISCOUNTS = readJSON('data/discounts.json');
const BENCHMARKS = readJSON('data/benchmarks.json');
const SOURCES = readJSON('data/data-sources.json');
const IMAGES = readJSON('data/benchmark-images.json').images;
const HISTORY = readJSON('data/price-history.json');
const REVIEW = readText('reports/DATA-IMPORT-REVIEW.md');
const MD = Object.fromEntries(BRANDS.map((b) => [b.id, readText(b.sourceFile)]));
const brandIds = new Set(BRANDS.map((b) => b.id));
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** 取 MD 中某个“一、标题”区块（标题下一行是 ----- 分隔线）的正文行 */
function mdSection(text, name) {
  const lines = text.split('\n');
  const isHead = (i) => /^[一二三四五六七八九十]+、/.test(lines[i]) && /^-{5,}/.test(lines[i + 1] ?? '');
  const start = lines.findIndex((l, i) => isHead(i) && new RegExp(`^[一二三四五六七八九十]+、\\s*${name}`).test(l));
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 2; i < lines.length; i++) if (isHead(i)) { end = i; break; }
  return lines.slice(start + 2, end);
}

/** 独立于导入脚本的简易解析：从原始行读出各周期价格、一次性价格与流量额度，用来交叉核对 */
const PRICE_LABEL = { 月付: 'monthly', 季付: 'quarterly', 半年付: 'semiannual', 年付: 'annual', 两年付: 'biennial', 三年付: 'triennial' };
function parseRawLine(raw) {
  const body = raw.replace(/,/g, '').split(/[：:]/).slice(1).join('：');
  const prices = {};
  for (const m of body.matchAll(/(两年付|三年付|半年付|月付|季付|年付)\s*¥\s*(\d+(?:\.\d+)?)/g)) prices[PRICE_LABEL[m[1]]] = Number(m[2]);
  for (const m of body.matchAll(/¥\s*(\d+(?:\.\d+)?)\s*\/\s*(月|年)/g)) prices[m[2] === '月' ? 'monthly' : 'annual'] ??= Number(m[1]);
  const gb = body.match(/(\d+(?:\.\d+)?)\s*(GB|TB)(\s*\/\s*月)?/i);
  const firstYen = body.match(/¥\s*(\d+(?:\.\d+)?)/);
  return { prices, trafficGB: gb ? Number(gb[1]) * (/tb/i.test(gb[2]) ? 1000 : 1) : null, perMonth: Boolean(gb?.[3]), firstYen: firstYen ? Number(firstYen[1]) : null };
}

describe('scripts/import-brands.mjs', () => {
  test('作为模块导入时不执行导入，不改写 data/ 与核对报告', () => {
    assert.deepEqual(mtimesAfter, mtimesBefore);
  });

  test('BRAND_REGISTRY：id 唯一且为小写字母数字，名称与匹配词齐全', () => {
    assert.ok(BRAND_REGISTRY.length > 0);
    assert.equal(new Set(BRAND_REGISTRY.map((r) => r.id)).size, BRAND_REGISTRY.length);
    for (const r of BRAND_REGISTRY) {
      assert.match(r.id, /^[a-z0-9]+$/);
      assert.ok(r.name && r.display, r.id);
      assert.ok(Array.isArray(r.match) && r.match.length && r.match.every((k) => typeof k === 'string' && k), r.id);
    }
  });
});

describe('data/brands.json', () => {
  test('品牌按注册表的编辑推荐顺序排列，order 与注册表位置一致', () => {
    const imported = BRAND_REGISTRY.filter((r) => brandIds.has(r.id));
    assert.deepEqual(BRANDS.map((b) => b.id), imported.map((r) => r.id), 'brands.json 含注册表以外的品牌或顺序不同');
    for (const b of BRANDS) {
      const i = BRAND_REGISTRY.findIndex((r) => r.id === b.id);
      assert.equal(b.order, i + 1, `${b.id}.order`);
      assert.equal(b.name, BRAND_REGISTRY[i].name);
      assert.equal(b.display, BRAND_REGISTRY[i].display);
      assert.equal(b.url, `/brands/${b.id}/`);
    }
  });

  test('每个品牌都来自 source-data/brands-md/ 下标题匹配的 MD 文件', () => {
    for (const b of BRANDS) {
      assert.match(b.sourceFile, /^source-data\/brands-md\/[^/]+\.md$/, b.id);
      const title = MD[b.id].split('\n')[0];
      const reg = BRAND_REGISTRY.find((r) => r.id === b.id);
      assert.ok(reg.match.some((k) => title.includes(k)), `${b.sourceFile} 的标题「${title}」与 ${b.id} 的匹配词不符`);
    }
    assert.deepEqual(SOURCES.brandFiles, BRANDS.map((b) => ({ brandId: b.id, file: b.sourceFile })));
  });

  test('推广链接齐全（https、各不相同），品牌外链统一使用 affiliateUrl', () => {
    for (const b of BRANDS) assert.match(b.affiliateUrl ?? '', /^https:\/\/[^\s]+$/, `${b.id} 缺少推广链接`);
    assert.equal(new Set(BRANDS.map((b) => b.affiliateUrl)).size, BRANDS.length);
  });

  test('公开展示的品牌资料中不含站外样本比较（“34 家”）', () => {
    for (const b of BRANDS) assert.doesNotMatch(JSON.stringify(b), /34\s*家/, b.id);
  });
});

describe('data/plans.json', () => {
  test('id、品牌、类型与字段结构', () => {
    const ids = new Set();
    for (const p of PLANS) {
      assert.ok(!ids.has(p.id), `重复的套餐 id ${p.id}`);
      ids.add(p.id);
      assert.match(p.id, new RegExp(`^${p.brandId}-\\d+$`));
      assert.ok(brandIds.has(p.brandId), `${p.id} 的品牌不存在`);
      assert.ok(['cycle', 'annual-small', 'non-expiring', 'dedicated'].includes(p.type), `${p.id}.type=${p.type}`);
      assert.ok(['month', 'once'].includes(p.trafficPeriod), `${p.id}.trafficPeriod`);
      for (const [k, v] of Object.entries(p.prices)) {
        assert.ok(CYCLE_MONTHS[k], `${p.id} 含未知周期键 ${k}`);
        assert.ok(Number.isFinite(v) && v > 0, `${p.id}.${k}=${v}`);
      }
      assert.ok(p.oneTimePrice === null || (Number.isFinite(p.oneTimePrice) && p.oneTimePrice > 0), `${p.id}.oneTimePrice`);
      assert.ok(p.trafficGB === null || (Number.isFinite(p.trafficGB) && p.trafficGB > 0), `${p.id}.trafficGB`);
      if (p.type === 'non-expiring') {
        assert.ok(p.oneTimePrice != null, `${p.id} 不限时流量包缺少一次性价格`);
        assert.deepEqual(p.prices, {}, `${p.id} 不限时流量包不应有周期价格`);
        assert.equal(p.trafficPeriod, 'once');
      } else {
        assert.equal(p.oneTimePrice, null, `${p.id} 只有不限时流量包有一次性价格`);
        assert.ok(Object.keys(p.prices).length > 0, `${p.id} 没有任何价格`);
      }
      if (p.type === 'annual-small') assert.deepEqual(Object.keys(p.prices), ['annual'], `${p.id} 年付小包只应有年付价`);
      if (p.type === 'cycle') {
        assert.equal(p.trafficPeriod, 'month', p.id);
        assert.ok(p.trafficGB > 0, `${p.id} 常规周期套餐缺少月流量`);
      }
    }
  });

  test('分组标题与套餐类型一致', () => {
    const expectType = (group) => (/不限时/.test(group) ? 'non-expiring' : /独享|定制/.test(group) ? 'dedicated' : /年付/.test(group) ? 'annual-small' : /周期/.test(group) ? 'cycle' : null);
    for (const p of PLANS) assert.equal(p.type, expectType(p.group), `${p.id} 分组「${p.group}」`);
  });

  test('每条套餐的 raw 都是品牌 MD 中原样存在的一行', () => {
    for (const p of PLANS) {
      const lines = new Set(MD[p.brandId].split('\n').map((l) => l.trim()));
      assert.ok(lines.has(p.raw.trim()), `${p.id} 的原始行在 ${p.brandId} 的 MD 中找不到：${p.raw}`);
    }
  });

  test('MD「套餐与价格」区块里每一条带价格的套餐行都导入为且仅为一个套餐', () => {
    for (const b of BRANDS) {
      const sec = mdSection(MD[b.id], '套餐与价格');
      assert.ok(sec, `${b.sourceFile} 缺少「套餐与价格」区块`);
      const priced = sec.filter((l) => /^\s+\S/.test(l) && /¥\s*\d/.test(l)).map((l) => l.trim());
      const raws = PLANS.filter((p) => p.brandId === b.id).map((p) => p.raw.trim());
      assert.deepEqual([...raws].sort(), [...priced].sort(), `${b.id}：MD 套餐行与 plans.json 不一致`);
    }
  });

  test('价格、流量额度与独立解析原始行的结果一致', () => {
    for (const p of PLANS) {
      const r = parseRawLine(p.raw);
      if (p.type === 'non-expiring') assert.equal(p.oneTimePrice, r.firstYen, `${p.id} 一次性价格：${p.raw}`);
      else assert.deepEqual(p.prices, r.prices, `${p.id} 周期价格：${p.raw}`);
      assert.equal(p.trafficGB, r.trafficGB, `${p.id} 流量额度：${p.raw}`);
      if (p.trafficGB != null) assert.equal(p.trafficPeriod === 'month', r.perMonth, `${p.id} 流量周期：${p.raw}`);
    }
  });

  test('无法识别流量额度的套餐都已列入人工核对报告，且只能是定制类套餐', () => {
    const flagged = new Set([...REVIEW.matchAll(/未识别流量额度：「(.+?)」/g)].map((m) => m[1]));
    for (const p of PLANS.filter((x) => x.trafficGB == null)) {
      assert.ok(flagged.has(p.raw.replace(/\|/g, '｜')), `${p.id} 流量为空但未列入 reports/DATA-IMPORT-REVIEW.md`);
      assert.equal(p.type, 'dedicated', `${p.id} 是 ${p.type}，流量额度不能为空`);
    }
  });

  // 逐项样例（数值抄自 MD 原文，作为解析器的人工锚点）。MD 对应行变化后这些样例会跳过，通用检查仍然有效；
  // 人工核对新资料后可同步更新样例。
  const SPOT = {
    dalaoyun: [
      { raw: '初云·福利版：120 GB/月，¥19.99/月', name: '初云·福利版', type: 'cycle', trafficGB: 120, trafficPeriod: 'month', prices: { monthly: 19.99 }, oneTimePrice: null },
      { raw: '初云·进阶版：150 GB/月，¥25/月', name: '初云·进阶版', type: 'cycle', trafficGB: 150, trafficPeriod: 'month', prices: { monthly: 25 }, oneTimePrice: null },
      { raw: '凌云·基础版：300 GB/月，月付 ¥43｜季付 ¥123｜年付 ¥408', name: '凌云·基础版', type: 'cycle', trafficGB: 300, trafficPeriod: 'month', prices: { monthly: 43, quarterly: 123, annual: 408 }, oneTimePrice: null },
      { raw: '御云·高级版：600 GB/月，月付 ¥73｜季付 ¥210｜年付 ¥696', name: '御云·高级版', type: 'cycle', trafficGB: 600, trafficPeriod: 'month', prices: { monthly: 73, quarterly: 210, annual: 696 }, oneTimePrice: null },
      { raw: '年付活动包：60 GB/月，¥96/年', name: '年付活动包', type: 'annual-small', trafficGB: 60, trafficPeriod: 'month', prices: { annual: 96 }, oneTimePrice: null },
      { raw: '闲云·随心包：78 GB，¥99', name: '闲云·随心包', type: 'non-expiring', trafficGB: 78, trafficPeriod: 'once', prices: {}, oneTimePrice: 99 },
      { raw: '悠云·长享包：160 GB，¥199', name: '悠云·长享包', type: 'non-expiring', trafficGB: 160, trafficPeriod: 'once', prices: {}, oneTimePrice: 199 },
    ],
    weifeng: [
      { raw: '乘风（Riding）：200 GB/月，月付 ¥25｜季付 ¥67｜半年付 ¥127｜年付 ¥240', name: '乘风（Riding）', type: 'cycle', trafficGB: 200, trafficPeriod: 'month', prices: { monthly: 25, quarterly: 67, semiannual: 127, annual: 240 }, oneTimePrice: null },
      { raw: '破风（Breaking）：500 GB/月，月付 ¥55｜季付 ¥148｜半年付 ¥280｜年付 ¥528', name: '破风（Breaking）', type: 'cycle', trafficGB: 500, trafficPeriod: 'month', prices: { monthly: 55, quarterly: 148, semiannual: 280, annual: 528 }, oneTimePrice: null },
      { raw: '御风（Mastery）：1200 GB/月，月付 ¥125｜季付 ¥337｜半年付 ¥637｜年付 ¥998', name: '御风（Mastery）', type: 'cycle', trafficGB: 1200, trafficPeriod: 'month', prices: { monthly: 125, quarterly: 337, semiannual: 637, annual: 998 }, oneTimePrice: null },
      { raw: '清风（Breeze）：60 GB/月，¥99/年（从购买日起每月自动重置）', name: '清风（Breeze）', type: 'annual-small', trafficGB: 60, trafficPeriod: 'month', prices: { annual: 99 }, oneTimePrice: null, note: '从购买日起每月自动重置' },
      { raw: '微风·不限时：100 GB，¥100', name: '微风·不限时', type: 'non-expiring', trafficGB: 100, trafficPeriod: 'once', prices: {}, oneTimePrice: 100 },
      { raw: '信风·不限时：270 GB，¥200', name: '信风·不限时', type: 'non-expiring', trafficGB: 270, trafficPeriod: 'once', prices: {}, oneTimePrice: 200 },
      { raw: '长风·不限时：570 GB，¥370', name: '长风·不限时', type: 'non-expiring', trafficGB: 570, trafficPeriod: 'once', prices: {}, oneTimePrice: 370 },
    ],
  };
  for (const [brandId, rows] of Object.entries(SPOT)) {
    test(`样例：${brandId} 的套餐逐项与 MD 原文一致`, (t) => {
      const md = MD[brandId];
      const stale = rows.filter((r) => !md.includes(r.raw));
      if (stale.length) {
        t.skip(`MD 中已找不到 ${stale.length} 条样例原文（资料已更新），请人工核对后更新样例`);
        return;
      }
      const plans = PLANS.filter((p) => p.brandId === brandId);
      assert.equal(plans.length, rows.length, `${brandId} 套餐条数`);
      for (const r of rows) {
        const p = plans.find((x) => x.raw === r.raw);
        assert.ok(p, `${brandId} 缺少「${r.raw}」对应的套餐`);
        const { raw, note, ...fields } = r;
        for (const [k, v] of Object.entries(fields)) assert.deepEqual(p[k], v, `${p.id}.${k}`);
        if (note !== undefined) assert.equal(p.note, note, `${p.id}.note`);
      }
    });
  }
});

describe('data/discounts.json', () => {
  test('每个品牌至多一个优惠码，代码原样出现在品牌 MD 中', () => {
    const seen = new Set();
    for (const d of DISCOUNTS) {
      assert.ok(brandIds.has(d.brandId), d.brandId);
      assert.ok(!seen.has(d.brandId), `${d.brandId} 有多个优惠码`);
      seen.add(d.brandId);
      assert.match(d.code, /^\S+$/, `${d.brandId} 优惠码`);
      assert.ok(MD[d.brandId].includes(d.code), `${d.brandId} 的优惠码 ${d.code} 不在 MD 中`);
    }
  });

  test('折扣率与资料文字一致；未注明幅度的只展示代码并列入核对报告', () => {
    for (const d of DISCOUNTS) {
      const m = (d.discountText ?? '').match(/(\d+(?:\.\d+)?)\s*折/);
      if (d.rate == null) {
        assert.equal(m, null, `${d.brandId} 写明了折扣「${d.discountText}」却没有折扣率`);
        assert.ok(REVIEW.includes(`优惠码 ${d.code} 未注明折扣幅度`), `${d.brandId} 未列入核对报告`);
      } else {
        assert.ok(d.rate > 0 && d.rate < 1, `${d.brandId}.rate=${d.rate}`);
        assert.ok(m, `${d.brandId} 有折扣率但资料文字未写明折扣`);
        const n = Number(m[1]);
        assert.ok(Math.abs(d.rate - (n >= 10 ? n / 100 : n / 10)) < 1e-9, `${d.brandId}：「${d.discountText}」≠ ${d.rate}`);
      }
    }
  });
});

describe('data/benchmarks.json', () => {
  const SOURCE_TYPES = ['站长提供', '站长实测', '品牌方提供'];

  test('每条实测都有来源类型、日期（待补除外）、时段与核验说明', () => {
    const ids = new Set();
    for (const t of BENCHMARKS) {
      assert.ok(!ids.has(t.testId), `重复的 testId ${t.testId}`);
      ids.add(t.testId);
      assert.match(t.testId, new RegExp(`^${t.brandId}-t\\d+$`));
      assert.ok(brandIds.has(t.brandId), t.testId);
      assert.ok(['latency-panel', 'speedtest', 'brand-speed', 'connectivity', 'other'].includes(t.kind), `${t.testId}.kind`);
      assert.ok(SOURCE_TYPES.includes(t.sourceType), `${t.testId} 来源类型「${t.sourceType}」`);
      assert.equal(t.timezone, 'UTC+8', t.testId);
      assert.match(t.testTime ?? '', /^\d{2}:\d{2}(–\d{2}:\d{2})?$/, `${t.testId} 缺少测试时段`);
      assert.ok(t.verificationStatus, `${t.testId} 缺少核验说明`);
      if (t.kind === 'brand-speed') assert.equal(t.sourceType, '品牌方提供', `${t.testId} 品牌方测速必须标注为品牌方提供`);
      if (t.pending) {
        assert.equal(t.summary, null, `${t.testId} 待补记录不得带读数`);
        assert.equal(t.speed, null, t.testId);
        assert.deepEqual(t.regions, [], t.testId);
      } else {
        assert.ok(isDate(t.testDate), `${t.testId} 日期无效：${t.testDate}`);
        assert.ok(t.testDate <= SOURCES.sourceUpdated, `${t.testId} 的测试日期晚于资料更新日期（不得改写为未来或 2027 日期）`);
        if (t.testDateEnd != null) {
          assert.ok(isDate(t.testDateEnd) && t.testDateEnd >= t.testDate && t.testDateEnd <= SOURCES.sourceUpdated, `${t.testId} 结束日期`);
        }
      }
    }
  });

  test('延迟面板：汇总读数与各地区读数自洽', () => {
    const panels = BENCHMARKS.filter((t) => t.kind === 'latency-panel' && !t.pending);
    assert.ok(panels.length > 0);
    for (const t of panels) {
      const s = t.summary;
      assert.ok(s, `${t.testId} 缺少汇总`);
      assert.ok(t.regions.length > 0, `${t.testId} 缺少地区读数`);
      const sum = (k) => t.regions.reduce((a, r) => a + r[k], 0);
      assert.equal(sum('nodes'), s.nodes, `${t.testId} 各地区节点数之和`);
      assert.equal(sum('responded'), s.responded, `${t.testId} 各地区响应数之和`);
      assert.equal(s.timeouts, s.nodes - s.responded, `${t.testId} 超时数`);
      assert.ok(Math.abs(s.responseRate - (s.responded / s.nodes) * 100) <= 0.05 + 1e-9, `${t.testId} 响应率`);
      const answered = t.regions.filter((r) => r.responded > 0);
      assert.equal(Math.min(...answered.map((r) => r.minMs)), s.minMs, `${t.testId} 最低延迟`);
      assert.equal(Math.max(...answered.map((r) => r.maxMs)), s.maxMs, `${t.testId} 最高延迟`);
      assert.ok(s.minMs <= s.avgMs && s.avgMs <= s.maxMs, `${t.testId} 平均延迟不在最低与最高之间`);
      // 各地区平均值（已四舍五入到 0.1 ms）按响应节点数加权后应与总平均一致（允许 0.1 ms 舍入误差）
      const weighted = answered.reduce((a, r) => a + r.avgMs * r.responded, 0) / s.responded;
      assert.ok(Math.abs(weighted - s.avgMs) <= 0.1 + 1e-9, `${t.testId} 加权平均 ${weighted.toFixed(2)} ≠ ${s.avgMs}`);
      for (const r of t.regions) if (r.responded === 0) assert.equal(r.avgMs, null, `${t.testId} ${r.region} 无响应却有读数`);
    }
  });

  test('单节点测速读数为正数', () => {
    for (const t of BENCHMARKS.filter((x) => x.speed)) {
      for (const k of ['downloadMbps', 'uploadMbps', 'latencyMs']) assert.ok(t.speed[k] > 0, `${t.testId}.${k}`);
    }
  });

  test('实测图片：关联记录存在，日期一致，文件已生成', () => {
    for (const img of IMAGES) {
      assert.ok(brandIds.has(img.brandId), img.src);
      if (img.testId) {
        const t = BENCHMARKS.find((x) => x.testId === img.testId);
        assert.ok(t, `${img.src} 关联的 ${img.testId} 不存在`);
        assert.equal(t.brandId, img.brandId, img.src);
        if (img.testDate != null) assert.equal(img.testDate, t.testDate, `${img.src} 的日期与实测记录不一致`);
      }
      for (const src of [img.src, img.srcSmall].filter(Boolean)) assert.ok(fs.existsSync(abs(`public${src}`)), `缺少图片文件 public${src}（npm run images）`);
      assert.ok(img.width > 0 && img.height > 0, img.src);
      assert.ok(img.alt && img.credit, `${img.src} 缺少 alt 或图源说明`);
    }
  });
});

describe('资料日期与价格档案', () => {
  test('data-sources.json：日期来自资料库声明，货币与时区固定', () => {
    assert.ok(isDate(SOURCES.sourceUpdated), `sourceUpdated=${SOURCES.sourceUpdated}`);
    assert.equal(SOURCES.currency, 'CNY');
    assert.equal(SOURCES.timezone, 'UTC+8');
    assert.equal(data.DATA_DATE, SOURCES.sourceUpdated);
  });

  test('price-history.json：快照按日期排列、日期唯一，且不晚于资料日期', () => {
    const dates = HISTORY.snapshots.map((s) => s.date);
    assert.deepEqual([...dates].sort(), dates);
    assert.equal(new Set(dates).size, dates.length);
    for (const s of HISTORY.snapshots) {
      assert.ok(isDate(s.date) && s.date <= SOURCES.sourceUpdated, s.date);
      for (const e of s.entries) assert.ok(brandIds.has(e.brandId), `${s.date} ${e.brandId}`);
    }
  });

  test('资料日期当天的快照与当前数据一致（改价后须先更新资料日期再追加快照）', (t) => {
    const snap = HISTORY.snapshots.find((s) => s.date === SOURCES.sourceUpdated);
    if (!snap) {
      t.skip(`尚无 ${SOURCES.sourceUpdated} 的快照（运行 node scripts/snapshot-prices.mjs）`);
      return;
    }
    for (const e of snap.entries) {
      const regular = PLANS.filter((p) => p.brandId === e.brandId && !data.isLimited(p));
      const monthly = regular.filter((p) => p.type === 'cycle' && p.prices.monthly != null).map((p) => p.prices.monthly);
      const annual = regular.filter((p) => (p.type === 'cycle' || p.type === 'annual-small') && p.prices.annual != null).map((p) => p.prices.annual);
      assert.equal(e.entryMonthly, monthly.length ? Math.min(...monthly) : null, `${e.brandId} 入门月付`);
      assert.equal(e.minAnnual, annual.length ? Math.min(...annual) : null, `${e.brandId} 最低年付`);
    }
  });
});

describe('src/lib/data.ts 派生数据', () => {
  test('不限时流量包不是限时档，全部进入常规报价；名称或备注含“限时”的档位被排除', () => {
    for (const p of data.plans) {
      const limited = data.isLimited(p);
      if (p.type === 'non-expiring') assert.equal(limited, false, `${p.id}「${p.name}」被误判为限时档`);
      if (/(^|[^不])限时/.test(`${p.name}${p.note ?? ''}`)) assert.equal(limited, true, `${p.id}「${p.name}」应为限时档`);
    }
    const regularIds = new Set(data.regularOffers.map((o) => o.offerId));
    for (const p of data.plans.filter((x) => x.type === 'non-expiring')) for (const o of planOffers(p)) assert.ok(regularIds.has(o.offerId), `${o.offerId} 不在 regularOffers 中`);
    for (const o of data.regularOffers) {
      assert.notEqual(o.type, 'dedicated');
      assert.equal(o.limited, false);
    }
  });

  test('offers 由 planOffers 完整展开，品牌、预算档与优惠码字段一致', () => {
    assert.equal(data.offers.length, data.plans.reduce((n, p) => n + planOffers(p).length, 0));
    for (const o of data.offers) {
      const b = data.getBrand(o.brandId);
      assert.equal(o.brandName, b.display);
      assert.equal(o.brandUrl, b.url);
      assert.equal(o.band, o.perMonth == null ? null : budgetBand(o.perMonth), o.offerId);
      const d = data.discountOf(o.brandId);
      assert.equal(o.discountCode, d?.code ?? null);
      assert.equal(o.discount, discountApplies(d, o), o.offerId);
      if (o.discount === 'yes' && d?.rate) {
        assert.equal(o.discountedPrice, applyDiscount(o.price, d.rate), o.offerId);
        assert.ok(o.discountedPrice < o.price, o.offerId);
      } else assert.equal(o.discountedPrice, null, `${o.offerId} 不适用或未注明幅度时不得给出折后价`);
    }
  });
});

// CLAUDE.md「六、当前数据事实」记录的是 2026-12-03 导入时的资料快照。导入新资料后这些数字本来就会变化，
// 因此整组以 todo 形式运行：有差异时在测试输出里提示（不阻塞 npm run verify），届时请同步更新 CLAUDE.md 第六章。
// 页面文字直接依赖、必须保持为真的事实放在下面单独一组（会阻塞）。
const nonPending = BENCHMARKS.filter((t) => !t.pending);
const brandsOf = (list) => [...new Set(list.map((t) => t.brandId))].sort();

describe('CLAUDE.md 第六章记录的资料快照（漂移提示）', { todo: '导入新资料后数字预期会变化，届时同步更新 CLAUDE.md 第六章' }, () => {

  test('品牌、套餐与优惠码数量', () => {
    assert.equal(BRANDS.length, BRAND_REGISTRY.length, '注册表中的品牌都应已导入 MD 资料');
    assert.equal(BRANDS.length, 20);
    assert.equal(PLANS.length, 152);
    assert.equal(DISCOUNTS.length, 20);
    assert.deepEqual(DISCOUNTS.filter((d) => d.rate == null).map((d) => d.brandId).sort(), ['laddercloud', 'lightspeed', 'yinxingren']);
  });

  test('实测覆盖：6 张延迟面板 + 浪网待补，站长单节点测速 4 家，品牌方测速 9 家', () => {
    const panels = BENCHMARKS.filter((t) => t.kind === 'latency-panel');
    assert.deepEqual(brandsOf(panels.filter((t) => !t.pending)), ['flycat', 'flyv', 'laddercloud', 'lingdongyun', 'muguang', 'yinxingren']);
    assert.deepEqual(panels.filter((t) => t.pending).map((t) => t.brandId), ['wavenet']);
    assert.deepEqual(brandsOf(nonPending.filter((t) => t.kind === 'speedtest' && t.testDate === '2026-11-10')), ['flyv', 'lingdongyun', 'wavenet', 'yinxingren']);
    assert.equal(brandsOf(nonPending.filter((t) => t.kind === 'brand-speed')).length, 9);
    const tested = new Set(nonPending.map((t) => t.brandId));
    assert.deepEqual(['globalcloud', 'lightspeed', 'sogo', 'stardream'].filter((id) => tested.has(id)), [], '这四家资料注明暂无实测');
  });

  test('价格档案只有一个快照，不能据此画趋势或判断涨跌', () => {
    assert.equal(HISTORY.snapshots.length, 1);
  });
});

// 首页预算带说明等处的固定文字写明“低于 ¥10 只有一次付清全年费用的年付小包”。
// 资料若改变这一事实，必须同步修改这些文字——所以这一组会阻塞 npm run verify。
describe('页面固定文字依赖的数据事实', () => {
  test('没有任何常规月付低于 ¥10；折合月费低于 ¥10 的只有年付小包', () => {
    const monthly = data.regularOffers.filter((o) => o.cycle === 'monthly');
    assert.ok(monthly.length > 0);
    assert.deepEqual(monthly.filter((o) => o.price < 10).map((o) => o.offerId), []);
    const under10 = data.regularOffers.filter((o) => o.perMonth != null && o.perMonth < 10);
    assert.ok(under10.length > 0);
    assert.deepEqual([...new Set(under10.map((o) => o.type))], ['annual-small']);
  });
});
