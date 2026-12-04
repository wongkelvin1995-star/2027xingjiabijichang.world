// 由 scripts/seo-source.mjs + data/*.json + 文章 frontmatter 生成 seo-planning/*.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE, KEYWORD_GROUPS, BRAND_KEYWORD_START, BRAND_KEYWORD_NAMES, PAGES, BRAND_META, ARTICLE_CANDIDATES, CANNIBALIZATION_RULES, CROSS_SITE } from './seo-source.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'seo-planning');
const readJSON = (p, d) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : d);
const brands = readJSON(path.join(ROOT, 'data', 'brands.json'), []);
const benchmarks = readJSON(path.join(ROOT, 'data', 'benchmarks.json'), []);
const sources = readJSON(path.join(ROOT, 'data', 'data-sources.json'), {});
const pad = (n) => String(n).padStart(3, '0');

// 不满足内容条件、暂不收录的页面（返回 200 但 noindex，且不进入 sitemap）
const NOINDEX = new Set(['/price-archive/']);
// 页面实际内容修改日期。只有内容真实变化时才手动更新，禁止用构建时间。
// 页面主体内容实际有变化的日期（页头页脚等全站通用部分的改动不计）。只登记真实变化的页面，不批量刷新日期。
// 2026-12-04：首页性价比解读改写；品牌卡片资料要点；品牌页“不影响原价”说明与优惠码使用限制（站长补充）；
// 关键词冲突修正涉及的 Title / H1 / Description；依赖优惠码使用限制的计数与工具数据。
const CHANGED_20261204 = [
  '/', '/brands/', '/about/', '/contact/', '/data-sources/', '/disclosure/', '/privacy/',
  '/budget/', '/budget/10-20/', '/budget/20-50/', '/beginners/', '/guide/', '/calculator/', '/plans/', '/plans/monthly/', '/pricing/', '/tools/',
  '/users/students/', '/users/light/', '/users/everyday/', '/reviews/peak-hours/',
  '/articles/', '/knowledge/', '/knowledge/refund/', '/knowledge/traffic/', '/knowledge/traffic-rules/', '/knowledge/discounts/',
  ...['lingdongyun', 'muguang', 'weifeng', 'flycat', 'dalaoyun', 'flyv', 'wavenet', 'yinxingren', 'laddercloud', 'wuyou', 'firefly', 'globalcloud', 'lingmao', 'flashleap', 'kuajie', 'sogo', 'rabbit', 'u1s1', 'lightspeed', 'stardream'].map((id) => `/brands/${id}/`),
];
const LASTMOD = Object.fromEntries(CHANGED_20261204.map((u) => [u, '2026-12-04']));

// ---------- 文章 frontmatter ----------
export function parseFrontmatter(text) {
  const m = text.replace(/^﻿/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z][\w]*):\s*(.*)$/);
    if (!kv) continue;
    let v = kv[2].trim();
    if (/^\[.*\]$/.test(v)) {
      try { v = JSON.parse(v); } catch { v = v.slice(1, -1).split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean); }
    } else if (/^(true|false)$/.test(v)) v = v === 'true';
    else if (/^\d+$/.test(v)) v = Number(v);
    else v = v.replace(/^["']|["']$/g, '');
    out[kv[1]] = v;
  }
  return out;
}
const ARTICLE_DIR = path.join(ROOT, 'src', 'content', 'articles');
const articleFiles = fs.existsSync(ARTICLE_DIR) ? fs.readdirSync(ARTICLE_DIR).filter((f) => /\.mdx?$/.test(f)) : [];
const published = new Map();
for (const f of articleFiles) {
  const fm = parseFrontmatter(fs.readFileSync(path.join(ARTICLE_DIR, f), 'utf8'));
  if (!fm || fm.draft === true) continue;
  published.set(fm.articleId, { ...fm, slug: f.replace(/\.mdx?$/, '') });
}

