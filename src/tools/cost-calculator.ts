// 02 每GB流量成本计算：折合月费、名义每GB成本、按实际用量的每GB成本与未用流量金额。公式全部来自 pricing.ts。
import { loadData, esc, $, numVal, monthlyEquivalent, costPerGB, effectiveCostPerGB, wastedCost, fmtCNY, fmtGB, fmtPerGB, fmtPct, round, type ClientOffer } from './shared.ts';

const empty = (msg: string): string => `<p class="result-empty">${esc(msg)}</p>`;
const stat = (label: string, value: string, sub = ''): string =>
  `<div class="stat min-w-0"><span class="stat-label">${esc(label)}</span><span class="stat-value">${esc(value)}</span>${sub ? `<span class="xs muted">${esc(sub)}</span>` : ''}</div>`;

export function init(root: HTMLElement): void {
  if (root.dataset.ready) return;
  root.dataset.ready = '1';
  const out = $('[data-result]', root);
  if (!out) return;
  const priceEl = $<HTMLInputElement>('[name="price"]', root);
  const monthsEl = $<HTMLInputElement>('[name="months"]', root);
  const gbEl = $<HTMLInputElement>('[name="gb"]', root);
  const usedEl = $<HTMLInputElement>('[name="used"]', root);
  const presetEl = $<HTMLSelectElement>('[name="preset"]', root);
  const presetNote = $('[data-preset-note]', root);
  const data = loadData();
  const byId = new Map<string, ClientOffer>();

  if (presetEl) {
    if (data) {
      const list = data.offers.filter((o) => o.m != null && o.mg != null);
      for (const o of list) byId.set(o.id, o);
      const groups = data.brands.map((b) => ({ b, items: list.filter((o) => o.b === b.id) })).filter((g) => g.items.length > 0);
      presetEl.insertAdjacentHTML(
        'beforeend',
        groups.map((g) => `<optgroup label="${esc(g.b.name)}">${g.items.map((o) => `<option value="${esc(o.id)}">${esc(`${o.n} · ${o.cl} ${fmtCNY(o.p)} · ${fmtGB(o.mg)}/月`)}</option>`).join('')}</optgroup>`).join(''),
      );
      if (presetNote) presetNote.textContent = `可选 ${list.length} 条已收录报价，数据日期 ${data.date}。`;
    } else {
      presetEl.disabled = true;
      if (presetNote) presetNote.textContent = '本页未加载套餐数据，仍可手动填写数字计算。';
    }
  }

  const render = (): void => {
    const price = numVal(priceEl);
    const months = numVal(monthsEl);
    const gb = numVal(gbEl);
    const used = numVal(usedEl);
    if (price == null || gb == null) {
      out.innerHTML = empty('填写实付金额和每月流量后显示计算结果；也可以从上方已收录套餐中选一条自动填入。');
      return;
    }
    if (months == null) {
      out.innerHTML = empty('请填写周期月数：月付填 1，季付填 3，年付填 12。');
      return;
    }
    if (!(price > 0) || !(gb > 0) || !(months >= 1) || !Number.isInteger(months)) {
      out.innerHTML = empty('实付金额和每月流量需要大于 0，周期月数需要是不小于 1 的整数。');
      return;
    }
    if (used != null && used < 0) {
      out.innerHTML = empty('每月实际使用量不能为负数；不清楚用量可以留空。');
      return;
    }
    const perMonth = monthlyEquivalent(price, months);
    const totalGB = round(gb * months, 1);
    const nominal = costPerGB(price, totalGB);
    let html = `<div class="result"><div class="grid gap-4 grid-cols-2 lg:grid-cols-3">`;
    html += stat('折合月费', `${fmtCNY(perMonth, 2)}`, months > 1 ? `需一次付清 ${fmtCNY(price)}（${months} 个月）` : '月付，实付即月费');
    html += stat('名义每GB成本', fmtPerGB(nominal), `按周期总流量 ${fmtGB(totalGB)} 全部用完计算`);
    if (used != null) {
      const eff = effectiveCostPerGB(perMonth, gb, used);
      const waste = wastedCost(perMonth, gb, used);
      const util = Math.min(used, gb) / gb;
      html += stat('实际每GB成本', eff != null ? fmtPerGB(eff) : '—', eff != null ? `按每月实际使用 ${fmtGB(round(Math.min(used, gb), 1))} 计算` : '用量为 0 时无法计算');
      html += stat('每月未用流量对应金额', fmtCNY(waste, 2), '按名义单价折算，未用流量不会退款');
      html += stat('使用率', fmtPct(util), `每月 ${fmtGB(gb)} 中用掉的比例`);
    }
    html += `</div></div>`;
    if (used == null) html += `<p class="small muted mt-3">再填写“每月实际使用”，可以看到按真实用量计算的每GB成本，以及没用完的流量对应多少钱。</p>`;
    else if (used > gb) html += `<p class="callout callout-warn small mt-3">填写的用量超过了套餐每月流量，这里按用完 ${esc(fmtGB(gb))} 计算。超出的部分需要另购流量或换更大的档位，费用不在本结果内。</p>`;
    html += `<p class="xs muted mt-3">计算口径：折合月费 = 实付金额 ÷ 周期月数；每GB成本 = 实付金额 ÷ 周期总流量。实付金额以品牌结算页为准。</p>`;
    out.innerHTML = html;
  };

  presetEl?.addEventListener('change', () => {
    const o = byId.get(presetEl.value);
    if (o && priceEl && monthsEl && gbEl) {
      priceEl.value = String(o.p);
      monthsEl.value = String(o.m);
      gbEl.value = String(o.mg);
    }
    render();
  });
  // 手动改动价格、周期或流量后，结果不再对应所选套餐，清空选择以免误读
  for (const el of [priceEl, monthsEl, gbEl]) el?.addEventListener('input', () => { if (presetEl) presetEl.value = ''; });
  root.addEventListener('input', render);
  $('[data-reset]', root)?.addEventListener('click', () => {
    if (priceEl) priceEl.value = '';
    if (monthsEl) monthsEl.value = '1';
    if (gbEl) gbEl.value = '';
    if (usedEl) usedEl.value = '';
    if (presetEl) presetEl.value = '';
    render();
  });
  render();
}
