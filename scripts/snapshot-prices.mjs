// 价格快照：把当前 data/plans.json 中各品牌的“入门月付价”和“最低年付价”追加到 data/price-history.json。
// 规则：
// - 快照日期取 data/data-sources.json 的 sourceUpdated（资料库声明的更新日期），绝不使用运行当天的日期；
// - 同一日期的快照已存在时不做任何改动（幂等），也不改写更早的快照；
// - 入门月付 = 类型为 cycle、名称与备注均不含“限时”的套餐中最低的月付价；
// - 最低年付 = cycle 与 annual-small（同样排除“限时”）中最低的年付价；
// - 资料中没有对应价格时记为 null，不推算。
// 用法：node scripts/snapshot-prices.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = (name) => join(root, 'data', name);
const readJSON = (name) => JSON.parse(readFileSync(file(name), 'utf8'));

const DEFAULT_NOTE = '历史价格档案：每次导入资料后由 scripts/snapshot-prices.mjs 追加快照，不回填、不推算。';
// 排除“不限时”：不限时流量包是常规商品，不是限时活动档（与 src/lib/data.ts 的 isLimited 一致）
const isLimited = (p) => /(?<!不)限时/.test(`${p.name}${p.note ?? ''}`);

/** 由套餐列表计算一个品牌的快照条目（纯函数，便于测试） */
export function snapshotEntry(brandId, plans) {
  const own = plans.filter((p) => p.brandId === brandId && !isLimited(p));
  let entry = null;
  for (const p of own) {
    if (p.type !== 'cycle') continue;
    const price = p.prices?.monthly;
    if (typeof price === 'number' && (entry == null || price < entry.price)) entry = { price, name: p.name };
  }
  let annual = null;
  for (const p of own) {
    if (p.type !== 'cycle' && p.type !== 'annual-small') continue;
    const price = p.prices?.annual;
    if (typeof price === 'number' && (annual == null || price < annual.price)) annual = { price, name: p.name };
  }
  return { brandId, entryMonthly: entry?.price ?? null, entryPlan: entry?.name ?? null, minAnnual: annual?.price ?? null, minAnnualPlan: annual?.name ?? null };
}

function main() {
  const brands = readJSON('brands.json');
  const plans = readJSON('plans.json');
  const sources = readJSON('data-sources.json');
  const date = sources.sourceUpdated;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    console.error('[snapshot-prices] data/data-sources.json 缺少有效的 sourceUpdated（YYYY-MM-DD），未写入任何内容。');
    process.exitCode = 1;
    return;
  }

  const history = existsSync(file('price-history.json')) ? readJSON('price-history.json') : { note: DEFAULT_NOTE, snapshots: [] };
  if (!Array.isArray(history.snapshots)) history.snapshots = [];
  if (!history.note) history.note = DEFAULT_NOTE;

  if (history.snapshots.some((s) => s.date === date)) {
    console.log(`[snapshot-prices] 日期 ${date} 的快照已存在，未做改动（现有 ${history.snapshots.length} 个快照）。`);
    return;
  }

  const entries = [...brands].sort((a, b) => a.order - b.order).map((b) => snapshotEntry(b.id, plans));
  // 只追加；按日期升序放置，已有快照的内容原样保留
  history.snapshots = [...history.snapshots, { date, entries }].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  writeFileSync(file('price-history.json'), `${JSON.stringify(history, null, 2)}\n`, 'utf8');

  const withEntry = entries.filter((e) => e.entryMonthly != null).length;
  const withAnnual = entries.filter((e) => e.minAnnual != null).length;
  console.log(`[snapshot-prices] 已追加 ${date} 快照：${entries.length} 家品牌，其中 ${withEntry} 家有入门月付价，${withAnnual} 家有年付价。现有 ${history.snapshots.length} 个快照。`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