// ---------- PAGE / TITLE REGISTRY ----------
const pages = [];
for (const [url, p] of Object.entries(PAGES)) {
  pages.push({
    url, type: p.type || (p.parent ? 'leaf' : 'hub'), title: p.title, h1: p.h1, description: p.description,
    ogTitle: p.ogTitle || p.title, ogDescription: p.ogDescription || p.description,
    canonical: SITE.url + url, crumb: p.crumb, parent: p.parent || (url === '/' ? null : '/'), center: p.center,
    indexStatus: NOINDEX.has(url) ? 'noindex' : 'index', lastmod: LASTMOD[url] || SITE.launchDate,
  });
}
for (const b of brands) {
  const meta = BRAND_META[b.id];
  // 新品牌必须先人工登记 Title / Description 与关键词，不自动生成元数据（CLAUDE.md 第一章第 3、4 条）
  if (!meta || !(b.id in BRAND_KEYWORD_NAMES)) {
    throw new Error(`[seo] 品牌 ${b.id}（${b.display}）已导入 data/brands.json，但 scripts/seo-source.mjs 的 ${!meta ? 'BRAND_META' : 'BRAND_KEYWORD_NAMES'} 中没有登记。请先登记后再运行 npm run data（新增品牌的关键词编号限制见 BRAND_KEYWORD_START 处的说明）。`);
  }
  const hasTest = benchmarks.some((t) => t.brandId === b.id && !t.pending);
  pages.push({
    url: b.url, type: 'brand', brandId: b.id, title: meta.title, h1: `${b.display}套餐价格与消费研究`, description: meta.description,
    ogTitle: meta.title, ogDescription: meta.description, canonical: SITE.url + b.url, crumb: b.display, parent: '/brands/',
    center: '04 机场品牌资料库', indexStatus: 'index', lastmod: LASTMOD[b.url] || sources.sourceUpdated || SITE.launchDate, hasBenchmark: hasTest,
  });
}
// 注册表中但尚未导入资料的品牌：登记为草稿，不生成收录页
for (const id of Object.keys(BRAND_KEYWORD_NAMES)) {
  if (!brands.some((b) => b.id === id)) {
    pages.push({ url: `/brands/${id}/`, type: 'brand', brandId: id, title: null, h1: null, description: null, canonical: `${SITE.url}/brands/${id}/`, parent: '/brands/', center: '04 机场品牌资料库', indexStatus: 'draft', lastmod: null });
  }
}
for (const a of published.values()) {
  const url = `/articles/${a.slug}/`;
  pages.push({
    url, type: 'article', articleId: a.articleId, title: a.title, h1: a.h1 || a.title, description: a.description,
    ogTitle: a.title, ogDescription: a.description, canonical: SITE.url + url, crumb: a.h1 || a.title, parent: '/articles/',
    center: '10 原创消费研究中心', indexStatus: 'index', lastmod: a.updatedDate || a.publishDate,
  });
}

// ---------- KEYWORD MAP ----------
const keywords = [];
const pageByUrl = new Map(pages.map((p) => [p.url, p]));
for (const [priority, url, cluster, intent, start, list] of KEYWORD_GROUPS) {
  list.forEach((kw, i) => {
    const id = start + i;
    keywords.push({
      keywordId: pad(id), keyword: kw, priority, searchIntent: intent, primaryUrl: url,
      primaryOrSecondary: priority === 'SSS' || i === 0 ? 'primary' : 'secondary', topicCluster: cluster,
      indexStatus: pageByUrl.get(url)?.indexStatus || 'missing', contentOwner: pageByUrl.get(url)?.center || null, validationStatus: 'registered',
    });
  });
}
// 品牌关键词只预留 151–210 这一段（20 家 × 3 个）。第 21 家品牌会与 B+ 段（211 起）撞号，
// 并使关键词总数超过规划的 300 个：此时需要站长先决定关键词规划，不能在这里自动顺延编号。
const BRAND_SLOTS = 20;
if (Object.keys(BRAND_KEYWORD_NAMES).length > BRAND_SLOTS) {
  throw new Error(`[seo] BRAND_KEYWORD_NAMES 有 ${Object.keys(BRAND_KEYWORD_NAMES).length} 家品牌，超过关键词规划预留的 ${BRAND_SLOTS} 家（编号 ${pad(BRAND_KEYWORD_START)}–${pad(BRAND_KEYWORD_START + BRAND_SLOTS * 3 - 1)}）。新增品牌前请先调整 300 词规划与编号段。`);
}
Object.entries(BRAND_KEYWORD_NAMES).forEach(([id, name], bi) => {
  ['价格', '套餐', '2027套餐价格'].forEach((suffix, i) => {
    const url = `/brands/${id}/`;
    keywords.push({
      keywordId: pad(BRAND_KEYWORD_START + bi * 3 + i), keyword: `${name}${suffix}`, priority: 'A',
      searchIntent: `查询${name}的套餐价格与消费研究（非官网、非下载意图）`, primaryUrl: url, primaryOrSecondary: i === 0 ? 'primary' : 'secondary',
      topicCluster: `品牌资料库·${name}`, indexStatus: pageByUrl.get(url)?.indexStatus || 'missing', contentOwner: '04 机场品牌资料库', validationStatus: 'registered',
    });
  });
});
keywords.sort((a, b) => a.keywordId.localeCompare(b.keywordId));

