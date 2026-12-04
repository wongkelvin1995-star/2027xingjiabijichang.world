// 浏览器端工具的公共部分：读取 <ClientData /> 嵌入的数据、格式化、本地收藏清单。
import type { ClientOffer } from '../lib/data.ts';
import { fmtCNY, fmtGB, fmtPerGB } from '../lib/pricing.ts';
export { fmtCNY, fmtGB, fmtPerGB, fmtPct, round, CYCLES, CYCLE_LABEL, BUDGET_BANDS, budgetBand, costPerGB, effectiveCostPerGB, wastedCost, monthlyEquivalent, applyDiscount, savingVsMonthly, breakEvenMonths, estimateMonthlyGB, USAGE_RATES } from '../lib/pricing.ts';

export interface ClientBrand { id: string; name: string; url: string; order: number; nodes: number | null; np: boolean; protocol: string | null; line: string | null; devices: string | null; refund: string | null; thirdParty: string | null }
export interface ClientDiscount { b: string; code: string; rate: number | null; text: string | null; applies: string | null; excludes: string | null; limits: string | null }
export interface ClientData { date: string; offers: ClientOffer[]; brands: ClientBrand[]; discounts: ClientDiscount[] }
export type { ClientOffer };

let cache: ClientData | null = null;
/** 读取页面内嵌数据；页面未放置 <ClientData /> 时返回 null，工具应显示空状态而不是编造结果 */
export function loadData(): ClientData | null {
  if (cache) return cache;
  const el = document.getElementById('va-data');
  if (!el?.textContent) return null;
  try { cache = JSON.parse(el.textContent) as ClientData; } catch { cache = null; }
  return cache;
}

export const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T | null => root.querySelector<T>(sel);
export const $$ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T[] => [...root.querySelectorAll<T>(sel)];
/** 读取数字输入；空或非法返回 null */
export const numVal = (el: HTMLInputElement | HTMLSelectElement | null): number | null => {
  if (!el || el.value.trim() === '') return null;
  const n = Number(el.value);
  return Number.isFinite(n) ? n : null;
};
export const TYPE_LABEL: Record<string, string> = { cycle: '周期套餐', 'annual-small': '年付小包', 'non-expiring': '不限时流量包', dedicated: '独享定制' };

/** 用 OfferTable 相同的结构渲染报价行（移动端自动成卡片） */
export function offerTableHTML(rows: ClientOffer[], opts: { rank?: boolean; shortlist?: boolean } = {}): string {
  // 金额、流量、每 GB 成本都用 pricing.ts 的同一组格式化函数，和服务端的 OfferTable 显示一致
  const fmtC = fmtCNY;
  const fmtG = (n: number | null) => fmtGB(n);
  const saved = new Set(getShortlist());
  return `<table class="dtable"><thead><tr>${opts.rank ? '<th scope="col" class="n">排名</th>' : ''}<th scope="col">品牌</th><th scope="col">套餐</th><th scope="col">购买周期</th><th scope="col" class="n">实付金额</th><th scope="col" class="n">折合月费</th><th scope="col">流量</th><th scope="col" class="n">每GB成本</th>${opts.shortlist ? '<th scope="col">收藏</th>' : ''}</tr></thead><tbody>${rows
    .map((o, i) => `<tr>${opts.rank ? `<td class="n" data-label="排名">${i + 1}</td>` : ''}<td class="lead" data-label="品牌"><a href="${esc(o.bu)}">${esc(o.bn)}</a></td><td data-label="套餐">${esc(o.n)}</td><td data-label="购买周期">${esc(o.cl)}</td><td class="n" data-label="实付金额"><span class="price">${fmtC(o.p)}</span></td><td class="n" data-label="折合月费">${o.pm != null ? `${fmtC(o.pm, 2)}/月` : '<span class="muted">无周期</span>'}</td><td data-label="流量">${o.mg != null ? `${fmtG(o.mg)}/月` : o.tg != null ? `${fmtG(o.tg)}（不过期）` : '资料未注明'}</td><td class="n" data-label="每GB成本">${fmtPerGB(o.pg)}</td>${opts.shortlist ? `<td data-label="收藏"><button type="button" class="btn btn-ghost btn-sm" data-shortlist="${esc(o.id)}" aria-pressed="${saved.has(o.id)}">${saved.has(o.id) ? '已收藏' : '收藏'}</button></td>` : ''}</tr>`)
    .join('')}</tbody></table>`;
}

// ---------- 14 Personal Plan Shortlist：仅保存在浏览器 localStorage，不上传 ----------
const KEY = 'va2027.shortlist';
export function getShortlist(): string[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
}
export function toggleShortlist(id: string): boolean {
  const list = getShortlist();
  const i = list.indexOf(id);
  if (i >= 0) list.splice(i, 1); else list.push(id);
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 50))); } catch { /* 隐私模式下可能不可写 */ }
  document.dispatchEvent(new CustomEvent('va:shortlist', { detail: list }));
  return i < 0;
}
/** 给容器内所有 [data-shortlist] 按钮绑定收藏行为（事件委托，可重复调用） */
export function bindShortlistButtons(root: HTMLElement): void {
  if (root.dataset.slBound) return;
  root.dataset.slBound = '1';
  root.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-shortlist]');
    if (!btn) return;
    const on = toggleShortlist(btn.dataset.shortlist!);
    btn.setAttribute('aria-pressed', String(on));
    btn.textContent = on ? '已收藏' : '收藏';
  });
}
