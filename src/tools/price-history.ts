// 历史价格查询：读取组件内嵌的价格快照（id="va-price-history"），按品牌列出各快照。
// 只展示真实保存过的快照；不足两个快照时不计算变化，不画趋势。
import { esc, $, fmtCNY, round } from './shared.ts';

interface Entry { brandId: string; entryMonthly: number | null; entryPlan: string | null; minAnnual: number | null; minAnnualPlan: string | null }
interface Snapshot { date: string; entries: Entry[] }
interface Payload { snapshots: Snapshot[]; brands: { id: string; name: string; url: string }[] }

const empty = (msg: string): string => `<p class="result-empty">${esc(msg)}</p>`;

function load(root: HTMLElement): Payload | null {
  const el = root.querySelector('#va-price-history') ?? document.getElementById('va-price-history');
  if (!el?.textContent) return null;
  try { return JSON.parse(el.textContent) as Payload; } catch { return null; }
}

const priceCell = (price: number | null, plan: string | null): string =>
  price != null ? `<span class="price">${esc(fmtCNY(price))}</span>${plan ? `<span class="xs muted">（${esc(plan)}）</span>` : ''}` : '<span class="muted">该快照未记录</span>';

/** 相邻两个快照之间的差额描述；任一侧缺失时不比较 */
const changeText = (prev: number | null, cur: number | null): string => {
  if (prev == null || cur == null) return '无法比较';
  const diff = round(cur - prev, 2);
  if (diff === 0) return '与上一快照相同';
  return diff > 0 ? `比上一快照高 ${fmtCNY(diff)}` : `比上一快照低 ${fmtCNY(-diff)}`;
};

export function init(root: HTMLElement): void {
  if (root.dataset.ready) return;
  root.dataset.ready = '1';
  const out = $('[data-result]', root);
  if (!out) return;
  const data = load(root);
  if (!data) {
    out.innerHTML = empty('本页未加载价格快照数据，暂时无法查询。');
    return;
  }
  const sel = $<HTMLSelectElement>('[name="brand"]', root);
  const snapshots = [...data.snapshots].sort((a, b) => a.date.localeCompare(b.date));

  const render = (): void => {
    const id = sel?.value ?? '';
    if (!id) {
      out.innerHTML = empty('选择品牌后，这里会列出该品牌已保存的全部价格快照。');
      return;
    }
    const brand = data.brands.find((b) => b.id === id);
    const list = snapshots
      .map((s) => ({ date: s.date, e: s.entries.find((x) => x.brandId === id) ?? null }))
      .filter((x): x is { date: string; e: Entry } => x.e != null);
    if (!brand || list.length === 0) {
      out.innerHTML = empty('档案中还没有这个品牌的价格快照。本站不会回填或推算过去的价格。');
      return;
    }
    const multi = list.length >= 2;
    const rows = list
      .map((x, i) => {
        const prev = i > 0 ? list[i - 1].e : null;
        const change = multi
          ? `<td data-label="与上一快照相比">${prev ? `入门月付：${esc(changeText(prev.entryMonthly, x.e.entryMonthly))}；年付最低实付：${esc(changeText(prev.minAnnual, x.e.minAnnual))}` : '<span class="muted">首个快照，无更早记录</span>'}</td>`
          : '';
        return `<tr><td class="lead num" data-label="快照日期">${esc(x.date)}</td><td class="n" data-label="入门月付">${priceCell(x.e.entryMonthly, x.e.entryPlan)}</td><td class="n" data-label="年付最低实付">${priceCell(x.e.minAnnual, x.e.minAnnualPlan)}</td>${change}</tr>`;
      })
      .join('');
    let html = `<table class="dtable"><caption><a href="${esc(brand.url)}">${esc(brand.name)}</a> 的价格快照，按日期从早到晚</caption><thead><tr><th scope="col">快照日期</th><th scope="col" class="n">入门月付</th><th scope="col" class="n">年付最低实付</th>${multi ? '<th scope="col">与上一快照相比</th>' : ''}</tr></thead><tbody>${rows}</tbody></table>`;
    if (!multi) {
      html += `<p class="result-empty mt-3">目前只有 ${list.length} 个快照，无法显示变化。等下一次资料导入并保存新快照后，这里才会出现两次记录之间的差额；在此之前不存在可供比较的历史价格。</p>`;
    } else {
      html += '<p class="callout small mt-3">差额只是相邻两个快照日期当天记录值的相减结果。两个日期之间价格是否有过其他变动，档案无从得知；入门套餐本身更换时，前后也未必是同一档流量，请对照括号里的套餐名。</p>';
    }
    html += '<p class="xs muted mt-3">入门月付 = 常规周期套餐中最低的月付价；年付最低实付 = 常规年付与年付小包中最低的一次性实付（需一次付清）；均不含限时档与独享定制。</p>';
    out.innerHTML = html;
  };

  sel?.addEventListener('change', render);
  render();
}
