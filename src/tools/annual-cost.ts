// 03 年度使用成本计算：同一套餐连续使用 12 个月，在各购买周期下的合计支出与相对月付的节省。
import { loadData, esc, $, $$, numVal, CYCLES, monthlyEquivalent, costPerGB, savingVsMonthly, fmtCNY, fmtGB, fmtPerGB, fmtPct } from './shared.ts';

const YEAR_MONTHS = 12;
const WITHIN_YEAR = CYCLES.filter((c) => c.months <= YEAR_MONTHS);
const BEYOND_YEAR = CYCLES.filter((c) => c.months > YEAR_MONTHS);
const empty = (msg: string): string => `<p class="result-empty">${esc(msg)}</p>`;

interface PlanEntry { id: string; brandId: string; name: string; gb: number | null; prices: Record<string, number> }

function tableHTML(prices: Record<string, number>, gb: number | null, missing: string, heading: string, footer: string): string {
  const monthly = prices.monthly ?? null;
  let best: { label: string; total: number } | null = null;
  const body = WITHIN_YEAR.map((c) => {
    const price = prices[c.key];
    if (price == null) {
      return `<tr><td class="lead" data-label="购买周期">${esc(c.label)}</td><td class="n" data-label="单次实付"><span class="muted">${esc(missing)}</span></td><td class="n" data-label="12 个月购买次数">—</td><td class="n" data-label="12 个月合计">—</td><td class="n" data-label="相比连续月付">—</td><td class="n" data-label="每GB成本">—</td></tr>`;
    }
    const times = YEAR_MONTHS / c.months;
    const total = price * times;
    if (!best || total < best.total) best = { label: c.label, total };
    let diff = '<span class="muted">基准</span>';
    if (c.key !== 'monthly') {
      if (monthly == null) diff = '<span class="muted">无月付价可比</span>';
      else {
        const s = savingVsMonthly(monthly, total, YEAR_MONTHS);
        diff = s.saved > 0 ? `省 ${esc(fmtCNY(s.saved))}（${esc(fmtPct(s.ratio))}）` : s.saved < 0 ? `多付 ${esc(fmtCNY(-s.saved))}` : '持平';
      }
    }
    const perGB = gb != null && gb > 0 ? costPerGB(total, gb * YEAR_MONTHS) : null;
    return `<tr><td class="lead" data-label="购买周期">${esc(c.label)}</td><td class="n" data-label="单次实付"><span class="price">${esc(fmtCNY(price))}</span></td><td class="n" data-label="12 个月购买次数">${times} 次</td><td class="n" data-label="12 个月合计"><span class="price">${esc(fmtCNY(total))}</span></td><td class="n" data-label="相比连续月付">${diff}</td><td class="n" data-label="每GB成本">${esc(fmtPerGB(perGB))}</td></tr>`;
  }).join('');
  let html = `<p class="mb-3">${heading}</p><table class="dtable"><thead><tr><th scope="col">购买周期</th><th scope="col" class="n">单次实付</th><th scope="col" class="n">12 个月购买次数</th><th scope="col" class="n">12 个月合计</th><th scope="col" class="n">相比连续月付</th><th scope="col" class="n">每GB成本</th></tr></thead><tbody>${body}</tbody></table>`;
  const top = best as { label: string; total: number } | null;
  if (top) html += `<p class="result mt-3">按连续使用 12 个月计算，合计支出最低的购买方式是<strong>${esc(top.label)}</strong>，共 ${esc(fmtCNY(top.total))}${gb != null && gb > 0 ? `，期间可用流量合计 ${esc(fmtGB(gb * YEAR_MONTHS))}` : ''}。</p>`;
  const longer = BEYOND_YEAR.filter((c) => prices[c.key] != null).map((c) => `${c.label}需一次付清 ${fmtCNY(prices[c.key])}，折合每 12 个月 ${fmtCNY(monthlyEquivalent(prices[c.key] as number, c.months) * YEAR_MONTHS, 2)}`);
  if (longer.length > 0) html += `<p class="small mt-3">该套餐另有超过一年的周期：${esc(longer.join('；'))}。周期越长，一次预付越多，中途停用的损失也越大。</p>`;
  html += `<p class="callout callout-warn small mt-3">季付、半年付、年付都要在购买时一次付清当期费用。中途不再使用时能否退款、如何折算，以各品牌的退款规则为准，本工具不做假设。</p>`;
  html += `<p class="xs muted mt-3">${footer}</p>`;
  return html;
}

