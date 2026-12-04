// 真实网络质量比较：对组件内嵌的实测记录（id="va-benchmarks"）做筛选与排列。
// 只展示已取得的读数。不同时段 / 来源 / 环境的读数不能排名（CLAUDE.md 第 6 条），
// 因此只按测试日期或品牌排列，不提供按延迟、速度数值高低的排序。
import { esc, $, $$ } from './shared.ts';

interface RegionLatency { region: string; avgMs: number | null; nodes: number; responded: number }
interface RegionSpeed { region: string; nodes: number | null; down: number | null; up: number | null; latency: number | null; median: boolean }
interface Rec {
  id: string; brandId: string; brandName: string; brandUrl: string; kind: string; sourceType: string;
  date: string | null; dateEnd: string | null; time: string | null; period: string | null;
  avgMs: number | null; minMs: number | null; maxMs: number | null; responseRate: number | null; nodes: number | null;
  regions: RegionLatency[]; down: number | null; up: number | null; latency: number | null; jitter: number | null; regionSpeeds: RegionSpeed[];
}
interface Payload { date: string; kinds: { key: string; label: string }[]; records: Rec[] }
/** 一条记录在当前地区条件下展示的读数（只用于展示，不参与排列） */
interface View { rec: Rec; msText: string; downText: string; upText: string }

const empty = (msg: string): string => `<p class="result-empty">${esc(msg)}</p>`;
const DASH = '<span class="muted">—</span>';
const DETAIL = '<span class="muted">分地区，见记录</span>';

function loadRecords(root: HTMLElement): Payload | null {
  const el = root.querySelector('#va-benchmarks') ?? document.getElementById('va-benchmarks');
  if (!el?.textContent) return null;
  try { return JSON.parse(el.textContent) as Payload; } catch { return null; }
}

function view(rec: Rec, region: string): View | null {
  const v: View = { rec, msText: DASH, downText: DASH, upText: DASH };
  const hasRegionData = rec.regions.length > 0 || rec.regionSpeeds.length > 0;
  if (region) {
    const rl = rec.regions.find((r) => r.region === region);
    const rs = rec.regionSpeeds.find((r) => r.region === region);
    if (!rl && !rs) return null;
    if (rl) {
      v.msText = rl.avgMs != null ? `<span class="num">${esc(rl.avgMs)} ms</span><span class="xs muted">（${esc(region)}平均，${esc(rl.responded)}/${esc(rl.nodes)} 个节点响应）</span>` : `<span class="muted">${esc(region)}节点当次超时</span>`;
    }
    if (rs) {
      const tag = rs.median ? '中位数' : '';
      if (!rl && rs.latency != null) v.msText = `<span class="num">${esc(rs.latency)} ms</span><span class="xs muted">（${esc(region)}${rs.median ? ' TLS 延迟中位数' : '节点'}）</span>`;
      if (rs.down != null) v.downText = `<span class="num">${esc(rs.down)} Mbps</span>${tag ? `<span class="xs muted">（${tag}）</span>` : ''}`;
      if (rs.up != null) v.upText = `<span class="num">${esc(rs.up)} Mbps</span>`;
    }
    return v;
  }
  if (rec.avgMs != null) {
    v.msText = `<span class="num">${esc(rec.avgMs)} ms</span><span class="xs muted">（${rec.nodes != null ? `${esc(rec.nodes)} 个节点平均，不含超时` : '平均'}${rec.responseRate != null ? `；当次响应率 ${esc(rec.responseRate)}%` : ''}）</span>`;
  } else if (rec.latency != null) {
    v.msText = `<span class="num">${esc(rec.latency)} ms</span><span class="xs muted">（单节点${rec.jitter != null ? `，抖动 ${esc(rec.jitter)} ms` : ''}）</span>`;
  } else if (hasRegionData) v.msText = DETAIL;
  if (rec.down != null) v.downText = `<span class="num">${esc(rec.down)} Mbps</span>`;
  else if (rec.regionSpeeds.some((r) => r.down != null)) v.downText = DETAIL;
  if (rec.up != null) v.upText = `<span class="num">${esc(rec.up)} Mbps</span>`;
  else if (rec.regionSpeeds.some((r) => r.up != null)) v.upText = DETAIL;
  return v;
}

