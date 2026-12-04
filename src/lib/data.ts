// 统一数据入口：所有页面与组件只通过这里读取 data/*.json，禁止在页面里手写价格或实测数值。
import { z } from 'zod';
import brandsRaw from '../../data/brands.json';
import plansRaw from '../../data/plans.json';
import discountsRaw from '../../data/discounts.json';
import benchmarksRaw from '../../data/benchmarks.json';
import sourcesRaw from '../../data/data-sources.json';
import historyRaw from '../../data/price-history.json';
import imagesRaw from '../../data/benchmark-images.json';
import { CYCLES, planOffers, budgetBand, discountApplies, applyDiscount, type Plan, type Offer, type BudgetBand } from './pricing.ts';
import { scoreBrand, type BrandFacts, type ScoreResult } from './score.ts';

// ---------- 结构校验（构建时执行，数据结构不符直接报错） ----------
const PlanSchema = z.object({
  id: z.string(), brandId: z.string(), name: z.string(), group: z.string(),
  type: z.enum(['cycle', 'annual-small', 'non-expiring', 'dedicated']),
  trafficGB: z.number().positive().nullable(), trafficPeriod: z.enum(['month', 'once']),
  prices: z.record(z.string(), z.number().positive()), oneTimePrice: z.number().positive().nullable(),
  note: z.string().nullable(), raw: z.string(),
});
const BrandSchema = z.object({
  id: z.string(), order: z.number().int(), name: z.string(), display: z.string(), cnName: z.string(), enName: z.string().nullable(),
  url: z.string(), affiliateUrl: z.url().nullable(), officialUrl: z.string().nullable(), founded: z.string().nullable(),
  positioning: z.string().nullable(), tier: z.string().nullable(), advantages: z.array(z.string()), audience: z.array(z.string()), intro: z.array(z.string()),
  network: z.object({
    regions: z.array(z.string()), regionCount: z.number().nullable(), nodeCount: z.number().nullable(), nodeCountPlus: z.boolean(),
    perRegion: z.record(z.string(), z.number()), perRegionRaw: z.string().nullable(), lineType: z.string().nullable(), lineTypeDetail: z.array(z.string()),
    protocol: z.string().nullable(), multiplier: z.string().nullable(), notes: z.array(z.string()),
  }),
  cycleNotes: z.array(z.string()), trafficRules: z.array(z.string()), devices: z.record(z.string(), z.string()), deviceNotes: z.array(z.string()),
  media: z.object({ streaming: z.array(z.string()), ai: z.array(z.string()), crossBorder: z.string().nullable(), ipNote: z.string().nullable(), checks: z.array(z.string()), disclaimer: z.string().nullable() }),
  support: z.record(z.string(), z.string()), supportNotes: z.array(z.string()), purchaseSteps: z.array(z.string()), sourceFile: z.string(),
});
const DiscountSchema = z.object({ brandId: z.string(), code: z.string(), discountText: z.string().nullable(), rate: z.number().nullable(), applies: z.string().nullable(), excludes: z.string().nullable(), limits: z.string().nullable(), usage: z.string().nullable(), notes: z.array(z.string()) });

export type Brand = z.infer<typeof BrandSchema>;
export type Discount = z.infer<typeof DiscountSchema>;
export type { Plan, Offer };

export interface RegionLatency { region: string; nodes: number; responded: number; avgMs: number | null; minMs: number | null; maxMs: number | null; raw: string }
export interface Benchmark {
  testId: string; brandId: string; kind: 'latency-panel' | 'speedtest' | 'brand-speed' | 'connectivity' | 'other'; label: string;
  sourceType: string; source: string | null; testDate: string | null; testDateEnd: string | null; testDateNote: string | null; testTime: string | null; timezone: string;
  headText: string; testLocation: string | null; isp: string | null; testTool: string | null; testLine: string | null; protocol: string | null; period: string | null; pending: boolean;
  summary: { nodes: number | null; responded: number | null; timeouts: number | null; timeoutNodes: string | null; responseRate: number | null; avgMs: number | null; minMs: number | null; maxMs: number | null; raw: string } | null;
  regions: RegionLatency[]; auxiliary: string | null; lowNodes: string | null; highNodes: string | null; abnormal: string | null; nodeNote: string | null; scope: string | null;
  recommendedHours: string | null; audience: string | null; advice: string | null; conclusion: string | null; disclaimer: string | null;
  speed: { downloadMbps: number; uploadMbps: number; latencyMs: number; jitterMs: number | null } | null;
  regionSpeeds: { region: string; nodes?: number; downloadMbps?: number; uploadMbps?: number; latencyMs?: number; jitterMs?: number | null; medianMBs?: number; medianMbps?: number; tlsLatencyMs?: number }[];
  nodeName?: string | null; nodeCountTested?: number | null; lines: string[]; verificationStatus: string;
}
export interface BenchmarkImage { file: string; src: string; width: number; height: number; brandId: string; testId: string | null; kind: string; alt: string; caption: string; testDate: string | null; credit: string }