// 规范化 + 重复检测
const norm = (s) => s.replace(/\s+/g, '').toLowerCase();
const seenKw = new Map();
const dupKeywords = [];
for (const k of keywords) {
  const n = norm(k.keyword);
  if (seenKw.has(n)) dupKeywords.push({ keyword: k.keyword, ids: [seenKw.get(n).keywordId, k.keywordId], urls: [seenKw.get(n).primaryUrl, k.primaryUrl], sameUrl: seenKw.get(n).primaryUrl === k.primaryUrl });
  else seenKw.set(n, k);
}
const idGaps = [];
for (let i = 1; i <= 300; i++) if (!keywords.some((k) => k.keywordId === pad(i))) idGaps.push(pad(i));

// ---------- ARTICLE REGISTRY ----------
const articles = ARTICLE_CANDIDATES.map(([id, category, candidateTitle]) => {
  const a = published.get(id);
  return a
    ? { articleId: id, category, candidateTitle, status: 'published', title: a.title, h1: a.h1 || a.title, primaryKeyword: a.primaryKeyword || null, secondaryKeywords: a.secondaryKeywords || [], description: a.description, url: `/articles/${a.slug}/`, center: '10 原创消费研究中心', internalLinks: a.links || [], contentSource: a.source || '本站原创分析，数据取自站内 data/*.json', publishDate: a.publishDate, updatedDate: a.updatedDate || a.publishDate }
    : { articleId: id, category, candidateTitle, status: 'candidate', title: null, h1: null, primaryKeyword: null, secondaryKeywords: [], description: null, url: null, center: '10 原创消费研究中心', internalLinks: [], contentSource: null, publishDate: null, updatedDate: null };
});

