// SEO 注册表（seo-planning/*.json）与人工维护源（scripts/seo-source.mjs、FAQ-REGISTRY.json、文章 frontmatter）的一致性测试。
// 只读取文件；不导入 scripts/build-seo-registry.mjs（它在导入时就会重写 seo-planning/）。
// 运行：npm run test:calc（= node --test tests/unit/）
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE, KEYWORD_GROUPS, BRAND_KEYWORD_START, BRAND_KEYWORD_NAMES, PAGES, BRAND_META, ARTICLE_CANDIDATES } from '../../scripts/seo-source.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const abs = (rel) => path.join(ROOT, ...rel.split('/'));
const readJSON = (rel) => JSON.parse(fs.readFileSync(abs(rel), 'utf8'));

const KM = readJSON('seo-planning/KEYWORD-MAP.json');
const TITLE = readJSON('seo-planning/TITLE-REGISTRY.json');
const PAGE = readJSON('seo-planning/PAGE-REGISTRY.json');
const FAQ = readJSON('seo-planning/FAQ-REGISTRY.json');
const LINKS = readJSON('seo-planning/INTERNAL-LINKS.json');
const ARTICLES = readJSON('seo-planning/ARTICLE-REGISTRY.json');
const CANNIBAL = readJSON('seo-planning/SEO-CANNIBALIZATION.json');
const BRANDS = readJSON('data/brands.json');
const PLANS = readJSON('data/plans.json');
const BENCHMARKS = readJSON('data/benchmarks.json');

const META = TITLE.pages; // url → { title, h1, description, ... }
const pad = (n) => String(n).padStart(3, '0');
const norm = (s) => String(s ?? '').replace(/\s+/g, '').toLowerCase();
const CORE_KEYWORDS = ['性价比机场', '2027 性价比机场', '性价比机场 2027'];
const livePages = PAGE.pages.filter((p) => p.indexStatus !== 'draft');
const liveUrls = new Set(livePages.map((p) => p.url));
const allUrls = new Set(PAGE.pages.map((p) => p.url));
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const textsOf = (m) => [m.title, m.h1, m.description, m.ogTitle, m.ogDescription].filter(Boolean).join('｜');