export const brands: Brand[] = z.array(BrandSchema).parse(brandsRaw).sort((a, b) => a.order - b.order);
export const plans: Plan[] = z.array(PlanSchema).parse(plansRaw) as Plan[];
export const discounts: Discount[] = z.array(DiscountSchema).parse(discountsRaw);
export const benchmarks = benchmarksRaw as unknown as Benchmark[];
export const benchmarkImages = (imagesRaw as { images: BenchmarkImage[] }).images;
export const sources = sourcesRaw as { sourceUpdated: string | null; currency: string; timezone: string; brandFiles: { brandId: string; file: string }[]; kinds: { key: string; desc: string }[] };
export const priceHistory = historyRaw as { note: string; snapshots: { date: string; entries: { brandId: string; entryMonthly: number | null; entryPlan: string | null; minAnnual: number | null; minAnnualPlan: string | null }[] }[] };

/** 数据更新日期（来自资料库文件声明，不是构建时间） */
export const DATA_DATE = sources.sourceUpdated ?? '';

const brandMap = new Map(brands.map((b) => [b.id, b]));
export const getBrand = (id: string): Brand => {
  const b = brandMap.get(id);
  if (!b) throw new Error(`未知品牌 id: ${id}`);
  return b;
};
export const plansOf = (brandId: string, type?: Plan['type']) => plans.filter((p) => p.brandId === brandId && (!type || p.type === type));
export const discountOf = (brandId: string) => discounts.find((d) => d.brandId === brandId) ?? null;
export const benchmarksOf = (brandId: string) => benchmarks.filter((t) => t.brandId === brandId);
export const imagesOf = (brandId: string) => benchmarkImages.filter((i) => i.brandId === brandId);

// ---------- 实测记录类型（全站统一称呼） ----------
/** 记录类型键：站长测速里只有分地区读数、没有单节点读数的一条，单独称为“多地区测速” */
export type BenchmarkKind = Benchmark['kind'] | 'regional-speed';
export const BENCHMARK_KIND_ORDER: BenchmarkKind[] = ['latency-panel', 'speedtest', 'regional-speed', 'brand-speed', 'connectivity', 'other'];
export const BENCHMARK_KIND_LABEL: Record<BenchmarkKind, string> = { 'latency-panel': '节点延迟面板', speedtest: '单节点测速', 'regional-speed': '多地区测速', 'brand-speed': '品牌方测速', connectivity: '连通性检测', other: '其他记录' };
export const benchmarkKind = (t: Benchmark): BenchmarkKind => (t.kind === 'speedtest' && t.speed == null && t.regionSpeeds.length > 0 ? 'regional-speed' : t.kind);
export const benchmarkKindLabel = (t: Benchmark): string => BENCHMARK_KIND_LABEL[benchmarkKind(t)];

// ---------- 成立时间（全站统一口径） ----------
/** 优先取资料的“成立时间”一项；没有时再看定位描述里是否写了上线或成立年份，并注明出处。不推算、不补写。 */
export function foundedOf(b: Brand): { text: string; year: number | null; stated: boolean } {
  if (b.founded) {
    const y = /(20\d{2})/.exec(b.founded);
    return { text: b.founded, year: y ? Number(y[1]) : null, stated: true };
  }
  const m = /(20\d{2})\s*年[^，。；,;]*?(上线|成立|创立|创办)/.exec(b.positioning ?? '');
  return m ? { text: `${m[1]} 年（见于定位描述）`, year: Number(m[1]), stated: true } : { text: '资料未注明', year: null, stated: false };
}

/** 是否为限时/活动档（不作为常规入门价参与比较） */
// 注意排除“不限时”（不限时流量包是常规商品，不是限时活动）
export const isLimited = (p: { name: string; note: string | null }) => /(?<!不)限时/.test(`${p.name}${p.note ?? ''}`);

export interface OfferRow extends Offer {
  brandName: string;
  brandUrl: string;
  band: BudgetBand | null;
  limited: boolean;
  /** 优惠码判定与折后价（仅在资料明确适用且写明折扣幅度时给出） */
  discount: 'yes' | 'no' | 'unknown';
  discountedPrice: number | null;
  discountCode: string | null;
}

