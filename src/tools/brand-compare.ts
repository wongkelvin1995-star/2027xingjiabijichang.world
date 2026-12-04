// 多品牌比较：2–4 个品牌并排比较。价格行由页面内嵌的常规报价计算，条款行原样引用资料文字。
import { loadData, esc, $, $$, fmtCNY, fmtGB, fmtPerGB, type ClientOffer, type ClientBrand } from './shared.ts';

const empty = (msg: string): string => `<p class="result-empty">${esc(msg)}</p>`;
const NA = '<span class="muted">资料未注明</span>';
const minBy = <T>(list: T[], key: (x: T) => number | null): T | null => {
  let best: T | null = null;
  let bestV = Infinity;
  for (const x of list) {
    const v = key(x);
    if (v != null && v < bestV) { best = x; bestV = v; }
  }
  return best;
};

interface Row { label: string; cell: (b: ClientBrand) => string }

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
  const MAX = Number(root.dataset.max) || 4;
  const MIN = Number(root.dataset.min) || 2;
  const chips = $$<HTMLButtonElement>('[data-brand]', root);
  const msg = $('[data-msg]', root);
  const selected: string[] = [];
  const offersOf = (id: string): ClientOffer[] => data.offers.filter((o) => o.b === id);

  const rows: Row[] = [
    { label: '入门月付', cell: (b) => {
      const o = minBy(offersOf(b.id).filter((x) => x.t === 'cycle' && x.c === 'monthly'), (x) => x.p);
      return o ? `<span class="price">${esc(fmtCNY(o.p))}</span><span class="xs muted">（${esc(o.n)}）</span>` : NA;
    } },
    { label: '该档流量', cell: (b) => {
      const o = minBy(offersOf(b.id).filter((x) => x.t === 'cycle' && x.c === 'monthly'), (x) => x.p);
      return o && o.mg != null ? `${esc(fmtGB(o.mg))}/月` : NA;
    } },
    { label: '最低每GB成本', cell: (b) => {
      const o = minBy(offersOf(b.id).filter((x) => x.t === 'cycle'), (x) => x.pg);
      return o && o.pg != null ? `<span class="num">${esc(fmtPerGB(o.pg))}</span><span class="xs muted">（${esc(o.n)} · ${esc(o.cl)}）</span>` : NA;
    } },
    { label: '年付最低实付', cell: (b) => {
      const o = minBy(offersOf(b.id).filter((x) => x.c === 'annual' && (x.t === 'cycle' || x.t === 'annual-small')), (x) => x.p);
      return o ? `<span class="price">${esc(fmtCNY(o.p))}</span><span class="xs muted">（${esc(o.n)}${o.mg != null ? ` · ${esc(fmtGB(o.mg))}/月` : ''}）</span>` : '<span class="muted">未收录年付报价</span>';
    } },
    { label: '不限时流量包', cell: (b) => {
      const packs = offersOf(b.id).filter((x) => x.t === 'non-expiring');
      const o = minBy(packs, (x) => x.p);
      return o ? `有，${packs.length} 个<span class="xs muted">（售价最低的一个 ${esc(fmtCNY(o.p))}${o.tg != null ? ` / ${esc(fmtGB(o.tg))}` : ''}）</span>` : '<span class="muted">未收录</span>';
    } },
    { label: '节点数', cell: (b) => (b.nodes != null ? `<span class="num">${esc(b.nodes)}${b.np ? '+' : ''}</span>` : NA) },
    { label: '协议', cell: (b) => (b.protocol ? esc(b.protocol) : NA) },
    { label: '线路', cell: (b) => (b.line ? esc(b.line) : NA) },
    { label: '设备数', cell: (b) => (b.devices ? esc(b.devices) : NA) },
    { label: '退款说明', cell: (b) => (b.refund ? esc(b.refund) : NA) },
    { label: '第三方客户端', cell: (b) => (b.thirdParty ? esc(b.thirdParty) : NA) },
  ];

  const say = (text: string): void => { if (msg) msg.textContent = text; };

  const render = (): void => {
    chips.forEach((c) => c.setAttribute('aria-pressed', String(selected.includes(c.dataset.brand ?? ''))));
    const picked = selected.map((id) => data.brands.find((b) => b.id === id)).filter((b): b is ClientBrand => Boolean(b));
    if (picked.length < MIN) {
      out.innerHTML = empty(picked.length === 0 ? `请至少选择 ${MIN} 个品牌，这里会并排列出它们的价格与资料条款。` : `已选 ${picked.length} 个品牌，再选 ${MIN - picked.length} 个即可开始比较。`);
      return;
    }
    // 桌面：属性为行、品牌为列；移动端：每个品牌一张卡片
    const table = `<table class="dtable hidden md:table"><caption>按选择顺序排列 · 数据日期 ${esc(data.date)}</caption><thead><tr><th scope="col">项目</th>${picked.map((b) => `<th scope="col">${esc(b.name)}</th>`).join('')}</tr></thead><tbody>${rows
      .map((r) => `<tr><th scope="row" class="!bg-navy-50 !text-navy">${esc(r.label)}</th>${picked.map((b) => `<td data-label="${esc(b.name)}">${r.cell(b)}</td>`).join('')}</tr>`)
      .join('')}<tr><th scope="row" class="!bg-navy-50 !text-navy">详情</th>${picked.map((b) => `<td data-label="${esc(b.name)}"><a href="${esc(b.url)}">查看${esc(b.name)}资料页</a></td>`).join('')}</tr></tbody></table>`;
    const cards = `<div class="grid gap-3 md:hidden">${picked
      .map((b) => `<article class="min-w-0 rounded-lg border border-line bg-white p-3"><h4 class="!text-[16px]"><a href="${esc(b.url)}">${esc(b.name)}</a></h4><dl class="mt-2 small">${rows
        .map((r) => `<div class="border-t border-line py-2"><dt class="xs muted">${esc(r.label)}</dt><dd class="min-w-0">${r.cell(b)}</dd></div>`)
        .join('')}</dl></article>`)
      .join('')}</div>`;
    out.innerHTML = `${table}${cards}<p class="xs muted mt-3">数据日期 ${esc(data.date)} · 入门月付与最低每GB成本只统计常规周期套餐（不含限时档与独享定制）· 年付最低实付含年付小包，需一次付清 · 条款各行为资料原文，购买前请以品牌页面为准</p>`;
  };

  chips.forEach((chip) =>
    chip.addEventListener('click', () => {
      const id = chip.dataset.brand ?? '';
      const i = selected.indexOf(id);
      if (i >= 0) {
        selected.splice(i, 1);
        say('');
      } else if (selected.length >= MAX) {
        say(`最多同时比较 ${MAX} 个品牌，请先取消一个已选品牌。`);
        return;
      } else {
        selected.push(id);
        say(selected.length >= MAX ? `已选满 ${MAX} 个品牌。` : '');
      }
      render();
    }),
  );
  $('[data-clear]', root)?.addEventListener('click', () => {
    selected.length = 0;
    say('');
    render();
  });
  render();
}