/** 极简 frontmatter 读取（只取单行 key: value），足够判断 articleId 与 draft */
function frontmatter(file) {
  const m = fs.readFileSync(file, 'utf8').replace(/^﻿/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z]\w*):\s*(.*)$/);
    if (kv) out[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

describe('注册表与 scripts/seo-source.mjs 同步（改了 seo-source.mjs 要运行 npm run data）', () => {
  test('站点信息一致', () => {
    assert.deepEqual(TITLE.site, SITE);
    assert.deepEqual(PAGE.site, SITE);
  });

  test('PAGES 中每个页面的 Title、H1、Description 与层级都已写入 TITLE-REGISTRY', () => {
    for (const [url, p] of Object.entries(PAGES)) {
      const m = META[url];
      assert.ok(m, `TITLE-REGISTRY 缺少 ${url}`);
      assert.equal(m.title, p.title, `${url} title`);
      assert.equal(m.h1, p.h1, `${url} h1`);
      assert.equal(m.description, p.description, `${url} description`);
      assert.equal(m.ogTitle, p.ogTitle || p.title, `${url} ogTitle`);
      assert.equal(m.ogDescription, p.ogDescription || p.description, `${url} ogDescription`);
      assert.equal(m.crumb, p.crumb, `${url} crumb`);
      assert.equal(m.center, p.center, `${url} center`);
      assert.equal(m.parent, p.parent || (url === '/' ? null : '/'), `${url} parent`);
      assert.equal(m.type, p.type || (p.parent ? 'leaf' : 'hub'), `${url} type`);
      assert.equal(m.canonical, SITE.url + url, `${url} canonical`);
    }
  });

  test('品牌页元数据来自 BRAND_META，H1 由品牌显示名生成', () => {
    for (const b of BRANDS) {
      const meta = BRAND_META[b.id];
      assert.ok(meta, `BRAND_META 缺少 ${b.id}`);
      const m = META[b.url];
      assert.ok(m, `TITLE-REGISTRY 缺少 ${b.url}`);
      assert.equal(m.title, meta.title, `${b.url} title`);
      assert.equal(m.description, meta.description, `${b.url} description`);
      assert.equal(m.h1, `${b.display}套餐价格与消费研究`);
      assert.equal(m.crumb, b.display);
      assert.equal(m.parent, '/brands/');
      assert.equal(m.type, 'brand');
      assert.equal(m.indexStatus, 'index');
    }
    for (const id of Object.keys(BRAND_META)) assert.ok(Object.hasOwn(BRAND_KEYWORD_NAMES, id), `BRAND_META.${id} 不在 BRAND_KEYWORD_NAMES 中`);
  });

  test('KEYWORD-MAP 与 KEYWORD_GROUPS、品牌关键词规则一致', () => {
    const byId = new Map(KM.keywords.map((k) => [k.keywordId, k]));
    for (const [priority, url, , , start, list] of KEYWORD_GROUPS) {
      list.forEach((kw, i) => {
        const k = byId.get(pad(start + i));
        assert.ok(k, `缺少关键词 ${pad(start + i)}`);
        assert.equal(k.keyword, kw, `${k.keywordId}`);
        assert.equal(k.primaryUrl, url, `${k.keywordId} ${kw}`);
        assert.equal(k.priority, priority, `${k.keywordId} ${kw}`);
      });
    }
    Object.entries(BRAND_KEYWORD_NAMES).forEach(([id, name], bi) => {
      ['价格', '套餐', '2027套餐价格'].forEach((suffix, i) => {
        const k = byId.get(pad(BRAND_KEYWORD_START + bi * 3 + i));
        assert.ok(k, `缺少 ${name}${suffix}`);
        assert.equal(k.keyword, `${name}${suffix}`);
        assert.equal(k.primaryUrl, `/brands/${id}/`);
      });
    });
  });

  test('ARTICLE-REGISTRY 与 ARTICLE_CANDIDATES 一一对应', () => {
    assert.deepEqual(ARTICLES.articles.map((a) => [a.articleId, a.category, a.candidateTitle]), ARTICLE_CANDIDATES.map(([id, category, title]) => [id, category, title]));
  });
});

describe('KEYWORD-MAP', () => {
  const kws = KM.keywords;

  test('共 300 个关键词，编号 001–300 连续且唯一', () => {
    assert.equal(KM.total, kws.length);
    assert.equal(kws.length, 300);
    assert.deepEqual(kws.map((k) => k.keywordId), Array.from({ length: 300 }, (_, i) => pad(i + 1)));
  });

  test('关键词（忽略空格与大小写）唯一：每个搜索意图只对应一个目标 URL', () => {
    const seen = new Map();
    for (const k of kws) {
      const n = norm(k.keyword);
      assert.ok(!seen.has(n), `「${k.keyword}」(${k.keywordId}) 与 ${seen.get(n)} 重复`);
      seen.set(n, k.keywordId);
    }
  });

  test('核心词（SSS）只属于首页', () => {
    const sss = kws.filter((k) => k.priority === 'SSS');
    assert.deepEqual(sss.map((k) => k.keyword).sort(), [...CORE_KEYWORDS].sort());
    for (const k of sss) assert.equal(k.primaryUrl, '/');
    for (const k of kws) if (CORE_KEYWORDS.some((c) => norm(c) === norm(k.keyword))) assert.equal(k.primaryUrl, '/', k.keywordId);
  });

  test('目标 URL 都是已登记的可收录页面，且每个目标页至少有一个主关键词', () => {
    const primaries = new Map();
    for (const k of kws) {
      const m = META[k.primaryUrl];
      assert.ok(m, `${k.keywordId}「${k.keyword}」指向未登记页面 ${k.primaryUrl}`);
      assert.equal(m.indexStatus, 'index', `${k.keywordId} 指向 ${m.indexStatus} 页面 ${k.primaryUrl}`);
      assert.equal(k.indexStatus, m.indexStatus, `${k.keywordId} indexStatus`);
      assert.ok(['primary', 'secondary'].includes(k.primaryOrSecondary), k.keywordId);
      if (k.primaryOrSecondary === 'primary') primaries.set(k.primaryUrl, (primaries.get(k.primaryUrl) ?? 0) + 1);
    }
    for (const url of new Set(kws.map((k) => k.primaryUrl))) assert.ok(primaries.get(url) > 0, `${url} 没有主关键词`);
  });

  test('品牌关键词 151–210：按编辑推荐顺序每家 3 个，只指向品牌页', () => {
    const ids = Object.keys(BRAND_KEYWORD_NAMES);
    assert.equal(BRAND_KEYWORD_START, 151);
    assert.equal(BRAND_KEYWORD_START + ids.length * 3 - 1, 210);
    assert.deepEqual(BRANDS.map((b) => b.id), ids.filter((id) => BRANDS.some((b) => b.id === id)), '品牌关键词顺序应与 brands.json 的编辑推荐顺序一致');
    assert.deepEqual(kws.slice(150, 153).map((k) => [k.keywordId, k.keyword, k.primaryUrl]), [
      ['151', '灵动云价格', '/brands/lingdongyun/'],
      ['152', '灵动云套餐', '/brands/lingdongyun/'],
      ['153', '灵动云2027套餐价格', '/brands/lingdongyun/'],
    ]);
    for (const k of kws) {
      const n = Number(k.keywordId);
      const isBrand = k.primaryUrl.startsWith('/brands/') && k.primaryUrl !== '/brands/';
      assert.equal(isBrand, n >= 151 && n <= 210, `${k.keywordId}「${k.keyword}」→ ${k.primaryUrl}`);
    }
  });
});

describe('TITLE-REGISTRY', () => {
  const entries = Object.entries(META);

  test('Title、H1、Description 齐全且全站不重复', () => {
    for (const field of ['title', 'h1', 'description']) {
      const seen = new Map();
      for (const [url, m] of entries) {
        assert.ok(typeof m[field] === 'string' && m[field].trim(), `${url} 缺少 ${field}`);
        const n = norm(m[field]);
        assert.ok(!seen.has(n), `${field} 重复：${url} 与 ${seen.get(n)}「${m[field]}」`);
        seen.set(n, url);
      }
    }
  });

  test('URL 为带尾斜杠的站内路径，canonical 指向正式域名', () => {
    for (const [url, m] of entries) {
      assert.match(url, /^\/(?:[a-z0-9-]+\/)*$/, url);
      assert.equal(m.canonical, SITE.url + url, url);
      assert.ok(isDate(m.lastmod), `${url} lastmod=${m.lastmod}`);
      if (url !== '/') assert.ok(META[m.parent] || m.parent === '/', `${url} 的上级 ${m.parent} 未登记`);
    }
    assert.equal(META['/'].parent, null);
  });

  test('首页 Title 与 H1 含核心词；其他页面的 Title、H1 不以“性价比机场”为主词', () => {
    assert.ok(META['/'].title.includes(SITE.name) && META['/'].h1.includes(SITE.name));
    for (const [url, m] of entries) {
      if (url === '/') continue;
      // 2026-12-04 起站务页也不再以站名署名：核心词只出现在首页的 Title / H1
      assert.ok(!m.title.includes(SITE.name), `${url} title「${m.title}」含核心词`);
      assert.ok(!m.h1.includes(SITE.name), `${url} h1「${m.h1}」含核心词`);
    }
  });

  test('元数据不使用绝对化或促销用语，不引用“34 家”等站外样本', () => {
    const BANNED = /最好|最快|最稳|永不掉线|闭眼入|必买|100%|全网第一|排名第一|(?<![不无])保证|官方认证|官网认证/;
    for (const [url, m] of entries) {
      const t = textsOf(m);
      assert.doesNotMatch(t, BANNED, `${url}：${t.match(BANNED)?.[0]}`);
      assert.doesNotMatch(t, /(?<!\d)34\s*家/, url);
    }
  });
});

describe('PAGE-REGISTRY 与 INTERNAL-LINKS', () => {
  test('计数正确，URL 唯一', () => {
    assert.equal(PAGE.total, PAGE.pages.length);
    assert.equal(PAGE.indexable, PAGE.pages.filter((p) => p.indexStatus === 'index').length);
    assert.equal(allUrls.size, PAGE.pages.length);
    for (const p of PAGE.pages) assert.ok(['index', 'noindex', 'draft'].includes(p.indexStatus), `${p.url} indexStatus=${p.indexStatus}`);
  });

  test('非草稿页面与 TITLE-REGISTRY 一一对应，状态、日期、层级一致', () => {
    assert.deepEqual([...liveUrls].sort(), Object.keys(META).sort());
    for (const p of livePages) {
      const m = META[p.url];
      for (const k of ['indexStatus', 'lastmod', 'canonical', 'parent', 'type', 'center', 'crumb']) assert.deepEqual(p[k], m[k], `${p.url} ${k}`);
    }
    for (const p of PAGE.pages.filter((x) => x.indexStatus === 'draft')) assert.ok(!META[p.url], `草稿页 ${p.url} 不应有元数据`);
  });

  test('相关链接只指向已登记的非草稿页面，不含自身与重复', () => {
    assert.deepEqual(LINKS.links.map((l) => l.url).sort(), [...liveUrls].sort());
    for (const l of LINKS.links) {
      const p = livePages.find((x) => x.url === l.url);
      assert.deepEqual(l.parent, p.parent, `${l.url} parent`);
      assert.equal(new Set(l.related).size, l.related.length, `${l.url} 相关链接重复`);
      for (const r of l.related) {
        assert.ok(liveUrls.has(r), `${l.url} 的相关链接 ${r} 未登记或是草稿`);
        assert.notEqual(r, l.url, `${l.url} 链接到自身`);
      }
    }
  });
});

describe('FAQ-REGISTRY（50 条人工维护）', () => {
  const faqs = FAQ.faqs;
  const OWNER_RANGES = { '/': [1, 10], '/pricing/': [11, 15], '/plans/': [16, 20], '/budget/': [21, 25], '/beginners/': [26, 30], '/users/': [31, 35], '/reviews/': [36, 40], '/calculator/': [41, 45], '/methodology/': [46, 50] };

  test('共 50 条，编号 1–50 唯一，按约定分配给 9 个页面', () => {
    assert.equal(faqs.length, 50);
    assert.deepEqual(faqs.map((f) => f.id).sort((a, b) => a - b), Array.from({ length: 50 }, (_, i) => i + 1));
    for (const f of faqs) {
      const range = OWNER_RANGES[f.ownerUrl];
      assert.ok(range, `FAQ ${f.id} 的归属页 ${f.ownerUrl} 不在约定之列`);
      assert.ok(f.id >= range[0] && f.id <= range[1], `FAQ ${f.id} 应归属 ${Object.entries(OWNER_RANGES).find(([, [a, b]]) => f.id >= a && f.id <= b)?.[0]}`);
    }
  });

  test('归属页是可收录页面；问题不重复，答案不为空', () => {
    const seen = new Map();
    for (const f of faqs) {
      assert.equal(META[f.ownerUrl]?.indexStatus, 'index', `FAQ ${f.id} 归属页 ${f.ownerUrl}`);
      assert.ok(f.question?.trim() && f.answer?.trim(), `FAQ ${f.id} 问题或答案为空`);
      const n = norm(f.question);
      assert.ok(!seen.has(n), `FAQ ${f.id} 与 ${seen.get(n)} 问题重复`);
      seen.set(n, f.id);
    }
  });

  test('FAQ 内链只指向已登记页面（带尾斜杠），并有锚文本', () => {
    for (const f of faqs) {
      for (const l of f.links ?? []) {
        assert.match(l.url, /^\/(?:[a-z0-9-]+\/)*$/, `FAQ ${f.id} 链接 ${l.url}`);
        assert.ok(liveUrls.has(l.url), `FAQ ${f.id} 链接到未登记页面 ${l.url}`);
        assert.ok(l.text?.trim(), `FAQ ${f.id} 链接 ${l.url} 缺少锚文本`);
      }
    }
  });

  test('FAQ 不引用“34 家”等站外样本，不用绝对化承诺', () => {
    for (const f of faqs) {
      const t = `${f.question}\n${f.answer}`;
      assert.doesNotMatch(t, /(?<!\d)34\s*家/, `FAQ ${f.id}`);
      assert.doesNotMatch(t, /永不掉线|闭眼入|必买|100%稳定|全网第一/, `FAQ ${f.id}`);
    }
  });
});

describe('ARTICLE-REGISTRY 与 src/content/articles', () => {
  const dir = abs('src/content/articles');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.mdx?$/.test(f)) : [];
  const fm = new Map(files.map((f) => [f.replace(/\.mdx?$/, ''), frontmatter(path.join(dir, f))]));

  test('候选与发布计数正确；候选文章没有 URL', () => {
    assert.equal(ARTICLES.totalCandidates, ARTICLES.articles.length);
    assert.equal(ARTICLES.published, ARTICLES.articles.filter((a) => a.status === 'published').length);
    for (const a of ARTICLES.articles) {
      assert.ok(['published', 'candidate'].includes(a.status), `${a.articleId} status=${a.status}`);
      if (a.status === 'candidate') assert.equal(a.url, null, `候选文章 ${a.articleId} 不应有 URL`);
    }
  });

  test('已发布文章都有对应的 Markdown 文件并登记为可收录页面', () => {
    for (const a of ARTICLES.articles.filter((x) => x.status === 'published')) {
      const m = a.url?.match(/^\/articles\/([a-z0-9-]+)\/$/);
      assert.ok(m, `文章 ${a.articleId} 的 URL ${a.url}`);
      const slug = m[1];
      assert.ok(fm.has(slug), `缺少 src/content/articles/${slug}.md`);
      assert.equal(Number(fm.get(slug).articleId), a.articleId, `${slug} 的 articleId`);
      assert.ok(a.title && a.h1, `文章 ${a.articleId} 缺少标题`);
      const p = PAGE.pages.find((x) => x.url === a.url);
      assert.equal(p?.type, 'article', `${a.url} 未登记为文章页`);
      assert.equal(p?.indexStatus, 'index', a.url);
      assert.equal(META[a.url]?.title, a.title, `${a.url} title`);
    }
  });

  test('非草稿的文章文件都已登记发布，草稿不登记；articleId 唯一且在候选列表内', () => {
    const published = new Set(ARTICLES.articles.filter((a) => a.status === 'published').map((a) => a.url));
    const ids = new Set();
    const candidateIds = new Set(ARTICLE_CANDIDATES.map(([id]) => id));
    for (const [slug, f] of fm) {
      assert.ok(f, `${slug} 缺少 frontmatter`);
      const id = Number(f.articleId);
      assert.ok(candidateIds.has(id), `${slug} 的 articleId ${f.articleId} 不在候选列表内`);
      assert.ok(!ids.has(id), `articleId ${id} 被多篇文章使用`);
      ids.add(id);
      const url = `/articles/${slug}/`;
      if (f.draft === 'true') assert.ok(!published.has(url) && !allUrls.has(url), `草稿 ${slug} 不应登记`);
      else assert.ok(published.has(url), `${slug} 未登记为已发布（运行 npm run data）`);
    }
  });
});