// ---------- INTERNAL LINKS ----------
const RELATED = {
  '/': ['/ranking/', '/pricing/', '/plans/', '/budget/', '/brands/', '/reviews/', '/calculator/', '/guide/', '/beginners/', '/methodology/', '/articles/'],
  '/ranking/': ['/methodology/', '/pricing/', '/brands/', '/reviews/'],
  '/guide/': ['/beginners/', '/budget/', '/knowledge/traffic/', '/knowledge/refund/', '/plans/'],
  '/pricing/': ['/plans/', '/brands/', '/calculator/', '/knowledge/discounts/', '/budget/'],
  '/plans/': ['/plans/monthly/', '/plans/annual/', '/plans/non-expiring/', '/pricing/', '/knowledge/traffic-rules/'],
  '/plans/monthly/': ['/plans/annual/', '/budget/20-50/', '/calculator/'],
  '/plans/annual/': ['/plans/monthly/', '/budget/under-10/', '/knowledge/refund/', '/calculator/'],
  '/plans/non-expiring/': ['/users/light/', '/knowledge/traffic-rules/', '/calculator/'],
  '/calculator/': ['/knowledge/traffic/', '/knowledge/discounts/', '/plans/annual/', '/tools/'],
  '/budget/': ['/budget/under-10/', '/budget/10-20/', '/budget/20-50/', '/budget/50-plus/', '/pricing/', '/calculator/'],
  '/budget/under-10/': ['/plans/annual/', '/users/students/', '/users/light/'],
  '/budget/10-20/': ['/plans/monthly/', '/users/everyday/', '/knowledge/discounts/'],
  '/budget/20-50/': ['/plans/monthly/', '/users/video/', '/users/work/'],
  '/budget/50-plus/': ['/users/heavy/', '/research/price-performance/'],
  '/users/': ['/users/students/', '/users/light/', '/users/heavy/', '/users/video/', '/users/work/', '/users/everyday/', '/users/niche/', '/guide/'],
  '/users/students/': ['/budget/under-10/', '/budget/10-20/', '/knowledge/traffic/'],
  '/users/light/': ['/plans/non-expiring/', '/budget/under-10/', '/knowledge/traffic/'],
  '/users/heavy/': ['/budget/50-plus/', '/knowledge/traffic-rules/', '/reviews/peak-hours/'],
  '/users/niche/': ['/brands/', '/knowledge/refund/', '/methodology/'],
  '/users/video/': ['/knowledge/traffic/', '/reviews/peak-hours/', '/budget/20-50/'],
  '/users/work/': ['/reviews/latency/', '/plans/annual/', '/knowledge/device-limits/'],
  '/users/everyday/': ['/budget/10-20/', '/knowledge/traffic/', '/beginners/'],
  '/beginners/': ['/guide/', '/knowledge/', '/knowledge/refund/', '/budget/'],
  '/brands/': ['/pricing/', '/ranking/', '/reviews/', '/disclosure/'],
  '/reviews/': ['/reviews/latency/', '/reviews/speed/', '/reviews/peak-hours/', '/methodology/', '/data-sources/'],
  '/reviews/latency/': ['/reviews/peak-hours/', '/reviews/speed/', '/research/price-performance/'],
  '/reviews/speed/': ['/reviews/latency/', '/reviews/peak-hours/', '/data-sources/'],
  '/reviews/peak-hours/': ['/reviews/latency/', '/users/video/', '/methodology/'],
  '/research/': ['/research/price-performance/', '/articles/', '/methodology/'],
  '/research/price-performance/': ['/reviews/', '/pricing/', '/methodology/'],
  '/methodology/': ['/ranking/', '/data-sources/', '/disclosure/', '/reviews/'],
  '/knowledge/': ['/knowledge/refund/', '/knowledge/discounts/', '/knowledge/traffic/', '/knowledge/traffic-rules/', '/knowledge/device-limits/', '/knowledge/privacy/', '/beginners/'],
  '/knowledge/refund/': ['/plans/annual/', '/knowledge/privacy/', '/beginners/'],
  '/knowledge/discounts/': ['/pricing/', '/calculator/', '/disclosure/'],
  '/knowledge/traffic/': ['/knowledge/traffic-rules/', '/calculator/', '/users/'],
  '/knowledge/traffic-rules/': ['/knowledge/traffic/', '/plans/non-expiring/', '/users/heavy/'],
  '/knowledge/device-limits/': ['/knowledge/privacy/', '/users/work/', '/plans/'],
  '/knowledge/privacy/': ['/knowledge/refund/', '/knowledge/device-limits/', '/privacy/'],
  '/articles/': ['/research/', '/guide/', '/knowledge/'],
  '/tools/': ['/calculator/', '/budget/', '/plans/', '/brands/', '/knowledge/discounts/', '/knowledge/traffic/', '/guide/', '/reviews/', '/methodology/', '/price-archive/'],
  '/data-sources/': ['/methodology/', '/reviews/', '/disclosure/', '/contact/'],
  '/price-archive/': ['/pricing/', '/data-sources/'],
  '/about/': ['/methodology/', '/disclosure/', '/data-sources/', '/contact/'],
  '/contact/': ['/data-sources/', '/about/'],
  '/disclosure/': ['/methodology/', '/about/'],
  '/privacy/': ['/knowledge/privacy/', '/about/'],
};
const internalLinks = pages.filter((p) => p.indexStatus !== 'draft').map((p) => {
  let related = RELATED[p.url] || [];
  if (p.type === 'brand') related = ['/brands/', '/pricing/', '/reviews/', '/knowledge/discounts/', '/methodology/'];
  if (p.type === 'article') related = ['/articles/', ...(published.get(p.articleId)?.links || [])];
  return { url: p.url, parent: p.parent, related: [...new Set(related)].filter((u) => u !== p.url) };
});

