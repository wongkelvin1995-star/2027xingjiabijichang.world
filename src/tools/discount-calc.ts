// 06 优惠价格计算：展示品牌资料中的优惠码条件，按资料判定是否适用并给出折后实付；另提供自由输入的折扣计算。
import { loadData, esc, $, numVal, applyDiscount, round, fmtCNY, fmtGB, fmtPct, type ClientOffer } from './shared.ts';

const empty = (msg: string): string => `<p class="result-empty">${esc(msg)}</p>`;
const stat = (label: string, value: string, sub = ''): string =>
  `<div class="stat min-w-0"><span class="stat-label">${esc(label)}</span><span class="stat-value">${esc(value)}</span>${sub ? `<span class="xs muted">${esc(sub)}</span>` : ''}</div>`;
const NOTE = '<p class="xs muted mt-3">实付金额以结算页为准；优惠码可能随时调整或失效，下单前请在结算页确认折后金额。</p>';
const STATUS: Record<string, { text: string; cls: string }> = {
  yes: { text: '资料写明适用', cls: 'tag tag-emerald' },
  no: { text: '资料写明不适用', cls: 'tag tag-warn' },
  unknown: { text: '资料未注明适用范围', cls: 'tag' },
};

export function init(root: HTMLElement): void {
  if (root.dataset.ready) return;
  root.dataset.ready = '1';
  const out = $('[data-result="plan"]', root) ?? $('[data-result]', root);
  const freeOut = $('[data-result="free"]', root);
  const brandEl = $<HTMLSelectElement>('[name="brand"]', root);
  const offerEl = $<HTMLSelectElement>('[name="offer"]', root);
  const info = $('[data-code-info]', root);
  const priceEl = $<HTMLInputElement>('[name="price"]', root);
  const rateEl = $<HTMLInputElement>('[name="rate"]', root);
  const data = loadData();
  const byId = new Map<string, ClientOffer>();

  if (data && brandEl) {
    for (const o of data.offers) byId.set(o.id, o);
    const withCode = data.brands.filter((b) => data.discounts.some((d) => d.b === b.id));
    brandEl.insertAdjacentHTML('beforeend', withCode.map((b) => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join(''));
  } else {
    if (brandEl) brandEl.disabled = true;
    if (offerEl) offerEl.disabled = true;
  }

  const fillOffers = (): void => {
    if (!offerEl || !data) return;
    const list = data.offers.filter((o) => o.b === brandEl?.value);
    offerEl.innerHTML = list.length
      ? list.map((o) => `<option value="${esc(o.id)}">${esc(`${o.n} · ${o.cl} ${fmtCNY(o.p)}${o.mg != null ? ` · ${fmtGB(o.mg)}/月` : o.tg != null ? ` · ${fmtGB(o.tg)}` : ''}`)}</option>`).join('')
      : '<option value="">请先选择品牌</option>';
    offerEl.disabled = list.length === 0;
  };

  const renderInfo = (): void => {
    if (!info) return;
    const d = data?.discounts.find((x) => x.b === brandEl?.value);
    if (!d) { info.innerHTML = ''; return; }
    const row = (label: string, value: string | null): string => `<div class="flex flex-wrap gap-x-3 gap-y-0.5 py-1"><dt class="muted small w-24 flex-none">${esc(label)}</dt><dd class="min-w-0 flex-1">${value ? esc(value) : '<span class="muted">资料未注明</span>'}</dd></div>`;
    info.innerHTML = `<dl class="callout">${row('优惠码', d.code)}${row('折扣幅度', d.text)}${row('适用范围', d.applies)}${row('不适用', d.excludes)}${row('使用限制', d.limits)}</dl>`;
  };

  const renderPlan = (): void => {
    if (!out) return;
    if (!data) { out.innerHTML = empty('本页未加载套餐数据，暂时无法按品牌查询；仍可使用下方的自由计算。'); return; }
    const d = data.discounts.find((x) => x.b === brandEl?.value);
    const o = byId.get(offerEl?.value ?? '');
    if (!d || !o) { out.innerHTML = empty('选择品牌和套餐周期后，这里会显示原价、优惠码是否适用以及折后实付金额。'); return; }
    const status = STATUS[o.d] ?? STATUS.unknown;
    let html = `<p class="mb-3"><strong>${esc(o.bn)}「${esc(o.n)}」${esc(o.cl)}</strong> <span class="${status.cls}">${esc(status.text)}</span></p>`;
    html += `<div class="result"><div class="grid gap-4 grid-cols-2 lg:grid-cols-3">`;
    html += stat('原价（实付金额）', fmtCNY(o.p), o.m != null && o.m > 1 ? `${o.cl}，一次付清` : o.cl);
    if (o.d === 'yes' && o.dp != null) {
      html += stat('折后实付', fmtCNY(o.dp, 2), `使用优惠码 ${d.code}${d.text ? `（${d.text}）` : ''}`);
      html += stat('节省金额', fmtCNY(round(o.p - o.dp, 2), 2), d.rate != null ? `约为原价的 ${fmtPct(1 - d.rate)}` : '');
    }
    html += `</div></div>`;
    if (o.d === 'yes' && o.dp != null) {
      if (o.m != null && o.m > 1) html += `<p class="small mt-3">折后折合月费 ${esc(fmtCNY(o.dp / o.m, 2))}，仍需一次付清 ${esc(fmtCNY(o.dp, 2))}。</p>`;
    } else if (d.rate == null) {
      html += `<p class="callout callout-warn small mt-3">资料只提供了优惠码，没有注明折扣幅度，无法计算折后价。可以在结算页填入优惠码查看实际金额。</p>`;
    } else if (o.d === 'no') {
      html += `<p class="callout callout-warn small mt-3">按资料中的适用与排除说明，这个套餐周期不在优惠码范围内，按原价计算。</p>`;
    } else {
      html += `<p class="callout callout-warn small mt-3">资料没有写明这个套餐是否可用优惠码，本站不擅自套用折扣。可以在结算页试填优惠码确认。</p>`;
    }
    if (d.limits) html += `<p class="small mt-2">使用限制：${esc(d.limits)}。</p>`;
    html += `<p class="xs muted mt-3">数据日期 ${esc(data.date)}</p>${NOTE}`;
    out.innerHTML = html;
  };

  const renderFree = (): void => {
    if (!freeOut) return;
    const price = numVal(priceEl);
    const rate = numVal(rateEl);
    if (price == null || rate == null) { freeOut.innerHTML = empty('填写原价和折扣后显示折后金额。折扣填“几折”的数字，例如 8 表示八折，8.5 表示八五折。'); return; }
    if (!(price > 0) || !(rate > 0) || rate > 10) { freeOut.innerHTML = empty('原价需要大于 0；折扣请填大于 0 且不超过 10 的数字（10 表示不打折）。'); return; }
    const after = applyDiscount(price, rate / 10);
    freeOut.innerHTML = `<div class="result"><div class="grid gap-4 grid-cols-2 lg:grid-cols-3">${stat('原价', fmtCNY(price))}${stat('折后实付', fmtCNY(after, 2), `按 ${rate} 折计算`)}${stat('节省金额', fmtCNY(round(price - after, 2), 2), `约为原价的 ${fmtPct(1 - rate / 10)}`)}</div></div>${NOTE}`;
  };

  brandEl?.addEventListener('change', () => { fillOffers(); renderInfo(); renderPlan(); });
  offerEl?.addEventListener('change', renderPlan);
  for (const el of [priceEl, rateEl]) el?.addEventListener('input', renderFree);
  fillOffers();
  renderInfo();
  renderPlan();
  renderFree();
}
