// 15 Smart Data Search：全站品牌、套餐与页面搜索。索引为构建时生成的静态 JSON，首次打开搜索框时才加载。
interface Entry { t: 'page' | 'brand' | 'plan' | 'faq' | 'article'; title: string; url: string; text: string; meta?: string }
const TYPE_LABEL: Record<Entry['t'], string> = { page: '页面', brand: '品牌', plan: '套餐', faq: '问答', article: '文章' };
let index: Entry[] | null = null;
let loading: Promise<Entry[]> | null = null;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '');

export function searchEntries(entries: Entry[], q: string, limit = 30): Entry[] {
  const terms = q.toLowerCase().split(/\s+/).map(norm).filter(Boolean);
  if (!terms.length) return [];
  const scored: { e: Entry; s: number }[] = [];
  for (const e of entries) {
    const title = norm(e.title);
    const body = norm(`${e.text} ${e.meta ?? ''}`);
    let s = 0;
    let ok = true;
    for (const t of terms) {
      if (title.includes(t)) s += title === t ? 12 : 6;
      else if (body.includes(t)) s += 2;
      else { ok = false; break; }
    }
    if (!ok) continue;
    if (e.t === 'brand') s += 3;
    if (e.t === 'page') s += 1;
    scored.push({ e, s });
  }
  return scored.sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.e);
}

async function load(): Promise<Entry[]> {
  if (index) return index;
  loading ??= fetch('/search-index.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((d: Entry[]) => (index = d));
  return loading;
}

export function initSearch(): void {
  const dialog = document.getElementById('site-search') as HTMLDialogElement | null;
  const input = document.getElementById('site-search-input') as HTMLInputElement | null;
  const box = document.getElementById('site-search-results');
  if (!dialog || !input || !box) return;
  const hint = box.innerHTML;

  const render = async () => {
    const q = input.value.trim();
    if (!q) { box.innerHTML = hint; return; }
    let entries: Entry[];
    try { entries = await load(); } catch { box.innerHTML = '<p class="callout callout-warn">搜索索引加载失败，请检查网络后重试。</p>'; return; }
    if (input.value.trim() !== q) return;
    const res = searchEntries(entries, q);
    if (!res.length) { box.innerHTML = `<p class="result-empty">没有找到与“${esc(q)}”相关的品牌、套餐或页面。可以换成品牌名、流量（如 300GB）或周期（如 年付）再试。</p>`; return; }
    box.innerHTML = `<p class="xs muted px-2 pb-2">共 ${res.length} 条结果</p><ul>${res.map((e) => `<li><a href="${esc(e.url)}" class="block rounded-lg px-3 py-2.5 no-underline hover:bg-mist hover:no-underline"><span class="tag mr-2">${TYPE_LABEL[e.t]}</span><span class="font-semibold text-navy">${esc(e.title)}</span>${e.meta ? `<span class="block xs muted mt-1">${esc(e.meta)}</span>` : ''}</a></li>`).join('')}</ul>`;
  };

  let timer: number | undefined;
  input.addEventListener('input', () => { window.clearTimeout(timer); timer = window.setTimeout(render, 120); });
  document.querySelectorAll('[data-search-open]').forEach((b) => b.addEventListener('click', () => { dialog.showModal(); input.focus(); void load().catch(() => {}); }));
  document.querySelectorAll('[data-search-close]').forEach((b) => b.addEventListener('click', () => dialog.close()));
  dialog.addEventListener('click', (ev) => { if (ev.target === dialog) dialog.close(); });
  // 搜索框有内容时，Chromium 的第一次 Esc 只会清空 type="search" 输入框；统一为按一次 Esc 就关闭对话框
  dialog.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && dialog.open) { ev.preventDefault(); dialog.close(); } }, true);
  document.addEventListener('keydown', (ev) => {
    if ((ev.key === '/' || (ev.key.toLowerCase() === 'k' && (ev.ctrlKey || ev.metaKey))) && !dialog.open && !/^(input|textarea|select)$/i.test((ev.target as HTMLElement).tagName)) { ev.preventDefault(); dialog.showModal(); input.focus(); }
  });
}
