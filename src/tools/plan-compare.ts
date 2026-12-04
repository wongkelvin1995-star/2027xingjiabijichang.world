// 多套餐比较：最多 4 栏并排比较已收录报价。所有数值直接取自页面内嵌数据，不做估算。
import { loadData, esc, $, $$, bindShortlistButtons, getShortlist, fmtCNY, fmtGB, fmtPerGB, TYPE_LABEL, type ClientOffer } from './shared.ts';

const MIN_SLOTS = 1;
const empty = (msg: string): string => `<p class="result-empty">${esc(msg)}</p>`;
const GRID: Record<number, string> = { 1: 'md:grid-cols-1', 2: 'md:grid-cols-2', 3: 'md:grid-cols-3', 4: 'md:grid-cols-2 lg:grid-cols-4' };

const trafficText = (o: ClientOffer): string => {
  if (o.mg != null) return `每月 ${fmtGB(o.mg)}${o.tg != null && o.m != null && o.m > 1 ? `，周期内合计 ${fmtGB(o.tg)}` : ''}`;
  if (o.tg != null) return `总量 ${fmtGB(o.tg)}（不按月重置）`;
  return '资料未注明';
};

export function init(root: HTMLElement): void {
  if (root.dataset.ready) return;
  root.dataset.ready = '1';
  const out = $('[data-result]', root);
  if (!out) return;
  const data = loadData();
  if (!data) {
    out.innerHTML = empty('本页未加载套餐数据，暂时无法比较。');
    return;
  }
  const slots = $$<HTMLFieldSetElement>('[data-slot]', root);
  const addBtn = $<HTMLButtonElement>('[data-add]', root);
  const hint = $('[data-slot-hint]', root);
  const byId = new Map(data.offers.map((o) => [o.id, o]));
  const codeOf = new Map(data.discounts.map((d) => [d.b, d.code]));
  bindShortlistButtons(out);

  const visible = (): HTMLFieldSetElement[] => slots.filter((s) => !s.hidden);

  const fillOffers = (slot: HTMLFieldSetElement): void => {
    const brandSel = $<HTMLSelectElement>('[data-brand]', slot);
    const offerSel = $<HTMLSelectElement>('[data-offer]', slot);
    if (!brandSel || !offerSel) return;
    const list = data.offers.filter((o) => o.b === brandSel.value);
    if (!brandSel.value || list.length === 0) {
      offerSel.innerHTML = `<option value="">${brandSel.value ? '该品牌暂无已收录的常规报价' : '先选择品牌'}</option>`;
      offerSel.disabled = true;
      return;
    }
    offerSel.disabled = false;
    offerSel.innerHTML =
      '<option value="">请选择套餐</option>' +
      list.map((o) => `<option value="${esc(o.id)}">${esc(`${o.n} · ${o.cl} · 实付 ${fmtCNY(o.p)}`)}</option>`).join('');
  };

  const syncButtons = (): void => {
    const n = visible().length;
    if (addBtn) addBtn.disabled = n >= slots.length;
    slots.forEach((s) => {
      const rm = $<HTMLButtonElement>('[data-remove]', s);
      if (rm) rm.disabled = n <= MIN_SLOTS;
    });
    if (hint) hint.textContent = n >= slots.length ? `已达到 ${slots.length} 栏上限` : `当前 ${n} 栏，最多 ${slots.length} 栏`;
  };

  const chosen = (): ClientOffer[] => {
    const rows: ClientOffer[] = [];
    for (const s of visible()) {
      const o = byId.get($<HTMLSelectElement>('[data-offer]', s)?.value ?? '');
      if (o) rows.push(o);
    }
    return rows;
  };

  const discountText = (o: ClientOffer): string => {
    const code = codeOf.get(o.b);
    if (o.d === 'yes' && o.dp != null) return `<span class="price">${esc(fmtCNY(o.dp))}</span>${code ? `<span class="xs muted">（优惠码 ${esc(code)}）</span>` : ''}`;
    if (o.d === 'no') return '<span class="muted">不适用</span>';
    return '<span class="muted">未注明</span>';
  };

  const render = (): void => {
    const rows = chosen();
    if (rows.length === 0) {
      out.innerHTML = empty('至少在两栏中各选一条报价后，这里会并排列出实付金额、折合月费、流量与每GB成本。');
      return;
    }
    const minPrice = Math.min(...rows.map((o) => o.p));
    const pgs = rows.map((o) => o.pg).filter((v): v is number => v != null);
    const minPg = pgs.length ? Math.min(...pgs) : null;
    const multi = rows.length > 1;
    const saved = new Set(getShortlist());
    const low = '<span class="tag tag-emerald">本组最低</span>';
    const row = (label: string, value: string): string =>
      `<div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-line py-2"><dt class="xs muted">${esc(label)}</dt><dd class="min-w-0 text-right">${value}</dd></div>`;

    const cards = rows
      .map((o) => {
        const on = saved.has(o.id);
        return `<article class="min-w-0 rounded-lg border border-line bg-white p-3">
<h4 class="!text-[16px]"><a href="${esc(o.bu)}">${esc(o.bn)}</a></h4>
<p class="small">${esc(o.n)} <span class="tag">${esc(TYPE_LABEL[o.t] ?? o.t)}</span></p>
<dl class="mt-2 small">
${row('购买周期', esc(o.cl))}
${row('实付金额', `<span class="price">${esc(fmtCNY(o.p))}</span>${multi && o.p === minPrice ? ` ${low}` : ''}`)}
${row('折合月费', o.pm != null ? `${esc(fmtCNY(o.pm, 2))}/月` : '<span class="muted">无周期，不折算</span>')}
${row('流量', esc(trafficText(o)))}
${row('每GB成本', o.pg != null ? `<span class="num">${esc(fmtPerGB(o.pg))}</span>${multi && minPg != null && o.pg === minPg ? ` ${low}` : ''}` : '<span class="muted">无法计算</span>')}
${row('用码后实付', discountText(o))}
${row('备注', o.nt ? esc(o.nt) : '<span class="muted">资料未注明</span>')}
</dl>
<button type="button" class="btn btn-ghost btn-sm mt-3 min-h-[44px]" data-shortlist="${esc(o.id)}" aria-pressed="${on}">${on ? '已收藏' : '收藏'}</button>
</article>`;
      })
      .join('');

    let html = '';
    if (!multi) html += '<p class="small muted mb-3">已选 1 条报价。再选一条，就会标出本组中实付金额与每GB成本较低的一栏。</p>';
    html += `<div class="grid gap-3 ${GRID[rows.length] ?? 'md:grid-cols-2'}">${cards}</div>`;
    const notes: string[] = [];
    if (rows.some((o) => (o.m ?? 1) > 1)) notes.push('长周期报价需要一次付清“实付金额”，折合月费只是平摊后的换算值，并非按月扣款。');
    if (rows.some((o) => o.pm == null)) notes.push('不限时流量包没有购买周期，因此没有折合月费；它的每GB成本按“售价 ÷ 总流量”计算，与按月重置的套餐不是同一种口径。');
    if (multi && new Set(rows.map((o) => o.c)).size > 1) notes.push('所选报价的购买周期不同，直接比较实付金额时请留意各自覆盖的时长。');
    if (notes.length) html += `<ul class="callout callout-warn small mt-3 list-disc pl-8 space-y-1">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`;
    html += `<p class="xs muted mt-3">数据日期 ${esc(data.date)} · “本组最低”只在你选中的报价之间比较 · 用码后实付仅在资料写明适用范围与折扣幅度时给出 · 实付金额以品牌结算页为准</p>`;
    out.innerHTML = html;
  };

  slots.forEach((slot) => {
    $<HTMLSelectElement>('[data-brand]', slot)?.addEventListener('change', () => {
      fillOffers(slot);
      render();
    });
    $<HTMLSelectElement>('[data-offer]', slot)?.addEventListener('change', render);
    $<HTMLButtonElement>('[data-remove]', slot)?.addEventListener('click', () => {
      if (visible().length <= MIN_SLOTS) return;
      const brandSel = $<HTMLSelectElement>('[data-brand]', slot);
      if (brandSel) brandSel.value = '';
      fillOffers(slot);
      slot.hidden = true;
      syncButtons();
      render();
      addBtn?.focus();
    });
    fillOffers(slot);
  });
  addBtn?.addEventListener('click', () => {
    const next = slots.find((s) => s.hidden);
    if (!next) return;
    next.hidden = false;
    syncButtons();
    $<HTMLSelectElement>('[data-brand]', next)?.focus();
  });
  syncButtons();
  render();
}
