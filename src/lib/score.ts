// 100 分性价比评估体系（公式公开于 /methodology/）。纯函数，无随机数；数据不足的维度返回 null，不生成总分。
import { planOffers, type Plan } from './pricing.ts';

export const WEIGHTS = [
  { key: 'price', label: '套餐价格', max: 25 },
  { key: 'unit', label: '单位流量成本', max: 20 },
  { key: 'stability', label: '网络稳定性', max: 20 },
  { key: 'speed', label: '实际测速表现', max: 15 },
  { key: 'flex', label: '套餐灵活性', max: 10 },
  { key: 'service', label: '售后与使用体验', max: 10 },
] as const;
export type DimKey = (typeof WEIGHTS)[number]['key'];

/** 固定锚点（不随样本变化，新增品牌不会改变已有品牌得分） */
export const ANCHORS = {
  entryMonthly: { best: 15, worst: 35, max: 15 }, // 最低常规月付价：≤¥15 满分，≥¥35 得 0
  minYearly: { best: 80, worst: 300, max: 10 }, // 维持一年服务的最低实付：≤¥80 满分，≥¥300 得 0
  mainstreamPerGB: { best: 0.08, worst: 0.25, max: 12 }, // 最接近 300GB/月 档的月付每 GB 成本
  bestPerGB: { best: 0.05, worst: 0.2, max: 8 }, // 全部周期报价中的最低每 GB 成本
};

/** “主流档”取最接近该流量（GB/月）的常规月付档 */
export const MAINSTREAM_GB = 300;

/** 限时 / 活动档（排除“不限时”流量包），与 data.ts 的 isLimited 口径一致 */
const LIMITED = /(?<!不)限时/;

/** 线性锚点：≤best 满分，≥worst 得 0，中间线性，保留 1 位小数 */
export const linear = (v: number, a: { best: number; worst: number; max: number }) => {
  const t = (a.worst - v) / (a.worst - a.best);
  return Math.round(Math.min(Math.max(t, 0), 1) * a.max * 10) / 10;
};

export interface BrandFacts {
  cycleKinds: number; // 可选付款周期数
  tiers: number; // 常规档位数
  hasAnnualSmall: boolean;
  hasNonExpiring: boolean;
  thirdParty: 'yes' | 'no' | 'unknown';
  refund: 'supported' | 'ask' | 'none' | 'unknown';
  supportChannels: number;
  support247: boolean;
  payMethods: number;
  unlimitedDevices: boolean;
}

export interface ScoreResult {
  dims: Record<DimKey, number | null>;
  inputs: { entryMonthly: number | null; entryPlan: string | null; minYearly: number | null; minYearlyPlan: string | null; mainstreamPerGB: number | null; mainstreamPlan: string | null; bestPerGB: number | null; bestPerGBPlan: string | null };
  /** 已评维度得分合计与满分（网络两项未出分时满分为 65） */
  ratedTotal: number;
  ratedMax: number;
  /** 六项全部具备时才给出 100 分制总分 */
  total: number | null;
  missing: string[];
}

export function scoreBrand(plans: Plan[], facts: BrandFacts, network?: { stability: number | null; speed: number | null }): ScoreResult {
  const regular = plans.filter((p) => p.type === 'cycle' && !LIMITED.test(`${p.name}${p.note ?? ''}`));
  const offers = regular.flatMap(planOffers);
  const monthly = offers.filter((o) => o.cycle === 'monthly').sort((a, b) => a.price - b.price);
  const entry = monthly[0] ?? null;

  // 维持一年的最低实付：年付小包 / 常规年付 / 12 个最低月付，三者取最小
  const yearly: { cost: number; name: string }[] = [];
  for (const p of plans.filter((p) => p.type === 'annual-small' || p.type === 'cycle')) {
    if (LIMITED.test(`${p.name}${p.note ?? ''}`)) continue;
    if (p.prices.annual != null) yearly.push({ cost: p.prices.annual, name: `${p.name}（年付）` });
  }
  if (entry) yearly.push({ cost: entry.price * 12, name: `${entry.planName}（月付×12）` });
  yearly.sort((a, b) => a.cost - b.cost);
  const minYear = yearly[0] ?? null;

  const withGB = monthly.filter((o) => o.monthlyGB);
  const mainstream = withGB.length ? withGB.reduce((best, o) => (Math.abs(o.monthlyGB! - MAINSTREAM_GB) < Math.abs(best.monthlyGB! - MAINSTREAM_GB) ? o : best)) : null;
  const perGBs = offers.filter((o) => o.perGB != null).sort((a, b) => a.perGB! - b.perGB!);
  const best = perGBs[0] ?? null;

  const price = entry && minYear ? Math.round((linear(entry.price, ANCHORS.entryMonthly) + linear(minYear.cost, ANCHORS.minYearly)) * 10) / 10 : null;
  const unit = mainstream?.perGB != null && best?.perGB != null ? Math.round((linear(mainstream.perGB, ANCHORS.mainstreamPerGB) + linear(best.perGB, ANCHORS.bestPerGB)) * 10) / 10 : null;

  const flex =
    (facts.cycleKinds >= 4 ? 3 : facts.cycleKinds === 3 ? 2 : facts.cycleKinds === 2 ? 1 : 0) +
    (facts.tiers >= 4 ? 2 : facts.tiers === 3 ? 1.5 : facts.tiers === 2 ? 1 : 0.5) +
    (facts.hasAnnualSmall ? 1.5 : 0) +
    (facts.hasNonExpiring ? 2 : 0) +
    (facts.thirdParty === 'yes' ? 1.5 : 0);

  const service =
    (facts.refund === 'supported' ? 3 : facts.refund === 'ask' ? 1.5 : 0) +
    (facts.support247 ? 1.5 : 0) + Math.min(facts.supportChannels, 2) * 0.75 +
    (facts.payMethods >= 3 ? 2 : facts.payMethods === 2 ? 1.5 : facts.payMethods === 1 ? 1 : 0) +
    (facts.unlimitedDevices ? 2 : 0);

  const dims: Record<DimKey, number | null> = { price, unit, stability: network?.stability ?? null, speed: network?.speed ?? null, flex: Math.min(flex, 10), service: Math.min(service, 10) };
  let ratedTotal = 0;
  let ratedMax = 0;
  const missing: string[] = [];
  for (const w of WEIGHTS) {
    const v = dims[w.key];
    if (v == null) missing.push(w.label);
    else { ratedTotal += v; ratedMax += w.max; }
  }
  return {
    dims,
    inputs: { entryMonthly: entry?.price ?? null, entryPlan: entry?.planName ?? null, minYearly: minYear?.cost ?? null, minYearlyPlan: minYear?.name ?? null, mainstreamPerGB: mainstream?.perGB ?? null, mainstreamPlan: mainstream?.planName ?? null, bestPerGB: best?.perGB ?? null, bestPerGBPlan: best ? `${best.planName}（${best.cycleLabel}）` : null },
    ratedTotal: Math.round(ratedTotal * 10) / 10,
    ratedMax,
    total: missing.length ? null : Math.round(ratedTotal * 10) / 10,
    missing,
  };
}