export function init(root: HTMLElement): void {
  if (root.dataset.ready) return;
  root.dataset.ready = '1';
  const out = $('[data-result]', root);
  if (!out) return;
  const data = loadRecords(root);
  if (!data) {
    out.innerHTML = empty('本页未加载实测记录数据，暂时无法筛选。');
    return;
  }
  if (data.records.length === 0) {
    out.innerHTML = empty('目前还没有已取得的实测记录。');
    return;
  }
  const brandSel = $<HTMLSelectElement>('[name="brand"]', root);
  const regionSel = $<HTMLSelectElement>('[name="region"]', root);
  const sortSel = $<HTMLSelectElement>('[name="sort"]', root);
  const kindChips = $$<HTMLButtonElement>('[data-kind]', root);
  const sourceChips = $$<HTMLButtonElement>('[data-source]', root);
  const kindLabel = new Map(data.kinds.map((k) => [k.key, k.label]));
  const active = (chips: HTMLButtonElement[], key: 'kind' | 'source'): string => chips.find((c) => c.getAttribute('aria-pressed') === 'true')?.dataset[key] ?? '';

  const SORT_TEXT: Record<string, string> = { date: '测试日期从新到旧', 'date-asc': '测试日期从旧到新', brand: '品牌分组（组内按测试日期从新到旧）' };
  // 日期未注明的记录在两种日期排列里都放在最后
  const newestFirst = (a: View, b: View): number => (b.rec.date ?? '').localeCompare(a.rec.date ?? '') || a.rec.id.localeCompare(b.rec.id);
  const oldestFirst = (a: View, b: View): number => (a.rec.date ?? '9999').localeCompare(b.rec.date ?? '9999') || a.rec.id.localeCompare(b.rec.id);
  const byBrand = (a: View, b: View): number => a.rec.brandName.localeCompare(b.rec.brandName, 'zh-CN') || newestFirst(a, b);

  const render = (): void => {
    const brand = brandSel?.value ?? '';
    const region = regionSel?.value ?? '';
    const sort = sortSel?.value ?? 'date';
    const kind = active(kindChips, 'kind');
    const source = active(sourceChips, 'source');
    const views = data.records
      .filter((r) => (!brand || r.brandId === brand) && (!kind || r.kind === kind) && (!source || r.sourceType === source))
      .map((r) => view(r, region))
      .filter((v): v is View => v != null);
    if (views.length === 0) {
      out.innerHTML = empty(`没有符合当前筛选条件的实测记录${region ? `（已限定含“${region}”读数的记录）` : ''}。可以放宽品牌、类型、来源或地区条件；没有记录的品牌不会用估计值填充。`);
      return;
    }
    views.sort(sort === 'date-asc' ? oldestFirst : sort === 'brand' ? byBrand : newestFirst);
    const rows = views
      .map((v) => {
        const r = v.rec;
        const dateText = r.date ? (r.dateEnd ? `${r.date} 至 ${r.dateEnd} 之间` : r.date) : '日期未注明';
        const srcTag = r.sourceType === '品牌方提供' ? 'tag-gold' : 'tag-emerald';
        return `<tr><td class="lead" data-label="品牌"><a href="${esc(r.brandUrl)}">${esc(r.brandName)}</a></td><td data-label="记录类型">${esc(kindLabel.get(r.kind) ?? '其他记录')}</td><td data-label="来源"><span class="tag ${srcTag}">${esc(r.sourceType)}</span></td><td data-label="日期与时段"><span class="num">${esc(dateText)}${r.time ? ` ${esc(r.time)}` : ''}</span>${r.period ? `<span class="xs muted block">${esc(r.period)}</span>` : ''}</td><td class="n" data-label="延迟">${v.msText}</td><td class="n" data-label="下载">${v.downText}</td><td class="n" data-label="上传">${v.upText}</td><td data-label="详情"><a href="${esc(r.brandUrl)}#${esc(r.id)}">查看记录</a></td></tr>`;
      })
      .join('');
    out.innerHTML = `<p class="small mb-2">共 <strong>${views.length}</strong> 条记录${region ? `，均含“${esc(region)}”读数` : ''}；当前按${esc(SORT_TEXT[sort] ?? SORT_TEXT.date)}排列。</p>
<table class="dtable"><caption>实测记录一览（顺序仅用于浏览，不是名次）</caption><thead><tr><th scope="col">品牌</th><th scope="col">记录类型</th><th scope="col">来源</th><th scope="col">日期与时段</th><th scope="col" class="n">延迟</th><th scope="col" class="n">下载</th><th scope="col" class="n">上传</th><th scope="col">详情</th></tr></thead><tbody>${rows}</tbody></table>
<p class="xs muted mt-3">数据日期 ${esc(data.date)} · 记录保留各自的测试日期与时段 · 品牌方提供的读数未经本站独立复核 · 没有实测记录的品牌不在表中</p>`;
  };

  const single = (chips: HTMLButtonElement[]): void =>
    chips.forEach((chip) =>
      chip.addEventListener('click', () => {
        chips.forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
        render();
      }),
    );
  single(kindChips);
  single(sourceChips);
  [brandSel, regionSel, sortSel].forEach((el) => el?.addEventListener('change', render));
  render();
}
