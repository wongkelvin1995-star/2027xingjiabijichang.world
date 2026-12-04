// 12 月付与年付比较：12 个月月付合计、年付节省、回本月数，以及按预计使用月数给出的结论。
import { loadData, esc, $, numVal, savingVsMonthly, breakEvenMonths, monthlyEquivalent, fmtCNY, fmtGB, fmtPct } from './shared.ts';

const YEAR_MONTHS = 12;
const empty = (msg: string): string => `<p class="result-empty">${esc(msg)}</p>`;
const stat = (label: string, value: string, sub = ''): string =>
  `<div class="stat min-w-0"><span class="stat-label">${esc(label)}</span><span class="stat-value">${esc(value)}</span>${sub ? `<span class="xs muted">${esc(sub)}</span>` : ''}</div>`;

interface Pair { id: string; brandId: string; name: string; gb: number | null; monthly?: number; annual?: number }

export function init(root: HTMLElement): void {
  if (root.dataset.ready) return;
  root.dataset.ready = '1';
  const out = $('[data-result]', root);
  if (!out) return;
  const monthlyEl = $<HTMLInputElement>('[name="monthly"]', root);
  const annualEl = $<HTMLInputElement>('[name="annual"]', root);
  const usedEl = $<HTMLInputElement>('[name="monthsUsed"]', root);
  const presetEl = $<HTMLSelectElement>('[name="preset"]', root);
  const presetNote = $('[data-preset-note]', root);
  const data = loadData();
  const pairs = new Map<string, Pair>();

  if (presetEl) {
    if (data) {
      for (const o of data.offers) {
        if (o.c !== 'monthly' && o.c !== 'annual') continue;
        const id = o.id.slice(0, o.id.length - o.c.length - 1);
        let p = pairs.get(id);
        if (!p) { p = { id, brandId: o.b, name: o.n, gb: o.mg }; pairs.set(id, p); }
        p[o.c] = o.p;
      }
      for (const [id, p] of pairs) if (p.monthly == null || p.annual == null) pairs.delete(id);
      const list = [...pairs.values()];
      const groups = data.brands.map((b) => ({ b, items: list.filter((p) => p.brandId === b.id) })).filter((g) => g.items.length > 0);
      presetEl.insertAdjacentHTML(
        'beforeend',
        groups.map((g) => `<optgroup label="${esc(g.b.name)}">${g.items.map((p) => `<option value="${esc(p.id)}">${esc(`${p.name}${p.gb != null ? ` · ${fmtGB(p.gb)}/月` : ''} · 月付 ${fmtCNY(p.monthly)} / 年付 ${fmtCNY(p.annual)}`)}</option>`).join('')}</optgroup>`).join(''),
      );
      if (presetNote) presetNote.textContent = `共 ${list.length} 个已收录套餐同时有月付价和年付价，数据日期 ${data.date}。`;
    } else {
      presetEl.disabled = true;
      if (presetNote) presetNote.textContent = '本页未加载套餐数据，仍可手动填写价格比较。';
    }
  }

  const render = (): void => {
    const monthly = numVal(monthlyEl);
    const annual = numVal(annualEl);
    const used = numVal(usedEl);
    if (monthly == null || annual == null) {
      out.innerHTML = empty('填写同一套餐的月付价和年付价后显示比较结果；也可以从上方选择已收录套餐自动填入。');
      return;
    }
    if (!(monthly > 0) || !(annual > 0)) {
      out.innerHTML = empty('月付价和年付价都需要大于 0。');
      return;
    }
    if (used == null || !Number.isInteger(used) || used < 1 || used > YEAR_MONTHS) {
      out.innerHTML = empty('预计实际使用月数请填 1 到 12 之间的整数。');
      return;
    }
    const full = savingVsMonthly(monthly, annual, YEAR_MONTHS);
    const even = breakEvenMonths(monthly, annual);
    const forUsed = savingVsMonthly(monthly, annual, used);
    let html = `<div class="result"><div class="grid gap-4 grid-cols-2 lg:grid-cols-4">`;
    html += stat('12 个月月付合计', fmtCNY(monthly * YEAR_MONTHS), `月付 ${fmtCNY(monthly)} × 12`);
    html += stat('年付折合月费', fmtCNY(monthlyEquivalent(annual, YEAR_MONTHS), 2), `需一次付清 ${fmtCNY(annual)}`);
    html += stat(full.saved >= 0 ? '用满一年年付节省' : '用满一年年付多付', fmtCNY(Math.abs(full.saved)), full.saved >= 0 ? `相当于月付合计的 ${fmtPct(full.ratio)}` : '年付价高于 12 次月付');
    html += stat('年付回本月数', even != null ? `${even} 个月` : '—', even != null ? '用满这么多个月后年付不再吃亏' : '一年内无法回本');
    html += `</div></div>`;

    let verdict: string;
    if (even == null) {
      verdict = `年付价高于 12 次月付的合计，按这组价格，一年之内年付都不比月付省钱。`;
    } else if (forUsed.saved < 0) {
      verdict = `如果只用 ${used} 个月，月付合计 ${fmtCNY(monthly * used)}，比年付少花 ${fmtCNY(-forUsed.saved)}；要用满 ${even} 个月年付才开始划算。`;
    } else if (forUsed.saved === 0) {
      verdict = `如果用 ${used} 个月，月付合计与年付价相同（${fmtCNY(annual)}），两种付法花费持平；再多用就是年付更省。`;
    } else {
      verdict = `如果用 ${used} 个月，月付合计 ${fmtCNY(monthly * used)}，年付比它少花 ${fmtCNY(forUsed.saved)}；年付在用满 ${even} 个月时回本。`;
    }
    html += `<p class="callout ${forUsed.saved > 0 && even != null ? 'callout-ok' : 'callout-warn'} mt-3">${esc(verdict)}</p>`;
    html += `<p class="small muted mt-3">这里只比较金额。年付要一次付清，期间如果品牌调整线路、你的需求变化或想更换服务，能否退款以各品牌规则为准；首次购买建议先用月付确认是否合用。</p>`;
    html += `<p class="xs muted mt-2">实付金额以品牌结算页为准${data ? ` · 已收录套餐数据日期 ${esc(data.date)}` : ''}</p>`;
    out.innerHTML = html;
  };

  presetEl?.addEventListener('change', () => {
    const p = pairs.get(presetEl.value);
    if (p && monthlyEl && annualEl) {
      monthlyEl.value = String(p.monthly);
      annualEl.value = String(p.annual);
    }
    render();
  });
  for (const el of [monthlyEl, annualEl]) el?.addEventListener('input', () => { if (presetEl) presetEl.value = ''; });
  root.addEventListener('input', render);
  render();
}
