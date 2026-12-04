// 用户需求匹配：用途 → 月流量区间（USAGE_RATES × 公开列出的假设时长）→ 套餐类型建议 → 匹配报价。
// 这是基于已收录报价的规则匹配，不是针对个人的效果承诺；所有价格与流量取自页面内嵌数据。
import { loadData, esc, $, $$, numVal, offerTableHTML, bindShortlistButtons, estimateMonthlyGB, USAGE_RATES, fmtCNY, fmtGB, round, type ClientOffer } from './shared.ts';

const LIMIT = 8;
const empty = (msg: string): string => `<p class="result-empty">${esc(msg)}</p>`;

/** 每个“使用日”的假设时长（小时），[下限, 上限]。key 对应 USAGE_RATES。 */
interface Assumption { label: string; low: Record<string, number>; high: Record<string, number> }
const USE_ASSUMPTIONS: Record<string, Assumption> = {
  web: { label: '网页与 AI', low: { web: 1 }, high: { web: 3 } },
  video: { label: '视频', low: { v720: 1 }, high: { v1080: 2 } },
  office: { label: '办公', low: { web: 2, meeting: 0.5 }, high: { web: 4, meeting: 1.5 } },
  light: { label: '偶尔用', low: { web: 0.5 }, high: { web: 1 } },
};
const FREQ: Record<string, { label: string; days: number; text: string }> = {
  daily: { label: '每天', days: 30, text: '每月按 30 个使用日计' },
  weekly: { label: '每周几次', days: 12, text: '按每周 3 天、每月约 12 个使用日计' },
  occasional: { label: '偶尔', days: 4, text: '按每月约 4 个使用日计' },
};
const rateOf = (key: string) => USAGE_RATES.find((r) => r.key === key);
const sideText = (hours: Record<string, number>): string =>
  Object.entries(hours)
    .map(([k, h]) => {
      const r = rateOf(k);
      return r ? `${r.label} ${h} 小时（约 ${r.gbPerHour} GB/小时）` : '';
    })
    .filter(Boolean)
    .join(' + ');
const byPerGB = (a: ClientOffer, b: ClientOffer): number => (a.pg ?? Infinity) - (b.pg ?? Infinity) || a.p - b.p;
const addHours = (into: Record<string, number>, from: Record<string, number>): void => {
  for (const [k, h] of Object.entries(from)) into[k] = (into[k] ?? 0) + h;
};

