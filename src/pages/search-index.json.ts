// 全站搜索索引（构建时生成的静态 JSON）。只收录真实存在的页面、品牌、套餐与问答。
import type { APIRoute } from 'astro';
import { allPages, allFaqs } from '../lib/site.ts';
import { brands, regularOffers, summaryOf } from '../lib/data.ts';
import { fmtCNY, fmtGB, fmtPerGB } from '../lib/pricing.ts';

export const GET: APIRoute = () => {
  const entries: { t: string; title: string; url: string; text: string; meta?: string }[] = [];
  for (const p of allPages()) {
    if (p.indexStatus === 'draft' || p.type === 'brand') continue;
    entries.push({ t: p.type === 'article' ? 'article' : 'page', title: p.h1, url: p.url, text: `${p.title} ${p.crumb}`, meta: p.description });
  }
  for (const b of brands) {
    const s = summaryOf(b.id);
    entries.push({ t: 'brand', title: b.display, url: b.url, text: `${b.cnName} ${b.enName ?? ''} ${b.name} ${b.network.lineType ?? ''} ${b.network.protocol ?? ''} ${b.network.regions.join(' ')}`, meta: `${s.entry ? `入门月付 ${fmtCNY(s.entry.price)} / ${fmtGB(s.entry.monthlyGB)}` : ''}${b.positioning ? ` · ${b.positioning}` : ''}` });
  }
  for (const o of regularOffers) {
    const traffic = o.monthlyGB != null ? `${fmtGB(o.monthlyGB)}/月` : `${fmtGB(o.totalGB)} 不限时`;
    entries.push({ t: 'plan', title: `${o.brandName} ${o.planName}（${o.cycleLabel}）`, url: `${o.brandUrl}#plans`, text: `${o.monthlyGB ?? o.totalGB ?? ''}GB ${o.monthlyGB ?? o.totalGB ?? ''}G ${o.cycleLabel} ${o.price}元 ${o.type === 'non-expiring' ? '不限时 一次性 流量包' : ''} ${o.type === 'annual-small' ? '年付小包' : ''}`, meta: `${fmtCNY(o.price)} · ${traffic} · ${fmtPerGB(o.perGB)}` });
  }
  for (const f of allFaqs()) entries.push({ t: 'faq', title: f.question, url: `${f.ownerUrl}#faq-${f.id}`, text: f.answer.slice(0, 120) });
  return new Response(JSON.stringify(entries), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