/** 全部可购买报价（一个套餐的每个付款周期算一条）。所有榜单、筛选器与工具的共同数据源。 */
export const offers: OfferRow[] = plans.flatMap((p) => {
  const b = getBrand(p.brandId);
  const d = discountOf(p.brandId);
  return planOffers(p).map((o) => {
    const applies = discountApplies(d, o);
    return {
      ...o, brandName: b.display, brandUrl: b.url, band: o.perMonth != null ? budgetBand(o.perMonth) : null, limited: isLimited(p),
      discount: applies, discountedPrice: applies === 'yes' && d?.rate ? applyDiscount(o.price, d.rate) : null, discountCode: d?.code ?? null,
    };
  });
});

/** 常用筛选：不含独享定制与限时档的常规报价 */
export const regularOffers = offers.filter((o) => o.type !== 'dedicated' && !o.limited);
export const offersOf = (brandId: string) => offers.filter((o) => o.brandId === brandId);
export const byBand = (band: BudgetBand) => regularOffers.filter((o) => o.band === band);

// ---------- 品牌事实（由资料文字保守归纳，用于灵活性 / 售后两项评分） ----------
export function brandFacts(b: Brand): BrandFacts {
  const ps = plansOf(b.id);
  const cycleSet = new Set<string>();
  for (const p of ps.filter((p) => p.type === 'cycle')) for (const k of Object.keys(p.prices)) cycleSet.add(k);
  // 第三方客户端以“第三方客户端”一栏为准；该栏缺失时才参考“订阅链接”一栏
  const thirdField = b.devices['第三方客户端'] ?? '';
  const subField = b.devices['订阅链接'] ?? '';
  const thirdParty: BrandFacts['thirdParty'] = thirdField
    ? /不支持|不再支持|不推荐/.test(thirdField) ? 'no' : /支持|可导入/.test(thirdField) ? 'yes' : 'unknown'
    : /提供通用订阅|支持导入/.test(subField) ? 'yes' : /不提供|不再提供|不对外发放|不推荐/.test(subField) ? 'no' : 'unknown';
  const refund = b.support['退款'] ?? '';
  const channels = (b.support['客服渠道'] ?? '').split(/[、，,]/).filter(Boolean).length;
  const hours = `${b.support['客服时间'] ?? ''}${b.support['客服渠道'] ?? ''}`;
  const pay = (b.support['付款方式'] ?? '').replace(/需联系客服|仅支持/g, '').split(/[、，,；;]/).map((s) => s.trim()).filter(Boolean).length;
  return {
    cycleKinds: cycleSet.size,
    tiers: ps.filter((p) => p.type === 'cycle' && !isLimited(p)).length,
    hasAnnualSmall: ps.some((p) => p.type === 'annual-small'),
    hasNonExpiring: ps.some((p) => p.type === 'non-expiring'),
    thirdParty,
    refund: !refund ? 'unknown' : /不支持退款|未见|未公布/.test(refund) ? 'none' : /支持不满意退款|可申请退款|提供退款/.test(refund) ? 'supported' : 'ask',
    supportChannels: channels,
    support247: /24\s*小时|7×24|全天/.test(hours) && !/24 小时内回复/.test(b.support['客服时间'] ?? ''),
    payMethods: pay,
    unlimitedDevices: /不限/.test(b.devices['设备数'] ?? ''),
  };
}

/**
 * 品牌卡片上的“资料要点”：只用结构化字段（线路、倍率、设备数、套餐档位与周期、其他套餐形态、资料所列人群）拼成统一格式，
 * 不复述价格与流量数字（卡片上已由数据单独展示），也不带“官方”“稳定”等品牌宣传语。原文定位仍在品牌页“服务定位”中展示。
 */