export function init(root: HTMLElement): void {
  if (root.dataset.ready) return;
  root.dataset.ready = '1';
  const out = $('[data-result]', root);
  if (!out) return;
  const data = loadData();
  if (!data) {
    out.innerHTML = empty('本页未加载套餐数据，暂时无法匹配。');
    return;
  }
  const useChips = $$<HTMLButtonElement>('[data-use]', root);
  const freqChips = $$<HTMLButtonElement>('[data-freq]', root);
  const payChips = $$<HTMLButtonElement>('[data-pay]', root);
  const budgetEl = $<HTMLInputElement>('[name="budget"]', root);
  const dlEl = $<HTMLInputElement>('[name="downloadGB"]', root);
  const dlField = $('[data-download-field]', root);
  const pressed = (chips: HTMLButtonElement[]): HTMLButtonElement[] => chips.filter((c) => c.getAttribute('aria-pressed') === 'true');
  bindShortlistButtons(out);

  const render = (): void => {
    const uses = pressed(useChips).map((c) => c.dataset.use ?? '');
    const freqKey = pressed(freqChips)[0]?.dataset.freq ?? 'daily';
    const pay = pressed(payChips)[0]?.dataset.pay ?? 'monthly';
    const freq = FREQ[freqKey] ?? FREQ.daily;
    const hasDownload = uses.includes('download');
    if (dlField) dlField.hidden = !hasDownload;

    if (uses.length === 0) {
      out.innerHTML = empty('先在第 1 步选择至少一种用途，这里会给出估算的月流量区间、建议的套餐类型和匹配的已收录报价。');
      return;
    }
    const budget = numVal(budgetEl);
    if (budget != null && !(budget > 0)) {
      out.innerHTML = empty('预算需要是大于 0 的数字（单位：元/月）；不想按预算筛选时留空即可。');
      return;
    }
    const dlRaw = hasDownload ? numVal(dlEl) : 0;
    if (hasDownload && (dlRaw == null || dlRaw < 0)) {
      out.innerHTML = empty('已选择“下载”用途，请填写每月大约下载多少 GB（不能为负数）。');
      return;
    }
    const dl = dlRaw ?? 0;

    // 1) 估算月流量区间
    const lowH: Record<string, number> = {};
    const highH: Record<string, number> = {};
    const lines: string[] = [];
    for (const u of uses) {
      const a = USE_ASSUMPTIONS[u];
      if (!a) continue;
      addHours(lowH, a.low);
      addHours(highH, a.high);
      lines.push(`${a.label}：每个使用日下限按 ${sideText(a.low)}，上限按 ${sideText(a.high)}`);
    }
    if (hasDownload) lines.push(`下载：按你填写的每月 ${fmtGB(dl)} 直接计入`);
    const lo = estimateMonthlyGB(lowH, dl, freq.days);
    const hi = estimateMonthlyGB(highH, dl, freq.days);
    if (!(hi > 0)) {
      out.innerHTML = empty('按当前选择估算出的月流量为 0，请检查用途或下载量。');
      return;
    }
    const need = Math.ceil(hi);
    const needLo = Math.ceil(lo);

    // 2) 套餐类型规则
    const inBudget = (o: ClientOffer): boolean => budget == null || (o.pm != null && o.pm <= budget);
    const periodic = data.offers.filter((o) => o.pm != null && o.mg != null);
    let typeName: string;
    let reason: string;
    let pool: ClientOffer[];
    const packMode = pay === 'prepay' && freqKey === 'occasional';
    if (pay === 'monthly') {
      typeName = '周期套餐 · 月付';
      pool = periodic.filter((o) => o.t === 'cycle' && o.c === 'monthly');
      reason = freqKey === 'daily'
        ? `每天使用时，流量按月重置的周期套餐与用量节奏一致；你只想月付，所以只看月付报价，按估算上限建议每月流量不少于 ${fmtGB(need)}。`
        : `你的使用频率不高，但只想月付，所以仍从月付的周期套餐里找每月流量不少于 ${fmtGB(need)} 的档位。年付小包和不限时流量包对低频使用往往更省，但都要一次付清；愿意预付时可以改选“可以预付”再看一次。`;
    } else if (freqKey === 'daily') {
      typeName = '周期套餐（月付或长周期预付）';
      pool = periodic.filter((o) => o.t === 'cycle' || o.t === 'annual-small');
      reason = `每天使用且接受预付时，可以在同一档流量里比较月付与季付、年付的折合月费；按估算上限建议每月流量不少于 ${fmtGB(need)}。长周期需要一次付清，并承担中途不再使用的风险。`;
    } else if (freqKey === 'weekly') {
      typeName = '年付小包或小流量周期套餐';
      pool = periodic.filter((o) => o.t === 'cycle' || o.t === 'annual-small');
      reason = `每周只用几次，月流量需求通常不高。接受预付时，可以优先看每月流量不少于 ${fmtGB(need)} 的年付小包，再与同流量的周期套餐比较折合月费。`;
    } else {
      typeName = '不限时流量包，其次是年付小包';
      pool = periodic.filter((o) => o.t === 'annual-small');
      reason = '偶尔使用时，按月重置的流量很容易用不完。不限时流量包买断一份总流量、不按月清零，更贴合低频用量；年付小包则是每月一小份流量、按年一次付清。两者都需要预付。';
    }

    let threshold = need;
    let rows = pool.filter((o) => (o.mg as number) >= threshold && inBudget(o)).sort(byPerGB);
    let relaxed = false;
    if (rows.length === 0 && needLo < need) {
      threshold = needLo;
      rows = pool.filter((o) => (o.mg as number) >= threshold && inBudget(o)).sort(byPerGB);
      relaxed = rows.length > 0;
    }

    // 3) 输出
    let html = `<div class="result"><p><strong>估算月流量：约 ${esc(fmtGB(lo))} – ${esc(fmtGB(hi))}</strong>（${esc(freq.label)}使用，${esc(freq.text)}）</p>
<details class="small mt-2"><summary class="cursor-pointer text-navy font-medium min-h-[44px] flex items-center">查看换算假设</summary><ul class="list-disc pl-5 mt-1 space-y-1">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}<li>${esc(`月流量 = 各用途每个使用日的小时数 × 每小时流量 × ${freq.days} 个使用日，再加上下载量`)}</li><li>每小时流量为常见码率的近似值，实际会随平台、清晰度和个人习惯变化；更细的估算可使用<a href="/knowledge/traffic/">流量需求估算</a>。</li></ul></details></div>`;
    html += `<div class="mt-4"><p><strong>建议的套餐类型：${esc(typeName)}</strong></p><p class="small mt-1">${esc(reason)}</p></div>`;

    if (packMode) {
      const cap = budget != null ? round(budget * 12, 2) : null;
      const packs = data.offers.filter((o) => o.t === 'non-expiring' && o.tg != null && o.tg >= need && (cap == null || o.p <= cap)).sort(byPerGB);
      html += '<h4 class="!text-[16px] mt-4">不限时流量包</h4>';
      if (packs.length > 0) {
        const top = packs.slice(0, LIMIT);
        html += `<p class="small mt-1">共 ${packs.length} 个流量包的总流量不少于 ${esc(fmtGB(need))}${cap != null ? `，且一次性售价不高于 ${esc(fmtCNY(cap))}` : ''}${packs.length > top.length ? `，下表列出每GB成本较低的 ${top.length} 个` : ''}，按每GB成本从低到高排序。</p><div class="mt-2">${offerTableHTML(top, { shortlist: true })}</div>`;
        html += `<p class="callout callout-warn small mt-2">流量包没有购买周期，因此没有“月费”，也不折算月费。${cap != null ? `这里用“售价不超过 12 个月预算合计 ${esc(fmtCNY(cap))}”作为筛选上限，只是一个筛选口径。` : '未填写预算，所以没有按售价筛选。'}“不限时”是否等同于长期有效、账号长期不登录是否保留，请以各品牌条款为准。</p>`;
      } else {
        html += empty(`没有找到总流量不少于 ${fmtGB(need)}${cap != null ? `、售价不高于 ${fmtCNY(cap)}` : ''} 的已收录流量包。可以提高预算或减少用途后再试。`);
      }
      html += '<h4 class="!text-[16px] mt-4">年付小包</h4>';
    }

    const cond = `每月流量不少于 ${fmtGB(threshold)}${budget != null ? `、折合月费不超过 ${fmtCNY(budget)}` : ''}`;
    if (rows.length > 0) {
      const top = rows.slice(0, LIMIT);
      const cheapest = [...rows].sort((a, b) => (a.pm as number) - (b.pm as number) || a.p - b.p)[0];
      html += `<p class="small mt-3">${relaxed ? `按估算上限 ${esc(fmtGB(need))} 没有匹配的报价，下面改按估算下限筛选。` : ''}共 ${rows.length} 条报价符合：${esc(cond)}。${rows.length > top.length ? `下表显示前 ${top.length} 条，` : ''}按每GB成本从低到高排序。</p>`;
      html += `<div class="mt-2">${offerTableHTML(top, { shortlist: true })}</div>`;
      html += `<p class="small mt-2">符合条件的报价中折合月费最低的是 ${esc(cheapest.bn)}「${esc(cheapest.n)}」${esc(cheapest.cl)}：实付 ${esc(fmtCNY(cheapest.p))}，折合月费 ${esc(fmtCNY(cheapest.pm, 2))}，每月 ${esc(fmtGB(cheapest.mg))}。</p>`;
      if (budget == null) html += '<p class="small muted mt-2">未填写预算时，按每GB成本排序会偏向大流量档位；填写预算可以把结果收窄到你愿意支付的范围。</p>';
      if (top.some((o) => (o.m ?? 1) > 1)) html += '<p class="callout callout-warn small mt-2">表中长周期报价的“折合月费”是把整笔费用平摊到每个月的换算值，购买时需要一次付清“实付金额”。</p>';
    } else {
      const fallback = pool.filter((o) => (o.mg as number) >= needLo).sort((a, b) => (a.pm as number) - (b.pm as number))[0];
      html += `<div class="result-empty mt-3"><p>在「${esc(typeName)}」范围内，没有找到${esc(cond)}的已收录报价。</p>${fallback ? `<p class="mt-2">不考虑预算时，每月流量不少于 ${esc(fmtGB(needLo))} 的报价里折合月费最低的是 ${esc(fallback.bn)}「${esc(fallback.n)}」${esc(fallback.cl)}：实付 ${esc(fmtCNY(fallback.p))}，折合月费 ${esc(fmtCNY(fallback.pm, 2))}，每月 ${esc(fmtGB(fallback.mg))}。</p>` : ''}${pay === 'monthly' ? '<p class="mt-2">也可以改选“可以预付”再看一次，但预付需要一次付清整笔费用。</p>' : ''}</div>`;
    }

    html += `<div class="mt-4"><p><strong>下单前请核对这三项条款</strong></p><ol class="small list-decimal pl-5 mt-1 space-y-1">
<li>流量重置：流量按自然月还是按购买日重置，未用完是否清零，节点是否有倍率。见<a href="/knowledge/traffic-rules/">流量使用与重置规则</a>。</li>
<li>设备数：同时在线的设备数量有没有上限，是否允许多人共用。见<a href="/knowledge/device-limits/">设备与账户限制</a>。</li>
<li>退款：是否支持退款、条件和时限是什么，长周期预付尤其要先看清。见<a href="/knowledge/refund/">退款与消费风险</a>。</li>
</ol></div>`;
    html += `<p class="xs muted mt-3">数据日期 ${esc(data.date)} · 仅统计常规套餐，不含独享定制与限时档 · 本结果是按上述规则对已收录报价做的筛选，不代表适合每个人，也不构成对实际使用效果的承诺 · 实付金额以品牌结算页为准</p>`;
    out.innerHTML = html;
  };

  const single = (chips: HTMLButtonElement[]): void =>
    chips.forEach((chip) =>
      chip.addEventListener('click', () => {
        chips.forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
        render();
      }),
    );
  useChips.forEach((chip) =>
    chip.addEventListener('click', () => {
      chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true'));
      render();
    }),
  );
  single(freqChips);
  single(payChips);
  root.addEventListener('input', render);
  $('[data-run]', root)?.addEventListener('click', render);
  render();
}