// ---------- CANNIBALIZATION ----------
const live = pages.filter((p) => p.indexStatus !== 'draft');
const dup = (field) => {
  const m = new Map();
  for (const p of live) { const k = norm(p[field] || ''); if (!k) continue; (m.get(k) || m.set(k, []).get(k)).push(p.url); }
  return [...m.entries()].filter(([, v]) => v.length > 1).map(([value, urls]) => ({ value, urls }));
};
const urlPrimaryCount = {};
for (const k of keywords) if (k.primaryOrSecondary === 'primary') urlPrimaryCount[k.primaryUrl] = (urlPrimaryCount[k.primaryUrl] || 0) + 1;

fs.mkdirSync(OUT, { recursive: true });
const write = (name, data) => fs.writeFileSync(path.join(OUT, name), JSON.stringify(data, null, 2) + '\n', 'utf8');
write('KEYWORD-MAP.json', { generatedFrom: 'scripts/seo-source.mjs', total: keywords.length, note: 'SSS–B 为本站内部开发优先级，不代表 Bing 官方权重。同一搜索意图只归属一个 primaryUrl。', keywords });
write('PAGE-REGISTRY.json', { site: SITE, total: pages.length, indexable: pages.filter((p) => p.indexStatus === 'index').length, pages: pages.map(({ title, h1, description, ogTitle, ogDescription, ...rest }) => rest) });
write('TITLE-REGISTRY.json', { site: SITE, pages: Object.fromEntries(pages.filter((p) => p.title).map((p) => [p.url, { title: p.title, h1: p.h1, description: p.description, ogTitle: p.ogTitle, ogDescription: p.ogDescription, canonical: p.canonical, crumb: p.crumb, parent: p.parent, indexStatus: p.indexStatus, lastmod: p.lastmod, type: p.type, center: p.center }])) });
write('ARTICLE-REGISTRY.json', { totalCandidates: articles.length, published: articles.filter((a) => a.status === 'published').length, note: '60 篇为候选计划而非发布数量指标；status=candidate 的文章没有页面、不进入 sitemap。', articles });
write('INTERNAL-LINKS.json', { note: '主题集群内部链接：parent 用于面包屑，related 由 RelatedLinks 组件渲染。锚文本取目标页 crumb，避免全站同一关键词锚文本堆砌。', links: internalLinks });
write('SEO-CANNIBALIZATION.json', {
  checks: {
    duplicateKeywords: dupKeywords, keywordIdGaps: idGaps, duplicateTitles: dup('title'), duplicateH1: dup('h1'), duplicateDescriptions: dup('description'),
    keywordsPointingToMissingPage: keywords.filter((k) => k.indexStatus === 'missing').map((k) => k.keywordId),
    homeOwnsCore: keywords.filter((k) => k.priority === 'SSS').every((k) => k.primaryUrl === '/'),
  },
  intentRules: CANNIBALIZATION_RULES,
  crossSite: { note: '跨站差异化建议，仅供站长决策；本项目不修改其他站点。', sites: CROSS_SITE.map(([domain, focus]) => ({ domain, focus })),
    advice: [
      'jichang-pianyi.blog 的“便宜机场/低价套餐”与本站 /budget/under-10/、/budget/10-20/ 意图相邻：本站以“折合月费与实付金额的区别、年度成本”为主线，不使用“便宜机场”作为 Title 主词。',
      'jichangjiedian.blog 与 jichangshice.com.cn 承担节点与实测主意图：本站 /reviews/* 定位为“选购参考档案”，Title 均带研究/档案属性，并在图片说明中注明图源为 jichangjiedian.blog 整理。',
      'jichangbijiao.com 承担“机场比较/对比”：本站 /pricing/ 使用“价格对比”，/plans/ 使用“套餐比较”，不建立“A vs B”式品牌对比收录页。',
      'remenjichang.blog、jichangyouxuan.blog、tztuijian.blog、feijichang2027.blog 的“热门/优选/梯子推荐/飞机场”主词本站均不作为任何页面的 Title 主词。',
      '不建立站群互链；如需引用其他站点的实测原图，仅在数据来源页以文字注明。',
    ] },
});
console.log(`[seo] keywords=${keywords.length} pages=${pages.length} indexable=${pages.filter((p) => p.indexStatus === 'index').length} articles=${published.size} dupKw=${dupKeywords.length} gaps=${idGaps.length} dupTitle=${dup('title').length} dupDesc=${dup('description').length}`);