export function init(root: HTMLElement): void {
  if (root.dataset.ready) return;
  root.dataset.ready = '1';
  const out = $('[data-result]', root);
  if (!out) return;
  const chips = $$<HTMLButtonElement>('[data-mode]', root);
  const panels = $$('[data-panel]', root);
  const brandEl = $<HTMLSelectElement>('[name="brand"]', root);
  const planEl = $<HTMLSelectElement>('[name="plan"]', root);
  const data = loadData();
  let mode = chips.find((c) => c.getAttribute('aria-pressed') === 'true')?.dataset.mode ?? 'plan';

  // 把报价按套餐归并：offerId = `${planId}-${cycle}`
  const plans = new Map<string, PlanEntry>();
  if (data) {
    for (const o of data.offers) {
      if (o.m == null) continue;
      const id = o.id.slice(0, o.id.length - o.c.length - 1);
      let p = plans.get(id);
      if (!p) { p = { id, brandId: o.b, name: o.n, gb: o.mg, prices: {} }; plans.set(id, p); }
      p.prices[o.c] = o.p;
    }
    if (brandEl) {
      const withPlans = data.brands.filter((b) => [...plans.values()].some((p) => p.brandId === b.id));
      brandEl.insertAdjacentHTML('beforeend', withPlans.map((b) => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join(''));
    }
  } else {
    if (brandEl) brandEl.disabled = true;
    if (planEl) planEl.disabled = true;
  }

  const fillPlans = (): void => {
    if (!planEl) return;
    const list = [...plans.values()].filter((p) => p.brandId === brandEl?.value);
    planEl.innerHTML = list.length
      ? list.map((p) => `<option value="${esc(p.id)}">${esc(`${p.name}${p.gb != null ? ` · ${fmtGB(p.gb)}/月` : ''}`)}</option>`).join('')
      : '<option value="">请先选择品牌</option>';
    planEl.disabled = list.length === 0;
  };

  const render = (): void => {
    if (mode === 'plan') {
      if (!data) { out.innerHTML = empty('本页未加载套餐数据，可切换到“自定义输入”手动填写价格。'); return; }
      const plan = plans.get(planEl?.value ?? '');
      if (!plan) { out.innerHTML = empty('选择品牌和套餐后，这里会列出连续使用 12 个月时各购买周期的合计支出。'); return; }
      const brand = data.brands.find((b) => b.id === plan.brandId);
      out.innerHTML = tableHTML(
        plan.prices,
        plan.gb,
        '资料未提供',
        `<strong>${esc(brand?.name ?? '')}「${esc(plan.name)}」</strong>${plan.gb != null ? `，每月 ${esc(fmtGB(plan.gb))}` : ''}，连续使用 12 个月：`,
        `数据日期 ${esc(data.date)} · “资料未提供”表示品牌资料中没有这一周期的价格 · 实付金额以品牌结算页为准`,
      );
      return;
    }
    const prices: Record<string, number> = {};
    let invalid = false;
    for (const c of WITHIN_YEAR) {
      const v = numVal($<HTMLInputElement>(`[name="${c.key}"]`, root));
      if (v == null) continue;
      if (!(v > 0)) invalid = true; else prices[c.key] = v;
    }
    const gb = numVal($<HTMLInputElement>('[name="gb"]', root));
    if (invalid || (gb != null && !(gb > 0))) { out.innerHTML = empty('价格和流量需要是大于 0 的数字，没有的周期留空即可。'); return; }
    if (Object.keys(prices).length === 0) { out.innerHTML = empty('至少填写一个周期的价格（例如月付价和年付价），这里会算出 12 个月的合计支出。'); return; }
    out.innerHTML = tableHTML(prices, gb, '未填写', '按你填写的价格，连续使用 12 个月：', '自定义输入的结果只反映你填写的数字 · 实付金额以品牌结算页为准');
  };

  const setMode = (next: string): void => {
    mode = next;
    chips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.mode === mode)));
    panels.forEach((p) => { p.hidden = p.dataset.panel !== mode; });
    render();
  };
  chips.forEach((chip) => chip.addEventListener('click', () => setMode(chip.dataset.mode ?? 'plan')));
  brandEl?.addEventListener('change', () => { fillPlans(); render(); });
  planEl?.addEventListener('change', render);
  root.addEventListener('input', (ev) => { if (ev.target !== brandEl) render(); });
  fillPlans();
  setMode(mode);
}
