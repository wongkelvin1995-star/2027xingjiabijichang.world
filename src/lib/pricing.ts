// 价格计算核心（纯函数，无数据依赖）。服务端渲染、浏览器工具与 node 单元测试共用同一份实现。
// 约定：金额单位人民币元；流量单位 GB；1 TB 按资料口径计 1000 GB。

export type CycleKey = 'monthly' | 'quarterly' | 'semiannual' | 'annual' | 'biennial' | 'triennial';
export type PlanType = 'cycle' | 'annual-small' | 'non-expiring' | 'dedicated';
export type BudgetBand = 'under-10' | '10-20' | '20-50' | '50-plus';

export interface Plan {
  id: string;
  brandId: string;
  name: string;
  group: string;
  type: PlanType;
  trafficGB: number | null;
  trafficPeriod: 'month' | 'once';
  prices: Partial<Record<CycleKey, number>>;
  oneTimePrice: number | null;
  note: string | null;
  raw: string;
}

export interface Offer {
  offerId: string;
  planId: string;
  brandId: string;
  planName: string;
  type: PlanType;
  /** 购买周期；一次性流量包为 'once' */
  cycle: CycleKey | 'once';
  cycleLabel: string;
  months: number | null;
  /** 实际一次支付金额 */
  price: number;
  /** 折合月费；一次性流量包没有周期，恒为 null（不在没有假设的情况下强行换算） */
  perMonth: number | null;
  monthlyGB: number | null;
  /** 该次购买在有效期内可用的总流量 */
  totalGB: number | null;
  perGB: number | null;
  note: string | null;
}

export const CYCLES: { key: CycleKey; label: string; months: number }[] = [
  { key: 'monthly', label: '月付', months: 1 },
  { key: 'quarterly', label: '季付', months: 3 },
  { key: 'semiannual', label: '半年付', months: 6 },
  { key: 'annual', label: '年付', months: 12 },
  { key: 'biennial', label: '两年付', months: 24 },
  { key: 'triennial', label: '三年付', months: 36 },
];
export const CYCLE_LABEL: Record<string, string> = Object.fromEntries([...CYCLES.map((c) => [c.key, c.label]), ['once', '一次性']]);
export const CYCLE_MONTHS: Record<string, number> = Object.fromEntries(CYCLES.map((c) => [c.key, c.months]));

export const BUDGET_BANDS: { key: BudgetBand; label: string; min: number; max: number; url: string }[] = [
  { key: 'under-10', label: '低于 10 元/月', min: 0, max: 10, url: '/budget/under-10/' },
  { key: '10-20', label: '10 元至不足 20 元/月', min: 10, max: 20, url: '/budget/10-20/' },
  { key: '20-50', label: '20 元至不足 50 元/月', min: 20, max: 50, url: '/budget/20-50/' },
  { key: '50-plus', label: '50 元及以上/月', min: 50, max: Infinity, url: '/budget/50-plus/' },
];

export const round = (n: number, d = 2) => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;

/** 折合月费 = 实付金额 ÷ 周期月数 */
export function monthlyEquivalent(price: number, months: number): number {
  if (!(months > 0)) throw new RangeError('months must be > 0');
  return price / months;
}

/** 每 GB 成本 = 实付金额 ÷ 可用总流量 */
export function costPerGB(price: number, totalGB: number): number | null {
  if (!(totalGB > 0)) return null;
  return price / totalGB;
}

/** 按实际用量计算的有效每 GB 成本（用不完的流量不会退钱） */
export function effectiveCostPerGB(price: number, totalGB: number, usedGB: number): number | null {
  const used = Math.min(Math.max(usedGB, 0), totalGB);
  if (!(used > 0)) return null;
  return price / used;
}

/** 未使用流量对应的金额（按名义单价折算） */
export function wastedCost(price: number, totalGB: number, usedGB: number): number {
  if (!(totalGB > 0)) return 0;
  const unused = Math.max(totalGB - Math.max(usedGB, 0), 0);
  return (price * unused) / totalGB;
}

export function budgetBand(perMonth: number): BudgetBand {
  if (perMonth < 10) return 'under-10';
  if (perMonth < 20) return '10-20';
  if (perMonth < 50) return '20-50';
  return '50-plus';
}

/** 折扣后价格。rate=0.8 表示 8 折 */
export function applyDiscount(price: number, rate: number): number {
  if (!(rate > 0 && rate <= 1)) throw new RangeError('rate must be in (0, 1]');
  return round(price * rate, 2);
}

/** 长周期相对连续月付的节省：返回节省金额与比例 */
export function savingVsMonthly(monthlyPrice: number, cyclePrice: number, months: number): { saved: number; ratio: number } {
  const base = monthlyPrice * months;
  return { saved: round(base - cyclePrice, 2), ratio: base > 0 ? (base - cyclePrice) / base : 0 };
}

/** 年付回本月数：用满多少个月时，同期月付累计不低于年付总价（年费恰为月付整数倍时，这个月两种买法花费相同）；超过 12 个月返回 null */
export function breakEvenMonths(monthlyPrice: number, annualPrice: number): number | null {
  if (!(monthlyPrice > 0)) return null;
  const m = Math.ceil(annualPrice / monthlyPrice - 1e-9);
  return m > 12 ? null : m;
}

