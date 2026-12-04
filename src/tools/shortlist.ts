// 14 个人套餐收藏清单：只读写本浏览器的 localStorage，不上传、不做合计或推荐。
import { loadData, esc, $, getShortlist, toggleShortlist, fmtCNY, fmtGB, fmtPerGB, type ClientOffer } from './shared.ts';

const empty = (html: string): string => `<div class="result-empty">${html}</div>`;
const HOW = '<p>清单还是空的。</p><p class="mt-2">在预算匹配等工具的结果表格里，点每一行末尾的“收藏”按钮，对应的套餐周期就会出现在这里，方便集中比较。</p>';

export function init(root: HTMLElement): void {
  if (root.dataset.ready) return;
  root.dataset.ready = '1';
  const out = $('[data-result]', root);
  if (!out) return;
  const clearBtn = $<HTMLButtonElement>('[data-clear]', root);
  const data = loadData();
  let busy = false;

  const render = (): void => {
    if (busy) return;
    if (!data) {
      out.innerHTML = empty('<p>本页未加载套餐数据，暂时无法显示收藏清单。</p>');
      if (clearBtn) clearBtn.hidden = true;
      return;
    }
    const ids = getShortlist();
    if (clearBtn) clearBtn.hidden = ids.length === 0;
    if (ids.length === 0) { out.innerHTML = empty(HOW); return; }
    const byId = new Map<string, ClientOffer>(data.offers.map((o) => [o.id, o]));
    const rows = ids.map((id) => byId.get(id)).filter((o): o is ClientOffer => Boolean(o));
    const missing = ids.length - rows.length;
    let html = '';
    if (rows.length > 0) {
      html += `<p class="mb-3">已收藏 <strong>${rows.length}</strong> 条报价，按加入顺序排列。</p>`;
      html += `<table class="dtable"><thead><tr><th scope="col">品牌</th><th scope="col">套餐</th><th scope="col">购买周期</th><th scope="col" class="n">实付金额</th><th scope="col" class="n">折合月费</th><th scope="col">流量</th><th scope="col" class="n">每GB成本</th><th scope="col">操作</th></tr></thead><tbody>${rows
        .map((o) => `<tr><td class="lead" data-label="品牌"><a href="${esc(o.bu)}">${esc(o.bn)}</a></td><td data-label="套餐">${esc(o.n)}</td><td data-label="购买周期">${esc(o.cl)}</td><td class="n" data-label="实付金额"><span class="price">${esc(fmtCNY(o.p))}</span></td><td class="n" data-label="折合月费">${o.pm != null ? `${esc(fmtCNY(o.pm, 2))}/月` : '<span class="muted">无周期</span>'}</td><td data-label="流量">${o.mg != null ? `${esc(fmtGB(o.mg))}/月` : o.tg != null ? `${esc(fmtGB(o.tg))}（不过期）` : '按需定制'}</td><td class="n" data-label="每GB成本">${esc(fmtPerGB(o.pg))}</td><td data-label="操作"><button type="button" class="btn btn-ghost btn-sm" data-remove="${esc(o.id)}" aria-label="${esc(`从清单移除 ${o.bn} ${o.n} ${o.cl}`)}">移除</button></td></tr>`)
        .join('')}</tbody></table>`;
    }
    if (missing > 0) html += `<p class="callout callout-warn small mt-3">另有 ${missing} 条收藏在当前数据中已找不到（套餐可能已下架或调整），点“清空”可一并移除。</p>`;
    html += `<p class="xs muted mt-3">价格为数据日期 ${esc(data.date)} 的收录值，收藏后不会自动跟踪变动 · 长周期的折合月费需一次付清实付金额 · 实付金额以品牌结算页为准</p>`;
    out.innerHTML = html;
  };

  out.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-remove]');
    const id = btn?.dataset.remove;
    if (id && getShortlist().includes(id)) toggleShortlist(id);
  });
  clearBtn?.addEventListener('click', () => {
    busy = true;
    for (const id of getShortlist()) toggleShortlist(id);
    busy = false;
    render();
    clearBtn.blur();
  });
  document.addEventListener('va:shortlist', render);
  window.addEventListener('storage', render);
  render();
}
