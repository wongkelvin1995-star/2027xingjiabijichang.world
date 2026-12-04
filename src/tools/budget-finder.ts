// 01 预算智能匹配：按“折合月费不超过预算”筛选已收录报价。所有数值来自页面内嵌数据，不做任何估算。
import { loadData, esc, $, $$, numVal, offerTableHTML, bindShortlistButtons, BUDGET_BANDS, budgetBand, fmtCNY, fmtGB, type ClientOffer } from './shared.ts';

const LIMIT = 12;
const PACK_LIMIT = 3;
const empty = (msg: string): string => `<p class="result-empty">${esc(msg)}</p>`;
/** 每GB成本从低到高，其次折合月费从低到高 */
const byValue = (a: ClientOffer, b: ClientOffer): number => {
  const pg = (a.pg ?? Infinity) - (b.pg ?? Infinity);
  if (Number.isFinite(pg) && pg !== 0) return pg;
  return (a.pm ?? Infinity) - (b.pm ?? Infinity) || a.p - b.p;
};
const describe = (o: ClientOffer): string => `${o.bn}「${o.n}」${o.cl}，实付 ${fmtCNY(o.p)}，折合月费 ${fmtCNY(o.pm, 2)}${o.mg != null ? `，每月 ${fmtGB(o.mg)}` : ''}`;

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
  const budgetEl = $<HTMLInputElement>('[name="budget"]', root);
  const minEl = $<HTMLInputElement>('[name="minGB"]', root);
  const chips = $$<HTMLButtonElement>('[data-cycle]', root);
  const compact = root.dataset.compact === '1';
  let mode = chips.find((c) => c.getAttribute('aria-pressed') === 'true')?.dataset.cycle ?? 'any';
  bindShortlistButtons(out);

  const render = (): void => {
    const budget = numVal(budgetEl);
    const minRaw = numVal(minEl);
    if (budget == null) {
      out.innerHTML = empty('填写每月预算后，这里会列出折合月费不超过预算的已收录套餐。');
      return;
    }
    if (!(budget > 0)) {
      out.innerHTML = empty('预算需要是大于 0 的数字（单位：元/月）。');
      return;
    }
    if (minRaw != null && minRaw < 0) {
      out.innerHTML = empty('每月流量下限不能为负数，不限流量时留空即可。');
      return;
    }
    const minGB = minRaw != null && minRaw > 0 ? minRaw : null;
    const pool = data.offers.filter((o) => o.pm != null && (mode === 'any' || o.c === 'monthly'));
    const enoughGB = (o: ClientOffer): boolean => minGB == null || (o.mg != null && o.mg >= minGB);
    const rows = pool.filter((o) => (o.pm as number) <= budget && enoughGB(o)).sort(byValue);
    const band = BUDGET_BANDS.find((b) => b.key === budgetBand(budget));
    const modeText = mode === 'any' ? '月付与长周期预付都计入' : '只看月付';
    const cond = `折合月费不超过 ${fmtCNY(budget)}${minGB != null ? `、每月流量不少于 ${fmtGB(minGB)}` : ''}（${modeText}）`;
    const bandHTML = band ? `<p class="small">这个预算属于「<a href="${esc(band.url)}">${esc(band.label)}</a>」档。</p>` : '';

    if (rows.length === 0) {
      const withGB = pool.filter(enoughGB).sort((a, b) => (a.pm as number) - (b.pm as number));
      const any = [...pool].sort((a, b) => (a.pm as number) - (b.pm as number));
      let ref = '';
      if (withGB[0]) ref = `同样条件下，已收录套餐中折合月费最低的是：${describe(withGB[0])}。`;
      else if (any[0]) ref = `当前付款方式下没有每月流量达到 ${fmtGB(minGB)} 的套餐；不限流量时折合月费最低的是：${describe(any[0])}。`;
      out.innerHTML = `<div class="result-empty"><p>没有找到${esc(cond)}的已收录套餐。</p>${ref ? `<p class="mt-2">${esc(ref)}</p>` : ''}${mode === 'monthly' ? '<p class="mt-2">可以改选“接受长周期预付”再看一次，但长周期需要一次付清整笔费用。</p>' : ''}</div>${bandHTML}<p class="xs muted mt-2">数据日期 ${esc(data.date)}</p>`;
      return;
    }

    const shown = rows.slice(0, LIMIT);
    const hasLong = shown.some((o) => (o.m ?? 1) > 1);
    let html = `<p><strong>共 ${rows.length} 条报价</strong>符合：${esc(cond)}。${rows.length > shown.length ? `下表显示前 ${shown.length} 条，` : ''}按每GB成本从低到高排序，相同时按折合月费排序。</p>${bandHTML}`;
    html += `<div class="mt-3">${offerTableHTML(shown, { shortlist: true })}</div>`;
    if (mode === 'any') {
      html += `<p class="callout callout-warn small mt-3">${hasLong ? '表中季付、半年付、年付等长周期的' : '长周期报价的'}“折合月费”只是把整笔费用平摊到每个月的换算值，购买时要一次付清“实付金额”一栏的全部费用，并不是按月扣款。</p>`;
    }
    if (!compact) {
      const packs = data.offers.filter((o) => o.t === 'non-expiring' && o.p <= budget).sort(byValue);
      if (packs.length > 0) {
        const top = packs.slice(0, PACK_LIMIT);
        html += `<div class="mt-4"><p class="small">另有 ${packs.length} 个不限时流量包的一次性售价不高于 ${esc(fmtCNY(budget))}。流量包没有购买周期，不计入上表，也不折算月费${packs.length > top.length ? `；以下列出每GB成本较低的 ${top.length} 个` : ''}：</p><div class="mt-2">${offerTableHTML(top, { shortlist: true })}</div></div>`;
      }
    }
    html += `<p class="xs muted mt-3">数据日期 ${esc(data.date)} · 仅统计常规套餐，不含独享定制与限时档 · 实付金额以品牌结算页为准</p>`;
    out.innerHTML = html;
  };

  chips.forEach((chip) =>
    chip.addEventListener('click', () => {
      mode = chip.dataset.cycle ?? 'any';
      chips.forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
      render();
    }),
  );
  root.addEventListener('input', render);
  $('[data-run]', root)?.addEventListener('click', render);
  render();
}
