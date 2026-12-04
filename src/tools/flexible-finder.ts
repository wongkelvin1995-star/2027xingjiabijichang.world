// 灵活套餐筛选：按类型 / 购买周期 / 流量范围 / 预算带组合筛选全部常规报价。数值全部来自页面内嵌数据。
import { loadData, esc, $, $$, offerTableHTML, bindShortlistButtons, budgetBand, type ClientOffer } from './shared.ts';

const PAGE = 20;
const empty = (msg: string): string => `<p class="result-empty">${esc(msg)}</p>`;
const SORTS: Record<string, { text: string; key: (o: ClientOffer) => number | null }> = {
  price: { text: '实付金额从低到高', key: (o) => o.p },
  perMonth: { text: '折合月费从低到高', key: (o) => o.pm },
  perGB: { text: '每GB成本从低到高', key: (o) => o.pg },
};

export function init(root: HTMLElement): void {
  if (root.dataset.ready) return;
  root.dataset.ready = '1';
  const out = $('[data-result]', root);
  if (!out) return;
  const moreWrap = $('[data-more-wrap]', root);
  const data = loadData();
  if (!data) {
    out.innerHTML = empty('本页未加载套餐数据，暂时无法筛选。');
    return;
  }
  const chips = $$<HTMLButtonElement>('[data-group]', root);
  const sortSel = $<HTMLSelectElement>('[name="sort"]', root);
  const activeChip = (group: string): HTMLButtonElement | undefined => chips.find((c) => c.dataset.group === group && c.getAttribute('aria-pressed') === 'true');
  let shown = PAGE;
  bindShortlistButtons(out);

  const render = (): void => {
    const type = activeChip('type')?.dataset.value ?? '';
    const cycle = activeChip('cycle')?.dataset.value ?? '';
    const band = activeChip('band')?.dataset.value ?? '';
    const rangeChip = activeChip('range');
    const hasRange = Boolean(rangeChip?.dataset.value);
    const min = rangeChip?.dataset.min ? Number(rangeChip.dataset.min) : null;
    const max = rangeChip?.dataset.max ? Number(rangeChip.dataset.max) : null;
    const incMin = rangeChip?.dataset.incMin === '1';
    const excMax = rangeChip?.dataset.excMax === '1';
    const inRange = (o: ClientOffer): boolean => {
      if (!hasRange) return true;
      const g = o.mg ?? o.tg; // 周期类按每月流量，不限时流量包按总流量
      if (g == null) return false;
      if (min != null && (incMin ? g < min : g <= min)) return false;
      if (max != null && (excMax ? g >= max : g > max)) return false;
      return true;
    };
    const sort = SORTS[sortSel?.value ?? 'price'] ?? SORTS.price;
    const rows = data.offers
      .filter((o) => (!type || o.t === type) && (!cycle || o.c === cycle) && inRange(o) && (!band || (o.pm != null && budgetBand(o.pm) === band)))
      .sort((a, b) => {
        const va = sort.key(a);
        const vb = sort.key(b);
        if (va == null || vb == null) return va == null ? (vb == null ? a.p - b.p : 1) : -1;
        return va - vb || a.p - b.p;
      });

    if (rows.length === 0) {
      const hints: string[] = [];
      if (band && (type === 'non-expiring' || cycle === 'once')) hints.push('不限时流量包没有折合月费，无法归入任何预算带，请把预算带改回“不限”。');
      if (type === 'non-expiring' && cycle && cycle !== 'once') hints.push('不限时流量包只有“一次性”这一种购买方式。');
      if (type === 'annual-small' && cycle && cycle !== 'annual') hints.push('年付小包通常只有年付这一种周期。');
      out.innerHTML = `<div class="result-empty"><p>没有符合当前条件组合的已收录报价。</p>${hints.map((h) => `<p class="mt-2">${esc(h)}</p>`).join('')}<p class="mt-2">可以放宽其中一组条件，或点“重置条件”重新开始。</p></div>`;
      if (moreWrap) moreWrap.hidden = true;
      return;
    }
    const list = rows.slice(0, shown);
    const noGroup = sort === SORTS.perMonth && rows.some((o) => o.pm == null);
    let html = `<p>共 <strong>${rows.length}</strong> 条报价符合条件，当前显示 ${list.length} 条，按${esc(sort.text)}排序${noGroup ? '（没有折合月费的不限时流量包排在后面）' : ''}。</p>`;
    html += `<div class="mt-3">${offerTableHTML(list, { shortlist: true })}</div>`;
    if (list.some((o) => (o.m ?? 1) > 1)) html += '<p class="callout callout-warn small mt-3">季付及更长周期的“折合月费”是平摊后的换算值，购买时需要一次付清“实付金额”。</p>';
    html += `<p class="xs muted mt-3">数据日期 ${esc(data.date)} · 仅统计常规套餐，不含独享定制与限时档 · 实付金额以品牌结算页为准</p>`;
    out.innerHTML = html;
    if (moreWrap) moreWrap.hidden = rows.length <= shown;
  };

  chips.forEach((chip) =>
    chip.addEventListener('click', () => {
      chips.filter((c) => c.dataset.group === chip.dataset.group).forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
      shown = PAGE;
      render();
    }),
  );
  sortSel?.addEventListener('change', () => {
    shown = PAGE;
    render();
  });
  $('[data-more]', root)?.addEventListener('click', () => {
    shown += PAGE;
    render();
  });
  $('[data-reset]', root)?.addEventListener('click', () => {
    chips.forEach((c) => c.setAttribute('aria-pressed', String(!c.dataset.value)));
    if (sortSel) sortSel.value = 'price';
    shown = PAGE;
    render();
  });
  render();
}