/** 把一个套餐展开成所有可购买的报价 */
export function planOffers(plan: Plan): Offer[] {
  const offers: Offer[] = [];
  const base = { planId: plan.id, brandId: plan.brandId, planName: plan.name, type: plan.type, note: plan.note };
  if (plan.type === 'non-expiring' || (plan.oneTimePrice != null && plan.trafficPeriod === 'once')) {
    if (plan.oneTimePrice != null) {
      offers.push({ ...base, offerId: `${plan.id}-once`, cycle: 'once', cycleLabel: '一次性', months: null, price: plan.oneTimePrice, perMonth: null, monthlyGB: null, totalGB: plan.trafficGB, perGB: plan.trafficGB ? costPerGB(plan.oneTimePrice, plan.trafficGB) : null });
    }
    return offers;
  }
  for (const c of CYCLES) {
    const price = plan.prices[c.key];
    if (price == null) continue;
    const monthlyGB = plan.trafficPeriod === 'month' ? plan.trafficGB : null;
    const totalGB = monthlyGB != null ? monthlyGB * c.months : null;
    offers.push({ ...base, offerId: `${plan.id}-${c.key}`, cycle: c.key, cycleLabel: c.label, months: c.months, price, perMonth: monthlyEquivalent(price, c.months), monthlyGB, totalGB, perGB: totalGB ? costPerGB(price, totalGB) : null });
  }
  return offers;
}

export interface DiscountRule { code: string; rate: number | null; applies: string | null; excludes: string | null; limits: string | null }

/**
 * 判断优惠码是否适用于某个报价。只依据资料中写明的文字做保守判断：
 * 'yes' 明确适用；'no' 明确排除；'unknown' 资料未写明，页面不展示折后价。
 */
export function discountApplies(d: DiscountRule | null | undefined, offer: Pick<Offer, 'planName' | 'type' | 'cycle'>): 'yes' | 'no' | 'unknown' {
  if (!d || !d.rate) return 'unknown';
  const name = offer.planName.replace(/[（(].*$/, '').trim();
  const short = name.split(/[\s·（(]/)[0];
  const typeWords: Record<string, RegExp> = { 'non-expiring': /不限时|流量包/, dedicated: /独享|定制/, 'annual-small': /年付版|年付小包|轻量版|小包/ };
  const hit = (text: string | null) => Boolean(text && (text.includes(name) || (short.length >= 2 && text.includes(short)) || (typeWords[offer.type]?.test(text) ?? false)));
  if (d.excludes) {
    if (hit(d.excludes)) return 'no';
    if (offer.cycle === 'monthly' && /月付/.test(d.excludes)) return 'no';
  }
  if (d.applies) {
    if (/所有套餐|全部套餐/.test(d.applies)) return 'yes';
    if (/季付及以上/.test(d.applies)) return offer.type === 'cycle' && offer.cycle !== 'monthly' ? 'yes' : 'no';
    if (hit(d.applies)) return 'yes';
    if (/周期套餐/.test(d.applies)) return offer.type === 'cycle' ? 'yes' : 'no';
    return 'no';
  }
  // 未写明适用范围：仅对常规周期套餐视为未知，不擅自套用
  return 'unknown';
}

export const fmtCNY = (n: number | null | undefined, d?: number): string => {
  if (n == null || Number.isNaN(n)) return '—';
  const digits = d ?? (Number.isInteger(round(n, 2)) ? 0 : 2);
  return `¥${round(n, digits).toFixed(digits)}`;
};
export const fmtPerGB = (n: number | null | undefined): string => (n == null || Number.isNaN(n) ? '—' : `¥${n < 0.1 ? round(n, 3).toFixed(3) : round(n, 2).toFixed(2)}/GB`);
/** 流量显示：1000 GB 及以上一律换成 TB（1 TB = 1000 GB，保留到 GB 位），避免同一栏里 GB 与 TB 混排 */
export const fmtGB = (n: number | null | undefined): string => {
  if (n == null) return '—';
  return n >= 1000 ? `${round(n / 1000, 3)} TB` : `${n} GB`;
};
export const fmtPct = (r: number): string => `${round(r * 100, 1)}%`;

/** 每小时流量参考值（GB/小时），用于流量需求估算。为常见码率的近似值，实际随平台与设置变化。 */
export const USAGE_RATES: { key: string; label: string; gbPerHour: number; hint: string }[] = [
  { key: 'web', label: '网页浏览 / 社交 / AI 对话', gbPerHour: 0.1, hint: '图文为主，约 0.1 GB/小时' },
  { key: 'music', label: '音乐 / 播客', gbPerHour: 0.07, hint: '约 0.07 GB/小时' },
  { key: 'short', label: '短视频', gbPerHour: 0.8, hint: '约 0.8 GB/小时' },
  { key: 'v720', label: '720p 视频', gbPerHour: 0.9, hint: '约 0.9 GB/小时' },
  { key: 'v1080', label: '1080p 视频', gbPerHour: 2.5, hint: '约 2.5 GB/小时' },
  { key: 'v4k', label: '4K 视频', gbPerHour: 7, hint: '约 7 GB/小时' },
  { key: 'meeting', label: '视频会议', gbPerHour: 1, hint: '约 1 GB/小时' },
];

/** 估算月流量：各用途「每天小时数 × 每小时流量 × 30」之和，加上每月下载量 */
export function estimateMonthlyGB(hoursPerDay: Record<string, number>, downloadGB = 0, days = 30): number {
  let total = Math.max(downloadGB, 0);
  for (const r of USAGE_RATES) total += Math.max(hoursPerDay[r.key] || 0, 0) * r.gbPerHour * days;
  return round(total, 1);
}