export function brandBrief(b: Brand): { features: string; plans: string; audience: string | null } {
  // 线路：取第一段写明的 IEPL / IPLC；第一段没写类型时注明“部分套餐为 …”
  const line = b.network.lineType ?? '';
  const parts = line.split(/[，；;,]/).map((s) => s.trim()).filter(Boolean);
  const typesIn = (s: string) => [...new Set(s.match(/IEPL|IPLC/g) ?? [])];
  const all = typesIn(line);
  const first = parts.length ? typesIn(parts[0]) : [];
  const later = all.filter((t) => !first.includes(t));
  const lineText = !line ? null
    : first.length ? `${/^全/.test(parts[0]) ? '全 ' : ''}${first.join(' / ')} 专线${later.length ? `，部分套餐为 ${later.join(' / ')}` : ''}`
    : all.length ? `专线出口（部分套餐为 ${all.join(' / ')}）`
    : /专线/.test(line) ? '专线' : null;
  // 倍率：保留适用范围（如“周期套餐”），统一写成“…全节点 1x 倍率”
  const mul = b.network.multiplier ?? '';
  const scope = /1x/i.test(mul) ? (/^(.*?)(全节点|全线|所有节点)/.exec(mul)?.[1] ?? '').trim() : null;
  const mulText = scope == null ? null : `${scope}全节点 1x 倍率`;
  const devText = /不限/.test(b.devices['设备数'] ?? '') ? '不限设备' : null;
  const features = [lineText, mulText, devText].filter(Boolean).join(' · ') || '线路与倍率资料未注明';
  // 套餐：常规档数、可选周期跨度、其他形态
  const ps = plansOf(b.id);
  const cyc = ps.filter((p) => p.type === 'cycle' && !isLimited(p));
  const keys = new Set(cyc.flatMap((p) => Object.entries(p.prices).filter(([, v]) => v != null).map(([k]) => k)));
  const used = CYCLES.filter((c) => keys.has(c.key));
  const span = used.length === 0 ? '' : used.length === 1 ? `仅${used[0].label}` : `${used[0].label}至${used[used.length - 1].label}`;
  const extra = [
    ps.some((p) => p.type === 'annual-small') ? '年付小包' : null,
    ps.some((p) => p.type === 'non-expiring') ? '不限时流量包' : null,
    ps.some((p) => p.type === 'dedicated') ? '独享定制' : null,
  ].filter(Boolean) as string[];
  const plans = `${cyc.length} 档常规套餐${span ? `（${span}）` : ''}${extra.length ? `，另有${extra.join('、')}` : ''}`;
  const aud = b.audience.slice(0, 2);
  return { features, plans, audience: aud.length ? aud.join('、') : null };
}

const scoreCache = new Map<string, ScoreResult>();
/** 品牌性价比分项得分。网络稳定性与实测表现需要多品牌同条件可比样本，目前均为 null。 */
export function scoreOf(brandId: string): ScoreResult {
  if (!scoreCache.has(brandId)) scoreCache.set(brandId, scoreBrand(plansOf(brandId), brandFacts(getBrand(brandId))));
  return scoreCache.get(brandId)!;
}

export interface BrandSummary {
  brand: Brand;
  entry: OfferRow | null; // 最低常规月付
  cheapestYear: { cost: number; name: string } | null; // 维持一年的最低实付
  minPerGB: OfferRow | null; // 常规周期报价中最低每 GB 成本
  maxMonthlyGB: number | null;
  tiers: number;
  score: ScoreResult;
  hasBenchmark: boolean;
}
export const summaries: BrandSummary[] = brands.map((brand) => {
  const os = offersOf(brand.id).filter((o) => o.type === 'cycle' && !o.limited);
  const monthly = os.filter((o) => o.cycle === 'monthly').sort((a, b) => a.price - b.price);
  const perGB = os.filter((o) => o.perGB != null).sort((a, b) => a.perGB! - b.perGB!);
  const score = scoreOf(brand.id);
  return {
    brand, entry: monthly[0] ?? null,
    cheapestYear: score.inputs.minYearly != null ? { cost: score.inputs.minYearly, name: score.inputs.minYearlyPlan! } : null,
    minPerGB: perGB[0] ?? null,
    maxMonthlyGB: os.reduce<number | null>((m, o) => (o.monthlyGB != null && (m == null || o.monthlyGB > m) ? o.monthlyGB : m), null),
    tiers: plansOf(brand.id, 'cycle').filter((p) => !isLimited(p)).length,
    score, hasBenchmark: benchmarksOf(brand.id).some((t) => !t.pending),
  };
});
export const summaryOf = (brandId: string) => summaries.find((s) => s.brand.id === brandId)!;

/** 站点真实统计（首页数据条使用，全部由数据计算得出） */
export const stats = {
  brands: brands.length,
  plans: plans.length,
  offers: offers.length,
  discounts: discounts.length,
  benchmarks: benchmarks.filter((t) => !t.pending).length,
  brandsWithBenchmark: new Set(benchmarks.filter((t) => !t.pending).map((t) => t.brandId)).size,
  minEntryMonthly: Math.min(...summaries.filter((s) => s.entry).map((s) => s.entry!.price)),
  medianEntryMonthly: (() => { const v = summaries.filter((s) => s.entry).map((s) => s.entry!.price).sort((a, b) => a - b); const m = Math.floor(v.length / 2); return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; })(),
  dataDate: DATA_DATE,
};

/** 供浏览器端工具使用的精简数据（嵌入页面 JSON，不含推广链接以外的多余字段） */
export const clientOffers = () => regularOffers.map((o) => ({ id: o.offerId, b: o.brandId, bn: o.brandName, bu: o.brandUrl, n: o.planName, t: o.type, c: o.cycle, cl: o.cycleLabel, m: o.months, p: o.price, pm: o.perMonth, mg: o.monthlyGB, tg: o.totalGB, pg: o.perGB, d: o.discount, dp: o.discountedPrice, nt: o.note }));
export type ClientOffer = ReturnType<typeof clientOffers>[number];