describe('SEO-CANNIBALIZATION.json 自检结果', () => {
  test('无重复关键词、编号缺口、重复 Title/H1/Description，核心词归首页', () => {
    const c = CANNIBAL.checks;
    for (const k of ['duplicateKeywords', 'keywordIdGaps', 'duplicateTitles', 'duplicateH1', 'duplicateDescriptions', 'keywordsPointingToMissingPage']) assert.deepEqual(c[k], [], k);
    assert.equal(c.homeOwnsCore, true);
  });
});

describe('元数据中的数字与资料一致（资料更新后需同步 seo-source.mjs）', () => {
  test('品牌页 Title / Description 提到的金额、流量与节点数都能在该品牌资料中找到', () => {
    for (const b of BRANDS) {
      const meta = BRAND_META[b.id];
      const text = `${meta.title}｜${meta.description}`;
      const plans = PLANS.filter((p) => p.brandId === b.id);
      const prices = new Set(plans.flatMap((p) => [...Object.values(p.prices), ...(p.oneTimePrice != null ? [p.oneTimePrice] : [])]));
      const gbs = new Set(plans.map((p) => p.trafficGB).filter((v) => v != null));
      const nodes = new Set(BENCHMARKS.filter((t) => t.brandId === b.id && t.summary).map((t) => t.summary.nodes));
      for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*元/g)) assert.ok(prices.has(Number(m[1])), `${b.id}：元数据中的「${m[0]}」不是该品牌任何套餐的价格`);
      for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*(GB|TB)/gi)) {
        const gb = Number(m[1]) * (/tb/i.test(m[2]) ? 1000 : 1);
        assert.ok(gbs.has(gb), `${b.id}：元数据中的「${m[0]}」不是该品牌任何套餐的流量`);
      }
      for (const m of text.matchAll(/(\d+)\s*个节点/g)) assert.ok(nodes.has(Number(m[1])), `${b.id}：元数据中的「${m[0]}」与实测记录不符`);
    }
  });

  test('页面元数据中的“N 家（机场）品牌”等于已收录品牌数，“TOP N”不超过品牌数', () => {
    for (const [url, m] of Object.entries(META)) {
      const t = textsOf(m);
      for (const x of t.matchAll(/(\d+)\s*家(?:机场)?品牌/g)) assert.equal(Number(x[1]), BRANDS.length, `${url}：「${x[0]}」`);
      for (const x of t.matchAll(/TOP\s*(\d+)/gi)) assert.ok(Number(x[1]) <= BRANDS.length, `${url}：「${x[0]}」超过已收录的 ${BRANDS.length} 家`);
    }
  });
});
