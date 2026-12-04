// SEO 注册表访问层。页面的 Title / Description / H1 / Canonical 一律从注册表读取，禁止在页面内手写。
import titleRegistry from '../../seo-planning/TITLE-REGISTRY.json';
import linkRegistry from '../../seo-planning/INTERNAL-LINKS.json';
import faqRegistry from '../../seo-planning/FAQ-REGISTRY.json';

export interface PageMeta {
  title: string; h1: string; description: string; ogTitle: string; ogDescription: string; canonical: string; crumb: string;
  parent: string | null; indexStatus: 'index' | 'noindex' | 'draft'; lastmod: string | null; type: string; center: string;
}
export interface FaqItem { id: number; question: string; answer: string; ownerUrl: string; links?: { url: string; text: string }[] }

export const SITE = titleRegistry.site as { url: string; name: string; enName: string; slogan: string; lang: string; launchDate: string; telegram: string };
const PAGES = titleRegistry.pages as unknown as Record<string, PageMeta>;

/** 预览模式：设置环境变量 SITE_PREVIEW=1 构建时全站 noindex（用于未正式上线的预览部署） */
// 静态构建在 Node 中执行：直接读 process.env（Vite 默认不把未加前缀的 shell 变量注入 import.meta.env）
const shellPreview = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.SITE_PREVIEW;
export const PREVIEW = shellPreview === '1' || import.meta.env.SITE_PREVIEW === '1';

export function meta(path: string): PageMeta {
  const m = PAGES[path];
  if (!m) throw new Error(`页面 ${path} 未在 seo-planning/TITLE-REGISTRY.json 登记。新增页面前请先在 scripts/seo-source.mjs 登记并运行 npm run data。`);
  return m;
}
export const hasPage = (path: string) => Boolean(PAGES[path]);
export const allPages = () => Object.entries(PAGES).map(([url, m]) => ({ url, ...m }));
export const indexablePages = () => allPages().filter((p) => p.indexStatus === 'index');

export function crumbs(path: string): { url: string; name: string }[] {
  const out: { url: string; name: string }[] = [];
  let cur: string | null = path;
  const guard = new Set<string>();
  while (cur && !guard.has(cur)) {
    guard.add(cur);
    const m: PageMeta | undefined = PAGES[cur];
    if (!m) break;
    out.unshift({ url: cur, name: cur === '/' ? '首页' : m.crumb });
    cur = m.parent;
  }
  return out;
}

export function related(path: string): { url: string; name: string; desc: string }[] {
  const entry = (linkRegistry.links as { url: string; related: string[] }[]).find((l) => l.url === path);
  return (entry?.related ?? []).filter((u) => PAGES[u] && PAGES[u].indexStatus !== 'draft').map((u) => ({ url: u, name: PAGES[u].crumb, desc: PAGES[u].description }));
}

const FAQS = (faqRegistry as { faqs: FaqItem[] }).faqs;
export const faqsFor = (ownerUrl: string): FaqItem[] => FAQS.filter((f) => f.ownerUrl === ownerUrl).sort((a, b) => a.id - b.id);
export const faqsById = (ids: number[]): FaqItem[] => ids.map((id) => FAQS.find((f) => f.id === id)).filter((f): f is FaqItem => Boolean(f));
export const allFaqs = () => FAQS;

export const NAV: { url: string; label: string }[] = [
  { url: '/ranking/', label: '分类榜单' },
  { url: '/pricing/', label: '价格对比' },
  { url: '/plans/', label: '套餐比较' },
  { url: '/budget/', label: '预算规划' },
  { url: '/brands/', label: '品牌资料' },
  { url: '/reviews/', label: '真实实测' },
  { url: '/tools/', label: '消费工具' },
  { url: '/guide/', label: '选购指南' },
  { url: '/articles/', label: '研究文章' },
];

export const FOOTER: { title: string; links: { url: string; label: string }[] }[] = [
  { title: '价格与套餐', links: [{ url: '/pricing/', label: '价格对比' }, { url: '/plans/', label: '套餐比较' }, { url: '/plans/monthly/', label: '月付套餐' }, { url: '/plans/annual/', label: '年付套餐' }, { url: '/plans/non-expiring/', label: '不限时流量' }, { url: '/calculator/', label: '成本计算器' }] },
  { title: '预算与人群', links: [{ url: '/budget/', label: '预算规划' }, { url: '/users/', label: '用户需求分类' }, { url: '/beginners/', label: '新手入门' }, { url: '/guide/', label: '选购指南' }, { url: '/tools/', label: '工具中心' }] },
  { title: '榜单与实测', links: [{ url: '/ranking/', label: '分类排行榜' }, { url: '/brands/', label: '品牌资料库' }, { url: '/reviews/', label: '实测档案' }, { url: '/reviews/peak-hours/', label: '分时段实测' }, { url: '/research/', label: '消费研究' }, { url: '/articles/', label: '研究文章' }] },
  { title: '知识与规则', links: [{ url: '/knowledge/', label: '消费知识库' }, { url: '/knowledge/refund/', label: '退款与风险' }, { url: '/knowledge/discounts/', label: '优惠与折扣' }, { url: '/knowledge/traffic/', label: '流量需求' }, { url: '/knowledge/traffic-rules/', label: '流量规则' }, { url: '/knowledge/device-limits/', label: '设备限制' }] },
  { title: '关于本站', links: [{ url: '/methodology/', label: '评估标准' }, { url: '/data-sources/', label: '数据来源' }, { url: '/disclosure/', label: '利益披露' }, { url: '/about/', label: '关于本站' }, { url: '/contact/', label: '联系纠错' }, { url: '/privacy/', label: '隐私说明' }] },
];

/** JSON-LD：仅使用页面真实可见内容，不输出 AggregateRating / Review / Offer 等无依据类型 */
export function jsonLdFor(path: string, extra: Record<string, unknown>[] = []): Record<string, unknown>[] {
  const m = meta(path);
  const org = { '@type': 'Organization', '@id': `${SITE.url}/#org`, name: SITE.name, alternateName: SITE.enName, url: `${SITE.url}/` };
  const out: Record<string, unknown>[] = [];
  if (path === '/') {
    out.push({ '@context': 'https://schema.org', '@type': 'WebSite', '@id': `${SITE.url}/#website`, url: `${SITE.url}/`, name: SITE.name, alternateName: SITE.enName, inLanguage: SITE.lang, description: m.description, publisher: org });
  }
  out.push({ '@context': 'https://schema.org', '@type': 'WebPage', '@id': `${m.canonical}#webpage`, url: m.canonical, name: m.title, description: m.description, inLanguage: SITE.lang, isPartOf: { '@id': `${SITE.url}/#website` }, ...(m.lastmod ? { dateModified: m.lastmod } : {}) });
  const c = crumbs(path);
  if (c.length > 1) {
    out.push({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: c.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.name, item: SITE.url + x.url })) });
  }
  return [...out, ...extra];
}
