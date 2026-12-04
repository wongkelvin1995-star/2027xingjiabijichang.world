#!/usr/bin/env node
// 构建后站点审计：只读检查 dist/，对照 seo-planning/*.json 与 data/*.json。无外部依赖。
//
// 用法：
//   node scripts/audit-site.mjs              分组输出可读摘要
//   node scripts/audit-site.mjs --json       只输出 JSON（与 reports/AUDIT-RESULT.json 相同）
//   node scripts/audit-site.mjs --dist out   指定构建目录（默认 dist）
//   node scripts/audit-site.mjs --out f.json 指定结果文件（默认 reports/AUDIT-RESULT.json）
//
// 存在任何 ERROR 级问题时退出码为 1，否则为 0。
// 结果写入 reports/AUDIT-RESULT.json。输出不含时间戳，页面按 URL 排序，同一份构建重复运行结果相同。
// 检查项编号与任务清单对应（a–q）；带“补充”字样的为额外的规则检查，依据见 CLAUDE.md。
// 注意：dist 必须是用当前注册表构建的产物；注册表（FAQ、文章、页面）更新后未重新构建，会被报告为不一致。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const JSON_ONLY = argv.includes('--json');
const flagValue = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};
const DIST = path.resolve(ROOT, flagValue('--dist', 'dist'));
const DIST_LABEL = path.relative(ROOT, DIST).split(path.sep).join('/') || '.';
const REPORT_FILE = path.resolve(ROOT, flagValue('--out', path.join('reports', 'AUDIT-RESULT.json')));

// ---------------------------------------------------------------- 阈值与常量
const MAX_ITEMS = 50; // JSON 中每项最多保留的明细条数
const CONSOLE_ITEMS = 8; // 控制台每项最多打印的明细条数
const DESC_MIN = 50;
const DESC_MAX = 130;
const THIN_HAN = 600;
const IMG_MAX_BYTES = 400 * 1024;
const SIM = { general: { warn: 0.55, error: 0.75 }, brand: { warn: 0.8, error: 0.92 } };
const SHINGLE = 5;
const SHINGLE_CAP = 40000; // 单页 shingle 超过此数量时，对全部页面使用同一取模抽样
const CORE_KEYWORDS = ['性价比机场', '2027 性价比机场', '性价比机场 2027'];
const CORE_TERM = '性价比机场';
// 这些页面的 Title 以站名“｜性价比机场 2027”结尾，H1 也可能出现站名，不算抢首页主词
// 2026-12-04 起取消站务页的站名后缀豁免：核心词“性价比机场”只允许出现在首页的 Title / H1
const FORBIDDEN_LD_TYPES = new Set(['AggregateRating', 'Review', 'Offer', 'AggregateOffer', 'Product']);
const REQUIRED_REL = ['sponsored', 'nofollow', 'noopener'];
const RELATED_SECTION_RE = /<section\b(?:[^>"']|"[^"]*"|'[^']*')*aria-labelledby=["']related-title["'](?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/section\s*>/gi;

const MOJIBAKE = [
  { re: /�/, label: 'U+FFFD 替换字符' },
  { re: /锟斤拷/, label: '“锟斤拷”' },
  { re: /鈥/, label: '“鈥”（UTF-8 标点被按 GBK 解码）' },
  { re: /â€/, label: '“â€”（UTF-8 标点被按 Latin-1 解码）' },
  { re: /Ã[\u0080-¿]/, label: '“Ã¤ / Ã¥ / Ã¦”类双重编码' },
  { re: /[äåæçè][\u0080-¿]/, label: '中文 UTF-8 字节被按 Latin-1 解码（如“ä¸”）' },
];
const LEAK_LITERALS = ['{fmt', '{stats', '${', '[object Object]', '¥null', '¥undefined', '¥NaN'];
const LEAK_REGEXES = [
  { re: /null\s*(?:GB|TB|元|\/月|\/GB)/, label: 'null 数值（如“null GB”）' },
  { re: /(?<![A-Za-z0-9_$])undefined(?![A-Za-z0-9_$])/, label: 'undefined' },
  { re: /(?<![A-Za-z0-9_$])NaN(?![A-Za-z0-9_$])/, label: 'NaN' },
  { re: /(?<![A-Za-z0-9_$])-?Infinity(?![A-Za-z0-9_$])/, label: 'Infinity' },
];
const SUSPICIOUS = [
  { re: /(?<![A-Za-z0-9_$])null(?![A-Za-z0-9_$])/, label: '独立的 null' },
  { re: /\{\s*[A-Za-z_$][\w$]*(?:\.[\w$]+)*\s*[}(]/, label: '疑似未渲染的 {表达式}' },
];
const PUNCT_ISSUES = [
  { re: /[。，、；：]{2,}|，。|、。|。，/g, label: '重复或冲突的标点' },
  { re: /（\s*）|\(\s*\)|「\s*」/g, label: '空括号' },
];
// “低于中位数 ¥0.000/GB”“少付 ¥0”这类差额四舍五入为零却仍写高低的表述
const ZERO_DIFF = /(低于|高于|少付|多付|节省|省下|便宜|贵出?)[^，。；\s]{0,8}\s?¥0(?:\.0+)?(?!\.?\d)/g;
const BANNED_WARN = [
  /最好的/, /全网第一/, /最快/, /最稳/, /永不掉线/, /闭眼入/, /必买/, /100\s*%\s*稳定/, /稳定不掉线/, /保证可用/,
  // 补充（CLAUDE.md 第 6、7 条）：身份暗示与虚假动态
  /官网认证|官方认证|官方授权/, /实时状态|在线状态|实时监控/,
];
const BANNED_ERROR = [{ re: /(?<!\d)34\s*家/, label: '“34 家”站外样本' }];

// ---------------------------------------------------------------- 检查项登记
const CHECKS = [];
const CHECK_BY_ID = new Map();
function def(id, level, title) {
  const c = { id, level, title, count: 0, items: [] };
  CHECKS.push(c);
  CHECK_BY_ID.set(id, c);
}
function add(id, item) {
  const c = CHECK_BY_ID.get(id);
  if (!c) throw new Error(`未登记的检查项：${id}`);
  c.count++;
  if (c.items.length < MAX_ITEMS) c.items.push(item);
}

def('a1', 'ERROR', '注册表页面（index / noindex）在 dist 中缺少构建文件');
def('a2', 'ERROR', 'dist 中存在未登记的 HTML 页面');
def('a3', 'ERROR', '注册表之间不一致（PAGE / TITLE / ARTICLE / INTERNAL-LINKS）');
def('b1', 'ERROR', '<title> 与注册表不一致');
def('b2', 'ERROR', 'meta description 与注册表不一致');
def('b3', 'ERROR', '页面 H1 数量不是 1');
def('b4', 'ERROR', 'H1 文本与注册表不一致');
def('b5', 'ERROR', 'canonical 缺失、重复或与注册表不一致');
def('b6', 'ERROR', 'robots meta 与收录状态不符');
def('b7', 'ERROR', '<html lang> 不是 zh-CN');
def('b8', 'ERROR', 'og:title / og:description / og:url 缺失或与注册表不一致');
def('b9', 'ERROR', '页面缺少 <main> 主体区域（补充）');
def('c1', 'ERROR', 'Title 在多个页面重复');
def('c2', 'ERROR', 'Description 在多个页面重复');
def('c3', 'ERROR', 'H1 在多个页面重复');
def('c4', 'WARN', `Description 长度不在 ${DESC_MIN}–${DESC_MAX} 字之间`);
def('d1', 'ERROR', 'KEYWORD-MAP 结构问题（数量、编号、重复关键词）');
def('d2', 'ERROR', '关键词目标页（primaryUrl）在 dist 中不存在');
def('d3', 'ERROR', '核心词（SSS）没有归属首页');
def('d4', 'ERROR', '非首页的 Title / H1 使用了“性价比机场”');
def('d5', 'ERROR', '首页可见文字缺少核心词');
def('d6', 'WARN', '其他页面的 Title / H1 包含别页的主关键词（补充）');
def('d7', 'ERROR', '关键词目标页未在注册表登记');
def('e1', 'ERROR', 'sitemap.xml 与可收录页面集合不一致');
def('e2', 'ERROR', 'sitemap.xml 中的 URL 没有对应的构建页面');
def('e3', 'ERROR', 'sitemap.xml 的 lastmod 缺失或不是 YYYY-MM-DD');
def('e4', 'WARN', 'sitemap.xml 的 lastmod 与注册表不一致');
def('e5', 'ERROR', 'robots.txt 问题');
def('f1', 'ERROR', '站内链接或资源指向不存在的文件');
def('f2', 'ERROR', '站内链接格式不规范（目录缺少结尾斜杠 / 相对路径）');
def('f3', 'WARN', '锚点链接找不到对应的 id');
def('f4', 'WARN', '可收录页面没有任何站内入链（孤立页面，补充）');
def('f5', 'WARN', '页面没有渲染 INTERNAL-LINKS 登记的相关页面链接（补充）');
def('f6', 'WARN', '/articles/ 没有链接全部已发布文章（补充）');
def('g1', 'ERROR', '外部链接的 rel 缺少 sponsored / nofollow / noopener');
def('g2', 'WARN', '外部链接不是 data/brands.json 登记的推广链接');
def('g3', 'WARN', '外部链接没有 target="_blank"（补充，CLAUDE.md 第 7 条）');
def('g4', 'WARN', '外部推广链接附近没有“推广链接”字样（补充，CLAUDE.md 第 7 条）');
def('h1', 'ERROR', '<img> 缺少非空 alt 或有效的 width / height');
def('h2', 'ERROR', '引用的本地图片文件不存在');
def('h3', 'WARN', '图片文件超过 400 KB');
def('i1', 'ERROR', 'JSON-LD 无法解析');
def('i2', 'ERROR', 'JSON-LD 缺少 @context 或 @type');
def('i3', 'ERROR', 'JSON-LD 出现禁用类型（AggregateRating / Review / Offer / Product）');
def('i4', 'ERROR', 'BreadcrumbList 的条目 URL 不存在或顺序错误');
def('i5', 'ERROR', 'FAQPage 的问题没有出现在页面可见文字中');
def('i6', 'WARN', 'FAQPage 的答案没有出现在页面可见文字中（补充）');
def('i7', 'WARN', '同一页面输出了多个 FAQPage（补充）');
def('j1', 'ERROR', '可见文字出现乱码');
def('j2', 'ERROR', '模板代码或空值泄漏到可见文字');
def('j3', 'WARN', '可见文字出现疑似未渲染的表达式或独立 null（补充）');
def('j4', 'WARN', '正文出现重复标点或空括号（补充）');
def('j5', 'WARN', '差额为零却写成“低于 / 高于 / 少付”等（补充）');
def('k1', 'WARN', '绝对化、促销或身份暗示用语');
def('k2', 'ERROR', '引用站外样本数量（“34 家”）');
def('l1', 'ERROR', '品牌页缺少套餐价格（按 fmtCNY 格式比对）');
def('l2', 'ERROR', '品牌页缺少资料中的优惠码');
def('l3', 'ERROR', '品牌页缺少与 data/brands.json 一致的推广链接');
def('m1', 'ERROR', 'FAQ 注册表问题（数量、编号、问题、归属页）');
def('m2', 'ERROR', 'FAQ 问题没有出现在归属页');
def('m3', 'WARN', 'FAQ 归属页的 FAQPage 结构化数据不含该问题（补充）');
def('m4', 'WARN', 'FAQ 延伸阅读链接指向未登记页面（补充）');
def('n1', 'ERROR', '正文高度重复（Jaccard 达到错误阈值）');
def('n2', 'WARN', '正文相似度偏高（Jaccard 达到警告阈值）');
def('n3', 'INFO', '正文相似度最高的 10 组页面');
def('o1', 'WARN', `可收录页面正文汉字少于 ${THIN_HAN} 字`);
def('p1', 'ERROR', 'noindex / draft 页面出现在 sitemap.xml');
def('p2', 'ERROR', 'draft 页面仍被构建');
def('q1', 'WARN', '标题层级跳级');
def('q2', 'WARN', '页面 H2 少于 2 个');
def('q3', 'WARN', '空标题（补充）');

// ---------------------------------------------------------------- 通用工具
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const nows = (s) => String(s ?? '').replace(/\s+/g, '');
const normKey = (s) => nows(String(s ?? '').normalize('NFKC')).toLowerCase();
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const clip = (s, n = 80) => (s.length > n ? `${s.slice(0, n)}…` : s);
const charLen = (s) => [...String(s ?? '')].length;
const round3 = (n) => Math.round(n * 1000) / 1000;

function snippet(text, index, len, pad = 24) {
  const start = Math.max(0, index - pad);
  const end = Math.min(text.length, index + len + pad);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ',
  hellip: '…', mdash: '—', ndash: '–', middot: '·', bull: '•', yen: '¥', times: '×', divide: '÷', laquo: '«', raquo: '»',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', copy: '©', reg: '®', trade: '™', deg: '°', plusmn: '±', le: '≤', ge: '≥',
  rarr: '→', larr: '←', uarr: '↑', darr: '↓',
};
function decodeEntities(s) {
  return String(s ?? '').replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([A-Za-z][A-Za-z0-9]*));/g, (m, dec, hex, name) => {
    if (dec || hex) {
      const cp = dec ? Number(dec) : parseInt(hex, 16);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }
    return Object.hasOwn(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : m;
  });
}

// 行内元素去掉标签后不留空格，块级元素换成空格，避免把相邻的中文词拆开或把两段文字粘在一起
const INLINE_TAGS = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'data', 'dfn', 'em', 'i', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr', 'label', 'output']);
const TAG_RE = /<([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
const ANY_TAG_RE = /<\/?([a-zA-Z][\w:-]*)(?:[^>"']|"[^"]*"|'[^']*')*>/g;
function htmlToText(html) {
  const stripped = String(html ?? '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(ANY_TAG_RE, (_, tag) => (INLINE_TAGS.has(tag.toLowerCase()) ? '' : ' '));
  return squash(decodeEntities(stripped));
}
function parseAttrs(s) {
  const out = {};
  const re = /([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(String(s ?? '')))) {
    const k = m[1].toLowerCase();
    if (!Object.hasOwn(out, k)) out[k] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return out;
}
const relTokens = (v) => new Set(String(v ?? '').toLowerCase().split(/\s+/).filter(Boolean));

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// ---------------------------------------------------------------- 输入
const problemsLoading = [];
function readJSON(rel, fallback) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) {
    problemsLoading.push(`缺少 ${rel}`);
    return fallback;
  }
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    problemsLoading.push(`${rel} 无法解析：${e.message}`);
    return fallback;
  }
}
const TITLE_REG = readJSON('seo-planning/TITLE-REGISTRY.json', { site: {}, pages: {} });
const PAGE_REG = readJSON('seo-planning/PAGE-REGISTRY.json', { pages: [] });
const KEYWORD_MAP = readJSON('seo-planning/KEYWORD-MAP.json', { keywords: [] });
const FAQ_REG = readJSON('seo-planning/FAQ-REGISTRY.json', { faqs: [] });
const LINK_REG = readJSON('seo-planning/INTERNAL-LINKS.json', { links: [] });
const ARTICLE_REG = readJSON('seo-planning/ARTICLE-REGISTRY.json', { articles: [] });
const BRANDS = readJSON('data/brands.json', []);
const PLANS = readJSON('data/plans.json', []);
const DISCOUNTS = readJSON('data/discounts.json', []);

const SITE_URL = String(TITLE_REG.site?.url || PAGE_REG.site?.url || 'https://2027xingjiabijichang.world').replace(/\/+$/, '');
const SITE_HOST = new URL(SITE_URL).host;
const TITLE_PAGES = TITLE_REG.pages ?? {};
const REG_PAGES = [...(PAGE_REG.pages ?? [])].sort((a, b) => cmp(a.url, b.url));
const REG_BY_URL = new Map(REG_PAGES.map((p) => [p.url, p]));
const LIVE_URLS = REG_PAGES.filter((p) => p.indexStatus === 'index' || p.indexStatus === 'noindex').map((p) => p.url);
const AFFILIATE_URLS = new Set(BRANDS.map((b) => b.affiliateUrl).filter(Boolean));
// 站方自己的社群链接（scripts/seo-source.mjs 的 SITE.telegram）：不是推广链接，要求 nofollow noopener 与新窗口，不要求 sponsored 与“推广链接”字样
const OWNED_URLS = new Set([TITLE_REG.site?.telegram].filter(Boolean));
const OWNED_REL = ['nofollow', 'noopener'];
// 资料里的品牌名、套餐名本身可能含 Infinity 之类的英文词（如跨界云「无界 Infinity」），比对空值泄漏前先从文字中去掉
const DATA_NAMES = [...new Set([
  ...BRANDS.flatMap((b) => [b.name, b.display, b.cnName, b.enName]),
  ...PLANS.map((p) => p.name),
].filter((s) => typeof s === 'string' && LEAK_REGEXES.some((x) => x.re.test(s))))].sort((a, b) => b.length - a.length);
const withoutDataNames = (text) => DATA_NAMES.reduce((t, n) => t.split(n).join(' '), text);

// 与 src/lib/pricing.ts 的 fmtCNY 保持同一实现：优先直接导入源码，失败时使用同逻辑的本地副本
const roundTo = (n, d = 2) => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;
let fmtCNY = (n, d) => {
  if (n == null || Number.isNaN(n)) return '—';
  const digits = d ?? (Number.isInteger(roundTo(n, 2)) ? 0 : 2);
  return `¥${roundTo(n, digits).toFixed(digits)}`;
};
let FMT_SOURCE = 'scripts/audit-site.mjs（本地副本）';
try {
  const pricing = await import(pathToFileURL(path.join(ROOT, 'src', 'lib', 'pricing.ts')).href);
  if (typeof pricing.fmtCNY === 'function') {
    fmtCNY = pricing.fmtCNY;
    FMT_SOURCE = 'src/lib/pricing.ts';
  }
} catch {
  /* 旧版 Node 无法直接加载 .ts 时使用本地副本 */
}
const CYCLE_LABEL = { monthly: '月付', quarterly: '季付', semiannual: '半年付', annual: '年付', biennial: '两年付', triennial: '三年付' };

// ---------------------------------------------------------------- dist 文件与页面解析
const FILES = new Set(); // dist 内的相对路径（/ 分隔，区分大小写）
const FILE_SIZES = new Map();
function walk(dir, prefix = '') {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => cmp(a.name, b.name));
  for (const e of entries) {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, rel);
    else if (e.isFile()) {
      FILES.add(rel);
      FILE_SIZES.set(rel, fs.statSync(full).size);
    }
  }
}
const relToUrl = (rel) => (rel === 'index.html' ? '/' : rel.endsWith('/index.html') ? `/${rel.slice(0, -'index.html'.length)}` : `/${rel}`);
const urlToRel = (url) => `${url.replace(/^\/+/, '')}index.html`;
const pageBuilt = (url) => FILES.has(urlToRel(url));

/** 把站内路径解析到 dist 文件：{ ok, rel, noSlash } */
function resolvePath(p) {
  let dec = p;
  try {
    dec = decodeURIComponent(p);
  } catch {
    /* 保留原样 */
  }
  const rel = dec.replace(/^\/+/, '');
  if (rel.split('/').includes('..')) return { ok: false };
  if (dec.endsWith('/')) {
    const f = `${rel}index.html`;
    return FILES.has(f) ? { ok: true, rel: f } : { ok: false };
  }
  if (FILES.has(rel)) return { ok: true, rel };
  if (FILES.has(`${rel}/index.html`)) return { ok: false, noSlash: true, rel: `${rel}/index.html` };
  return { ok: false };
}

/** 链接分类：fragment / internal / external / relative / other */
function classifyHref(raw) {
  const href = String(raw ?? '').trim();
  if (!href) return { kind: 'empty' };
  if (href.startsWith('#')) return { kind: 'fragment', hash: href.slice(1) };
  if (/^(mailto|tel|sms|javascript|data|blob):/i.test(href)) return { kind: 'other' };
  const abs = href.startsWith('//') ? `https:${href}` : href;
  if (/^[a-z][a-z0-9+.-]*:/i.test(abs)) {
    if (!/^https?:/i.test(abs)) return { kind: 'other' };
    let u;
    try {
      u = new URL(abs);
    } catch {
      return { kind: 'invalid' };
    }
    if (u.host === SITE_HOST) return { kind: 'internal', path: u.pathname, hash: u.hash.slice(1), absolute: true };
    return { kind: 'external', url: href, host: u.host };
  }
  if (href.startsWith('/')) {
    const m = href.match(/^([^?#]*)(\?[^#]*)?(#.*)?$/);
    return { kind: 'internal', path: m[1] || '/', hash: (m[3] || '').slice(1) };
  }
  return { kind: 'relative', href };
}

function parsePage(rel) {
  const raw = fs.readFileSync(path.join(DIST, rel), 'utf8');
  const scripts = [];
  let clean = raw.replace(/<!--[\s\S]*?-->/g, ' ');
  clean = clean.replace(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi, (_, a, c) => {
    scripts.push({ attrs: parseAttrs(a), content: c });
    return `<script${a}></script>`;
  });
  clean = clean.replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ');
  const tags = [];
  for (const m of clean.matchAll(TAG_RE)) tags.push({ name: m[1].toLowerCase(), attrs: parseAttrs(m[2]), index: m.index });

  const body = (clean.match(/<body\b[^>]*>([\s\S]*)<\/body\s*>/i) || [])[1] ?? clean;
  const mainM = body.match(/<main\b[^>]*>([\s\S]*?)<\/main\s*>/i);
  const mainCore = mainM ? mainM[1].replace(RELATED_SECTION_RE, ' ') : '';
  const titleM = clean.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);
  const metaBy = (key, val) => tags.find((t) => t.name === 'meta' && String(t.attrs[key] ?? '').toLowerCase() === val);
  const headings = [...body.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi)].map((m) => ({ level: Number(m[1]), text: htmlToText(m[2]) }));
  const ids = new Set();
  for (const t of tags) {
    if (t.attrs.id) ids.add(t.attrs.id);
    if (t.name === 'a' && t.attrs.name) ids.add(t.attrs.name);
  }
  const url = relToUrl(rel);
  return {
    rel, url, raw, clean, body, scripts, tags, ids, headings,
    hasMain: Boolean(mainM),
    title: titleM ? squash(decodeEntities(titleM[1].replace(/<[^>]*>/g, ''))) : null,
    description: metaBy('name', 'description')?.attrs.content ?? null,
    robots: metaBy('name', 'robots')?.attrs.content ?? null,
    ogTitle: metaBy('property', 'og:title')?.attrs.content ?? null,
    ogDescription: metaBy('property', 'og:description')?.attrs.content ?? null,
    ogUrl: metaBy('property', 'og:url')?.attrs.content ?? null,
    lang: tags.find((t) => t.name === 'html')?.attrs.lang ?? null,
    canonicals: tags.filter((t) => t.name === 'link' && relTokens(t.attrs.rel).has('canonical')).map((t) => t.attrs.href ?? ''),
    h1s: headings.filter((h) => h.level === 1).map((h) => h.text),
    bodyText: htmlToText(body),
    mainText: htmlToText(mainCore),
  };
}

// ---------------------------------------------------------------- 运行
const PAGES = [];
const PAGE_BY_URL = new Map();
const PAGE_BY_REL = new Map();
let distOk = fs.existsSync(DIST) && fs.statSync(DIST).isDirectory();

if (!distOk) {
  add('a1', { msg: `${DIST_LABEL}/ 不存在，请先运行 npm run build` });
} else {
  walk(DIST);
  for (const rel of [...FILES].filter((f) => f.endsWith('.html')).sort(cmp)) {
    const pg = parsePage(rel);
    PAGES.push(pg);
    PAGE_BY_URL.set(pg.url, pg);
    PAGE_BY_REL.set(rel, pg);
  }
  PAGES.sort((a, b) => cmp(a.url, b.url));
}
const REG_BUILT = PAGES.filter((p) => REG_BY_URL.has(p.url) && REG_BY_URL.get(p.url).indexStatus !== 'draft');

/** Title / Description / H1 的实际值：已构建页面取 dist，未构建页面取注册表 */
function effective(url) {
  const m = TITLE_PAGES[url] ?? {};
  const pg = PAGE_BY_URL.get(url);
  return {
    title: pg?.title ?? m.title ?? null,
    description: pg?.description ?? m.description ?? null,
    h1: pg ? (pg.h1s[0] ?? null) : (m.h1 ?? null),
    built: Boolean(pg),
  };
}

// a. 注册表与 dist 对照
function checkRegistry() {
  for (const msg of problemsLoading) add('a3', { msg });
  for (const p of REG_PAGES) {
    if (!/^\/(?:[^/]+\/)*$/.test(p.url)) add('a3', { page: p.url, msg: 'URL 必须以 / 开头并以 / 结尾' });
    if (p.indexStatus === 'draft') continue;
    if (distOk && !pageBuilt(p.url)) add('a1', { page: p.url, msg: `缺少 ${DIST_LABEL}/${urlToRel(p.url)}（${p.indexStatus}）` });
    const t = TITLE_PAGES[p.url];
    if (!t) add('a3', { page: p.url, msg: 'PAGE-REGISTRY 中的页面不在 TITLE-REGISTRY' });
    else {
      if (t.indexStatus !== p.indexStatus) add('a3', { page: p.url, msg: `收录状态不一致：PAGE=${p.indexStatus}，TITLE=${t.indexStatus}` });
      if (t.canonical !== `${SITE_URL}${p.url}`) add('a3', { page: p.url, msg: `TITLE-REGISTRY canonical「${t.canonical}」应为「${SITE_URL}${p.url}」` });
    }
    if (p.canonical && p.canonical !== `${SITE_URL}${p.url}`) add('a3', { page: p.url, msg: `PAGE-REGISTRY canonical「${p.canonical}」应为「${SITE_URL}${p.url}」` });
    if (p.parent && !REG_BY_URL.has(p.parent)) add('a3', { page: p.url, msg: `父页面 ${p.parent} 未登记` });
  }
  for (const url of Object.keys(TITLE_PAGES).sort(cmp)) if (!REG_BY_URL.has(url)) add('a3', { page: url, msg: 'TITLE-REGISTRY 中的页面不在 PAGE-REGISTRY' });
  if (typeof PAGE_REG.total === 'number' && PAGE_REG.total !== REG_PAGES.length) add('a3', { msg: `PAGE-REGISTRY total=${PAGE_REG.total}，实际 ${REG_PAGES.length} 条` });
  const idx = REG_PAGES.filter((p) => p.indexStatus === 'index').length;
  if (typeof PAGE_REG.indexable === 'number' && PAGE_REG.indexable !== idx) add('a3', { msg: `PAGE-REGISTRY indexable=${PAGE_REG.indexable}，实际 ${idx} 条` });
  for (const a of ARTICLE_REG.articles ?? []) {
    if (a.status !== 'published') continue;
    if (!a.url || !REG_BY_URL.has(a.url)) add('a3', { page: a.url ?? `article-${a.articleId}`, msg: `已发布文章 ${a.articleId} 未在 PAGE-REGISTRY 登记` });
  }
  for (const l of LINK_REG.links ?? []) {
    for (const u of l.related ?? []) {
      const r = REG_BY_URL.get(u);
      if (!r) add('a3', { page: l.url, msg: `INTERNAL-LINKS 相关页面 ${u} 未登记` });
      else if (r.indexStatus === 'draft') add('a3', { page: l.url, msg: `INTERNAL-LINKS 相关页面 ${u} 是 draft` });
    }
  }
  for (const pg of PAGES) {
    if (pg.url === '/404.html') continue;
    if (!REG_BY_URL.has(pg.url)) add('a2', { page: pg.url, msg: `${DIST_LABEL}/${pg.rel} 没有对应的注册表条目` });
  }
}

// b. 单页元数据
function checkHead() {
  for (const pg of PAGES) {
    if (pg.url === '/404.html') {
      if (!/noindex/i.test(pg.robots ?? '')) add('b6', { page: pg.url, msg: `404 页面 robots 应含 noindex，实际「${pg.robots ?? '缺失'}」` });
      if ((pg.lang ?? '').toLowerCase() !== 'zh-cn') add('b7', { page: pg.url, msg: `lang=「${pg.lang ?? '缺失'}」` });
      continue;
    }
    const reg = REG_BY_URL.get(pg.url);
    const m = TITLE_PAGES[pg.url];
    if (!reg || reg.indexStatus === 'draft' || !m) continue;
    if (pg.title !== squash(m.title)) add('b1', { page: pg.url, msg: `「${pg.title ?? '缺失'}」≠ 注册表「${m.title}」` });
    if (squash(pg.description) !== squash(m.description)) add('b2', { page: pg.url, msg: `「${clip(squash(pg.description) || '缺失')}」≠ 注册表「${clip(m.description)}」` });
    if (pg.h1s.length !== 1) add('b3', { page: pg.url, msg: `H1 共 ${pg.h1s.length} 个${pg.h1s.length ? `：${pg.h1s.map((h) => `「${clip(h, 30)}」`).join('、')}` : ''}` });
    if (pg.h1s.length >= 1 && pg.h1s[0] !== squash(m.h1)) add('b4', { page: pg.url, msg: `「${pg.h1s[0]}」≠ 注册表「${m.h1}」` });
    if (pg.canonicals.length !== 1) add('b5', { page: pg.url, msg: `canonical 共 ${pg.canonicals.length} 个` });
    else if (pg.canonicals[0] !== m.canonical) add('b5', { page: pg.url, msg: `「${pg.canonicals[0]}」≠ 注册表「${m.canonical}」` });
    const robots = squash(pg.robots).toLowerCase();
    if (reg.indexStatus === 'index' && !(/^index\b/.test(robots) && !robots.includes('noindex'))) add('b6', { page: pg.url, msg: `可收录页面 robots=「${pg.robots ?? '缺失'}」，应以 index 开头` });
    if (reg.indexStatus === 'noindex' && !robots.includes('noindex')) add('b6', { page: pg.url, msg: `noindex 页面 robots=「${pg.robots ?? '缺失'}」` });
    if ((pg.lang ?? '').toLowerCase() !== 'zh-cn') add('b7', { page: pg.url, msg: `lang=「${pg.lang ?? '缺失'}」` });
    if (!squash(pg.ogTitle)) add('b8', { page: pg.url, msg: '缺少 og:title' });
    else if (m.ogTitle && squash(pg.ogTitle) !== squash(m.ogTitle)) add('b8', { page: pg.url, msg: `og:title「${clip(pg.ogTitle)}」≠ 注册表「${clip(m.ogTitle)}」` });
    if (!squash(pg.ogDescription)) add('b8', { page: pg.url, msg: '缺少 og:description' });
    else if (m.ogDescription && squash(pg.ogDescription) !== squash(m.ogDescription)) add('b8', { page: pg.url, msg: `og:description 与注册表不一致` });
    if (pg.ogUrl != null && pg.ogUrl !== m.canonical) add('b8', { page: pg.url, msg: `og:url「${pg.ogUrl}」≠ canonical「${m.canonical}」` });
    if (!pg.hasMain) add('b9', { page: pg.url, msg: '没有 <main>' });
  }
}

// c. 重复与长度
function checkDuplicates() {
  const urls = Object.keys(TITLE_PAGES).filter((u) => REG_BY_URL.get(u)?.indexStatus !== 'draft').sort(cmp);
  for (const [field, id] of [['title', 'c1'], ['description', 'c2'], ['h1', 'c3']]) {
    const seen = new Map();
    for (const u of urls) {
      const v = effective(u)[field];
      if (!v) continue;
      const k = normKey(v);
      if (!seen.has(k)) seen.set(k, { value: v, urls: [] });
      seen.get(k).urls.push(u);
    }
    for (const { value, urls: us } of seen.values()) if (us.length > 1) add(id, { msg: `「${clip(value, 60)}」出现在 ${us.length} 个页面：${us.join('、')}`, pages: us });
  }
  for (const u of urls) {
    const d = effective(u).description;
    const len = charLen(squash(d));
    if (len < DESC_MIN || len > DESC_MAX) add('c4', { page: u, msg: `description ${len} 字` });
  }
}

// d. 关键词归属
function checkKeywords() {
  const kws = KEYWORD_MAP.keywords ?? [];
  if (kws.length !== 300) add('d1', { msg: `关键词共 ${kws.length} 条，应为 300` });
  if (KEYWORD_MAP.total != null && KEYWORD_MAP.total !== kws.length) add('d1', { msg: `total=${KEYWORD_MAP.total} 与实际条数 ${kws.length} 不符` });
  const ids = new Map();
  const norms = new Map();
  for (const k of kws) {
    if (!/^\d{3}$/.test(String(k.keywordId))) add('d1', { msg: `编号格式错误：${k.keywordId}（${k.keyword}）` });
    if (ids.has(k.keywordId)) add('d1', { msg: `编号重复：${k.keywordId}（${ids.get(k.keywordId)} / ${k.keyword}）` });
    ids.set(k.keywordId, k.keyword);
    const n = normKey(k.keyword);
    if (!n) add('d1', { msg: `编号 ${k.keywordId} 的关键词为空` });
    else if (norms.has(n)) add('d1', { msg: `关键词重复：「${k.keyword}」（${norms.get(n)} / ${k.keywordId}）` });
    else norms.set(n, k.keywordId);
  }
  for (let i = 1; i <= 300; i++) {
    const id = String(i).padStart(3, '0');
    if (!ids.has(id)) add('d1', { msg: `缺少编号 ${id}` });
  }
  const byUrl = new Map();
  for (const k of kws) {
    if (!byUrl.has(k.primaryUrl)) byUrl.set(k.primaryUrl, []);
    byUrl.get(k.primaryUrl).push(k.keywordId);
  }
  for (const [url, list] of [...byUrl.entries()].sort((a, b) => cmp(String(a[0]), String(b[0])))) {
    const reg = REG_BY_URL.get(url);
    if (!reg || reg.indexStatus === 'draft') add('d7', { page: url, msg: `${list.length} 个关键词（${list.slice(0, 6).join('、')}${list.length > 6 ? '…' : ''}）指向未登记或 draft 页面` });
    else if (distOk && !pageBuilt(url)) add('d2', { page: url, msg: `${list.length} 个关键词（${list.slice(0, 6).join('、')}${list.length > 6 ? '…' : ''}）的目标页未构建` });
  }
  for (const core of CORE_KEYWORDS) {
    const hits = kws.filter((k) => normKey(k.keyword) === normKey(core));
    if (!hits.length) add('d3', { msg: `核心词「${core}」未登记` });
    for (const k of hits) if (k.primaryUrl !== '/') add('d3', { msg: `核心词「${core}」（${k.keywordId}）指向 ${k.primaryUrl}` });
  }
  for (const k of kws) if (k.priority === 'SSS' && k.primaryUrl !== '/') add('d3', { msg: `SSS 关键词「${k.keyword}」指向 ${k.primaryUrl}` });

  const urls = Object.keys(TITLE_PAGES).filter((u) => REG_BY_URL.get(u)?.indexStatus !== 'draft').sort(cmp);
  for (const u of urls) {
    if (u === '/') continue;
    const e = effective(u);
    for (const [field, v] of [['Title', e.title], ['H1', e.h1]]) {
      if (v && nows(v).includes(CORE_TERM)) add('d4', { page: u, msg: `${field}「${v}」${e.built ? '' : '（注册表，页面未构建）'}` });
    }
  }
  // 只看 <main>：页头 Logo（“性价比机场”+“2027”）在每个页面都有，不能算首页正文覆盖了核心词
  const home = PAGE_BY_URL.get('/');
  if (home) {
    const t = nows(home.hasMain ? home.mainText : home.bodyText);
    for (const core of CORE_KEYWORDS) if (!t.includes(nows(core))) add('d5', { page: '/', msg: `首页正文（main）中没有「${core}」（忽略空格比对）` });
  }
  // 补充：主关键词只应出现在自己的目标页 Title / H1 中
  for (const k of kws) {
    if (k.primaryOrSecondary !== 'primary' || !k.keyword) continue;
    const kn = normKey(k.keyword);
    for (const u of urls) {
      if (u === k.primaryUrl) continue;
      const e = effective(u);
      const where = [['Title', e.title], ['H1', e.h1]].filter(([, v]) => v && normKey(v).includes(kn)).map(([f]) => f);
      if (where.length) add('d6', { page: u, msg: `${where.join(' 与 ')}包含 ${k.primaryUrl} 的主关键词「${k.keyword}」（${k.keywordId}）` });
    }
  }
}

// e / p. sitemap 与 robots
function checkSitemap() {
  const expected = new Map(REG_PAGES.filter((p) => p.indexStatus === 'index').map((p) => [`${SITE_URL}${p.url}`, p]));
  const byCanonical = new Map(REG_PAGES.map((p) => [`${SITE_URL}${p.url}`, p]));
  if (!FILES.has('sitemap.xml')) add('e1', { msg: `${DIST_LABEL}/sitemap.xml 不存在` });
  else {
    const xml = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
    if (!/<urlset\b[^>]*xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/.test(xml)) add('e1', { msg: 'sitemap.xml 缺少标准 urlset 命名空间' });
    const entries = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => ({
      loc: decodeEntities(squash((m[1].match(/<loc>([\s\S]*?)<\/loc>/) || [])[1] ?? '')),
      lastmod: (m[1].match(/<lastmod>([\s\S]*?)<\/lastmod>/) || [])[1]?.trim() ?? null,
    }));
    const seen = new Set();
    for (const e of entries) {
      if (seen.has(e.loc)) add('e1', { msg: `重复的 URL：${e.loc}` });
      seen.add(e.loc);
      const reg = byCanonical.get(e.loc);
      if (!reg) add('e1', { msg: `未登记的 URL：${e.loc}` });
      else if (reg.indexStatus !== 'index') add('p1', { page: reg.url, msg: `${reg.indexStatus} 页面出现在 sitemap.xml` });
      const c = classifyHref(e.loc);
      if (c.kind !== 'internal') add('e1', { msg: `不是本站 URL：${e.loc}` });
      else if (!resolvePath(c.path).ok) add('e2', { page: c.path, msg: `${e.loc} 没有对应的构建文件` });
      if (!e.lastmod) add('e3', { msg: `${e.loc} 缺少 lastmod` });
      else {
        const valid = /^\d{4}-\d{2}-\d{2}$/.test(e.lastmod) && !Number.isNaN(Date.parse(`${e.lastmod}T00:00:00Z`)) && new Date(`${e.lastmod}T00:00:00Z`).toISOString().slice(0, 10) === e.lastmod;
        if (!valid) add('e3', { msg: `${e.loc} 的 lastmod「${e.lastmod}」不是有效的 YYYY-MM-DD` });
        else if (reg?.lastmod && reg.lastmod !== e.lastmod) add('e4', { msg: `${e.loc}：sitemap ${e.lastmod}，注册表 ${reg.lastmod}` });
      }
    }
    for (const [loc] of expected) if (!seen.has(loc)) add('e1', { msg: `缺少可收录页面：${loc}` });
  }
  if (!FILES.has('robots.txt')) add('e5', { msg: `${DIST_LABEL}/robots.txt 不存在` });
  else {
    const txt = fs.readFileSync(path.join(DIST, 'robots.txt'), 'utf8');
    const want = `Sitemap: ${SITE_URL}/sitemap.xml`;
    if (!txt.split(/\r?\n/).some((l) => l.trim() === want)) add('e5', { msg: `缺少一行「${want}」` });
    if (/^\s*Disallow:\s*\/\s*$/im.test(txt)) add('e5', { msg: '存在“Disallow: /”，整站被禁止抓取（预览构建？）' });
  }
  for (const p of REG_PAGES) if (p.indexStatus === 'draft' && distOk && pageBuilt(p.url)) add('p2', { page: p.url, msg: `draft 页面存在 ${DIST_LABEL}/${urlToRel(p.url)}` });
}

// f. 站内链接与锚点
function checkLinks() {
  const broken = new Map(); // target -> Set(pages)
  const badFormat = new Map();
  const anchors = new Map();
  const inbound = new Map(); // targetUrl -> Set(sourceUrl)
  const note = (map, key, page) => {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(page);
  };
  const checkTarget = (pg, rawHref, c, isAnchorTag) => {
    if (c.kind === 'relative') return note(badFormat, `${rawHref}（相对路径）`, pg.url);
    if (c.kind === 'fragment') {
      if (c.hash && c.hash !== 'top' && !pg.ids.has(safeDecode(c.hash))) note(anchors, `${pg.url}#${c.hash}（同页）`, pg.url);
      return;
    }
    if (c.kind !== 'internal') return;
    const r = resolvePath(c.path);
    if (r.noSlash) return note(badFormat, `${c.path}（缺少结尾斜杠，应为 ${c.path}/）`, pg.url);
    if (!r.ok) return note(broken, c.path, pg.url);
    const target = PAGE_BY_REL.get(r.rel);
    if (target && isAnchorTag && target.url !== pg.url && pg.url !== '/404.html') {
      if (!inbound.has(target.url)) inbound.set(target.url, new Set());
      inbound.get(target.url).add(pg.url);
    }
    if (c.hash && c.hash !== 'top' && target && !target.ids.has(safeDecode(c.hash))) note(anchors, `${target.url}#${c.hash}`, pg.url);
  };
  for (const pg of PAGES) {
    for (const t of pg.tags) {
      if (!['a', 'area', 'link'].includes(t.name) || t.attrs.href == null) continue;
      checkTarget(pg, t.attrs.href, classifyHref(t.attrs.href), t.name !== 'link');
    }
    for (const s of pg.scripts) if (s.attrs.src) checkTarget(pg, s.attrs.src, classifyHref(s.attrs.src), false);
    for (const t of pg.tags) if (t.name === 'iframe' && t.attrs.src) checkTarget(pg, t.attrs.src, classifyHref(t.attrs.src), false);
  }
  // 站内搜索索引里的结果链接
  if (FILES.has('search-index.json')) {
    let idx = [];
    try {
      idx = JSON.parse(fs.readFileSync(path.join(DIST, 'search-index.json'), 'utf8'));
    } catch (e) {
      add('f1', { page: '/search-index.json', msg: `无法解析：${e.message}` });
    }
    for (const it of Array.isArray(idx) ? idx : []) {
      const c = classifyHref(it?.url);
      if (c.kind !== 'internal') {
        note(badFormat, `${it?.url}（search-index.json 中的非站内路径）`, '/search-index.json');
        continue;
      }
      const r = resolvePath(c.path);
      if (r.noSlash) note(badFormat, `${c.path}（缺少结尾斜杠）`, '/search-index.json');
      else if (!r.ok) note(broken, c.path, '/search-index.json');
      else {
        const target = PAGE_BY_REL.get(r.rel);
        if (c.hash && target && !target.ids.has(safeDecode(c.hash))) note(anchors, `${target.url}#${c.hash}`, '/search-index.json');
      }
    }
  }
  const emit = (id, map, label) => {
    for (const [key, set] of [...map.entries()].sort((a, b) => cmp(a[0], b[0]))) {
      const pages = [...set].sort(cmp);
      add(id, { msg: `${key} ← ${pages.length} 处来源：${pages.slice(0, 5).join('、')}${pages.length > 5 ? ' 等' : ''}`, target: key, pages: pages.slice(0, 20), pageCount: pages.length, kind: label });
    }
  };
  emit('f1', broken, 'missing');
  emit('f2', badFormat, 'format');
  emit('f3', anchors, 'anchor');
  for (const pg of REG_BUILT) {
    const reg = REG_BY_URL.get(pg.url);
    if (reg.indexStatus !== 'index' || pg.url === '/') continue;
    if (!inbound.has(pg.url)) add('f4', { page: pg.url, msg: '没有其他已构建页面链接到此页' });
  }
  for (const l of LINK_REG.links ?? []) {
    const pg = PAGE_BY_URL.get(l.url);
    if (!pg) continue;
    const hrefs = new Set(pg.tags.filter((t) => t.name === 'a' && t.attrs.href).map((t) => classifyHref(t.attrs.href)).filter((c) => c.kind === 'internal').map((c) => c.path));
    for (const u of l.related ?? []) {
      const r = REG_BY_URL.get(u);
      if (!r || r.indexStatus === 'draft') continue;
      if (!hrefs.has(u)) add('f5', { page: l.url, msg: `没有链接到相关页面 ${u}` });
    }
  }
  const idxPage = PAGE_BY_URL.get('/articles/');
  if (idxPage) {
    const hrefs = new Set(idxPage.tags.filter((t) => t.name === 'a' && t.attrs.href).map((t) => classifyHref(t.attrs.href)).filter((c) => c.kind === 'internal').map((c) => c.path));
    for (const a of ARTICLE_REG.articles ?? []) if (a.status === 'published' && a.url && !hrefs.has(a.url)) add('f6', { page: '/articles/', msg: `没有链接到 ${a.url}` });
  }
}
function safeDecode(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

// g. 外部链接
function checkExternal() {
  for (const pg of PAGES) {
    const seen = new Set();
    for (const t of pg.tags) {
      if (!['a', 'area'].includes(t.name) || t.attrs.href == null) continue;
      const c = classifyHref(t.attrs.href);
      if (c.kind !== 'external') continue;
      const key = `${t.attrs.href}|${t.attrs.rel ?? ''}|${t.attrs.target ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const rel = relTokens(t.attrs.rel);
      const owned = OWNED_URLS.has(t.attrs.href);
      const missing = (owned ? OWNED_REL : REQUIRED_REL).filter((r) => !rel.has(r));
      if (missing.length) add('g1', { page: pg.url, msg: `${t.attrs.href} 缺少 rel：${missing.join(' ')}（现为「${t.attrs.rel ?? ''}」）` });
      if (!owned && !AFFILIATE_URLS.has(t.attrs.href)) add('g2', { page: pg.url, msg: `${t.attrs.href}` });
      if (t.attrs.target !== '_blank') add('g3', { page: pg.url, msg: `${t.attrs.href} target=「${t.attrs.target ?? '缺失'}」` });
    }
    // 推广链接附近的“推广链接”字样：在可见文字流里给每个外链开头插入标记，检查前 160 字、后 220 字
    const ext = [];
    const marked = pg.body.replace(/<a\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi, (m) => {
      const attrs = parseAttrs(m.slice(2, -1));
      if (classifyHref(attrs.href).kind !== 'external' || !AFFILIATE_URLS.has(attrs.href)) return m;
      ext.push(attrs.href);
      return `${ext.length - 1}${m}`;
    });
    if (!ext.length) continue;
    const text = htmlToText(marked);
    const misses = new Map();
    ext.forEach((href, i) => {
      const pos = text.indexOf(`${i}`);
      if (pos < 0) return;
      const win = text.slice(Math.max(0, pos - 160), pos + 220).replace(/\d+/g, '');
      if (!win.includes('推广链接')) misses.set(href, (misses.get(href) ?? 0) + 1);
    });
    for (const [href, n] of [...misses.entries()].sort((a, b) => cmp(a[0], b[0]))) add('g4', { page: pg.url, msg: `${href}${n > 1 ? `（${n} 处）` : ''}` });
  }
}

// h. 图片
function checkImages() {
  const missing = new Map();
  const local = (src) => {
    const c = classifyHref(src);
    return c.kind === 'internal' ? c.path : null;
  };
  for (const pg of PAGES) {
    for (const t of pg.tags) {
      if (t.name === 'img') {
        const label = t.attrs.src ?? '(无 src)';
        const problems = [];
        if (t.attrs.alt == null) problems.push('缺少 alt');
        else if (!t.attrs.alt.trim()) problems.push('alt 为空');
        for (const k of ['width', 'height']) {
          const v = t.attrs[k];
          if (v == null || v === '') problems.push(`缺少 ${k}`);
          else if (!/^\d+(?:\.\d+)?$/.test(v.trim()) || Number(v) <= 0) problems.push(`${k}=「${v}」无效`);
        }
        if (problems.length) add('h1', { page: pg.url, msg: `${label}：${problems.join('，')}` });
      }
      if (t.name === 'img' || t.name === 'source') {
        const srcs = [];
        if (t.attrs.src) srcs.push(t.attrs.src);
        if (t.attrs.srcset) for (const part of t.attrs.srcset.split(',')) if (part.trim()) srcs.push(part.trim().split(/\s+/)[0]);
        for (const s of srcs) {
          if (/^data:/i.test(s)) continue;
          const p = local(s);
          if (p != null && !resolvePath(p).ok) {
            if (!missing.has(p)) missing.set(p, new Set());
            missing.get(p).add(pg.url);
          }
        }
      }
      if (t.name === 'meta' && /^(og:image|twitter:image)$/i.test(t.attrs.property ?? t.attrs.name ?? '') && t.attrs.content) {
        const p = local(t.attrs.content);
        if (p != null && !resolvePath(p).ok) {
          if (!missing.has(p)) missing.set(p, new Set());
          missing.get(p).add(pg.url);
        }
      }
    }
  }
  for (const [p, set] of [...missing.entries()].sort((a, b) => cmp(a[0], b[0]))) {
    const pages = [...set].sort(cmp);
    add('h2', { msg: `${p} ← ${pages.length} 个页面：${pages.slice(0, 5).join('、')}${pages.length > 5 ? ' 等' : ''}`, target: p, pages: pages.slice(0, 20), pageCount: pages.length });
  }
  for (const rel of [...FILES].sort(cmp)) {
    if (!/\.(png|jpe?g|webp|avif|gif|svg)$/i.test(rel)) continue;
    const size = FILE_SIZES.get(rel) ?? 0;
    if (size > IMG_MAX_BYTES) add('h3', { page: `/${rel}`, msg: `${Math.round(size / 1024)} KB` });
  }
}

// i. JSON-LD
function ldTypes(node) {
  const t = node?.['@type'];
  return (Array.isArray(t) ? t : t != null ? [t] : []).map((x) => String(x).split(/[/:#]/).pop());
}
function walkLd(node, fn) {
  if (Array.isArray(node)) node.forEach((n) => walkLd(n, fn));
  else if (node && typeof node === 'object') {
    fn(node);
    for (const v of Object.values(node)) walkLd(v, fn);
  }
}
function checkJsonLd() {
  for (const pg of PAGES) {
    const visible = nows(pg.bodyText);
    let faqPages = 0;
    pg.scripts.forEach((s, i) => {
      if (!/application\/ld\+json/i.test(s.attrs.type ?? '')) return;
      let data;
      try {
        data = JSON.parse(s.content);
      } catch (e) {
        add('i1', { page: pg.url, msg: `第 ${i + 1} 个 script：${e.message}` });
        return;
      }
      const tops = Array.isArray(data) ? data : [data];
      for (const node of tops) {
        if (!node || typeof node !== 'object' || Array.isArray(node)) {
          add('i2', { page: pg.url, msg: '顶层不是对象' });
          continue;
        }
        if (!node['@context']) add('i2', { page: pg.url, msg: `缺少 @context（@type=${ldTypes(node).join(',') || '无'}）` });
        if (!node['@type'] && !Array.isArray(node['@graph'])) add('i2', { page: pg.url, msg: '缺少 @type' });
        if (Array.isArray(node['@graph'])) for (const g of node['@graph']) if (!g?.['@type']) add('i2', { page: pg.url, msg: '@graph 条目缺少 @type' });
      }
      walkLd(data, (n) => {
        const types = ldTypes(n);
        for (const t of types) if (FORBIDDEN_LD_TYPES.has(t)) add('i3', { page: pg.url, msg: `出现 @type「${t}」` });
        if (types.includes('BreadcrumbList')) {
          const list = Array.isArray(n.itemListElement) ? n.itemListElement : [];
          list.forEach((li, k) => {
            if (Number(li?.position) !== k + 1) add('i4', { page: pg.url, msg: `第 ${k + 1} 项 position=${li?.position}` });
            const item = typeof li?.item === 'string' ? li.item : (li?.item?.['@id'] ?? li?.item?.url ?? null);
            const c = classifyHref(item);
            if (c.kind !== 'internal') add('i4', { page: pg.url, msg: `「${li?.name ?? ''}」item=${item ?? '缺失'} 不是本站 URL` });
            else if (!resolvePath(c.path).ok) add('i4', { page: pg.url, msg: `「${li?.name ?? ''}」${item} 没有对应的构建页面` });
          });
        }
        if (types.includes('FAQPage')) {
          faqPages++;
          const qs = Array.isArray(n.mainEntity) ? n.mainEntity : n.mainEntity ? [n.mainEntity] : [];
          for (const q of qs) {
            const name = String(q?.name ?? '');
            if (!name.trim() || !visible.includes(nows(name))) add('i5', { page: pg.url, msg: `「${clip(name, 50) || '（空问题）'}」` });
            const ans = String(q?.acceptedAnswer?.text ?? '');
            if (ans.trim() && !visible.includes(nows(htmlToText(ans)))) add('i6', { page: pg.url, msg: `「${clip(name, 40)}」的答案` });
          }
        }
      });
    });
    if (faqPages > 1) add('i7', { page: pg.url, msg: `共 ${faqPages} 个 FAQPage` });
  }
}

// j / k. 文字完整性与用词
function checkText() {
  for (const pg of PAGES) {
    const attrText = pg.tags
      .flatMap((t) => ['alt', 'title', 'aria-label', 'placeholder'].map((k) => t.attrs[k]).filter(Boolean))
      .join('   ');
    const streams = [
      ['可见文字', pg.bodyText],
      ['title / description', `${pg.title ?? ''}   ${pg.description ?? ''}`],
      ['属性文字', attrText],
    ];
    for (const [where, text] of streams) {
      for (const { re, label } of MOJIBAKE) {
        const m = text.match(re);
        if (m) add('j1', { page: pg.url, msg: `${where}：${label}「${snippet(text, m.index, m[0].length, 16)}」` });
      }
      for (const lit of LEAK_LITERALS) {
        const i = text.indexOf(lit);
        if (i >= 0) add('j2', { page: pg.url, msg: `${where}：「${lit}」…${snippet(text, i, lit.length, 20)}` });
      }
      const tokens = withoutDataNames(text);
      for (const { re, label } of LEAK_REGEXES) {
        const m = tokens.match(re);
        if (m) add('j2', { page: pg.url, msg: `${where}：${label}「${snippet(tokens, m.index, m[0].length, 20)}」` });
      }
      for (const { re, label } of SUSPICIOUS) {
        const m = tokens.match(re);
        if (m && !LEAK_REGEXES.some((x) => x.re.test(m[0]))) add('j3', { page: pg.url, msg: `${where}：${label}「${snippet(tokens, m.index, m[0].length, 20)}」` });
      }
    }
    const text = pg.bodyText;
    for (const { re, label } of PUNCT_ISSUES) {
      for (const m of pg.mainText.matchAll(re)) add('j4', { page: pg.url, msg: `${label}「${m[0]}」${snippet(pg.mainText, m.index, m[0].length, 22)}` });
    }
    for (const m of pg.mainText.matchAll(ZERO_DIFF)) add('j5', { page: pg.url, msg: snippet(pg.mainText, m.index, m[0].length, 22) });
    for (const re of BANNED_WARN) {
      const g = new RegExp(re.source, 'g');
      for (const m of text.matchAll(g)) add('k1', { page: pg.url, msg: `「${m[0]}」${snippet(text, m.index, m[0].length, 22)}` });
    }
    for (const { re, label } of BANNED_ERROR) {
      for (const src of [text, `${pg.title ?? ''} ${pg.description ?? ''}`, attrText]) {
        const g = new RegExp(re.source, 'g');
        for (const m of src.matchAll(g)) add('k2', { page: pg.url, msg: `${label}：${snippet(src, m.index, m[0].length, 22)}` });
      }
    }
  }
}

// l. 品牌页数据一致性
function checkBrandData() {
  for (const b of [...BRANDS].sort((x, y) => (x.order ?? 0) - (y.order ?? 0))) {
    const pg = PAGE_BY_URL.get(b.url);
    if (!pg) continue;
    const text = pg.bodyText;
    for (const p of PLANS.filter((x) => x.brandId === b.id)) {
      const vals = Object.entries(p.prices ?? {}).map(([k, v]) => [CYCLE_LABEL[k] ?? k, v]);
      if (p.oneTimePrice != null) vals.push(['一次性', p.oneTimePrice]);
      for (const [label, v] of vals) {
        const s = fmtCNY(v);
        if (!new RegExp(`${escRe(s)}(?![0-9]|\\.[0-9])`).test(text)) add('l1', { page: b.url, msg: `${p.name}（${label}）${s} 未出现在页面文字中` });
      }
    }
    const d = DISCOUNTS.find((x) => x.brandId === b.id);
    if (d?.code && !new RegExp(`(?<![A-Za-z0-9])${escRe(d.code)}(?![A-Za-z0-9])`).test(text)) add('l2', { page: b.url, msg: `优惠码 ${d.code} 未出现在页面文字中` });
    if (b.affiliateUrl && !pg.tags.some((t) => t.name === 'a' && t.attrs.href === b.affiliateUrl)) add('l3', { page: b.url, msg: `没有 href 等于 ${b.affiliateUrl} 的链接` });
  }
}

// m. FAQ
function checkFaq() {
  const faqs = FAQ_REG.faqs ?? [];
  if (faqs.length !== 50) add('m1', { msg: `FAQ 共 ${faqs.length} 条，应为 50` });
  const ids = new Set();
  const qs = new Map();
  for (const f of faqs) {
    if (!Number.isInteger(f.id)) add('m1', { msg: `编号不是整数：${f.id}` });
    if (ids.has(f.id)) add('m1', { msg: `编号重复：${f.id}` });
    ids.add(f.id);
    if (!squash(f.question)) add('m1', { msg: `FAQ ${f.id} 问题为空` });
    if (!squash(f.answer)) add('m1', { msg: `FAQ ${f.id} 答案为空` });
    const reg = REG_BY_URL.get(f.ownerUrl);
    if (!reg || reg.indexStatus === 'draft') add('m1', { msg: `FAQ ${f.id} 的归属页 ${f.ownerUrl} 未登记` });
    const k = normKey(f.question);
    if (k && qs.has(k)) add('m1', { msg: `问题重复：FAQ ${qs.get(k)} 与 FAQ ${f.id}` });
    else if (k) qs.set(k, f.id);
    for (const l of f.links ?? []) {
      const r = REG_BY_URL.get(l.url);
      if (!r || r.indexStatus === 'draft') add('m4', { msg: `FAQ ${f.id} 链接 ${l.url} 未登记` });
    }
  }
  for (const f of [...faqs].sort((a, b) => (a.id ?? 0) - (b.id ?? 0))) {
    const pg = PAGE_BY_URL.get(f.ownerUrl);
    if (!pg) continue;
    if (!nows(pg.bodyText).includes(nows(f.question))) add('m2', { page: f.ownerUrl, msg: `FAQ ${f.id}「${clip(f.question, 50)}」` });
    const schemaQs = new Set();
    for (const s of pg.scripts) {
      if (!/application\/ld\+json/i.test(s.attrs.type ?? '')) continue;
      try {
        walkLd(JSON.parse(s.content), (n) => {
          if (ldTypes(n).includes('FAQPage')) for (const q of Array.isArray(n.mainEntity) ? n.mainEntity : []) schemaQs.add(nows(q?.name));
        });
      } catch {
        /* i1 已报告 */
      }
    }
    if (!schemaQs.has(nows(f.question))) add('m3', { page: f.ownerUrl, msg: `FAQ ${f.id}「${clip(f.question, 50)}」` });
  }
}

// n / o. 正文相似度与内容厚度
function checkContent() {
  const docs = REG_BUILT.map((pg) => {
    const s = nows(pg.mainText);
    const set = new Set();
    for (let i = 0; i + SHINGLE <= s.length; i++) set.add(fnv1a(s.slice(i, i + SHINGLE)));
    return { url: pg.url, brand: REG_BY_URL.get(pg.url)?.type === 'brand', set, han: (pg.mainText.match(/\p{Script=Han}/gu) || []).length };
  });
  const maxSize = docs.reduce((m, d) => Math.max(m, d.set.size), 0);
  const mod = maxSize > SHINGLE_CAP ? Math.ceil(maxSize / SHINGLE_CAP) : 1;
  if (mod > 1) for (const d of docs) d.set = new Set([...d.set].filter((h) => h % mod === 0));
  const pairs = [];
  for (let i = 0; i < docs.length; i++) {
    for (let j = i + 1; j < docs.length; j++) {
      const a = docs[i];
      const b = docs[j];
      if (!a.set.size || !b.set.size) continue;
      const [small, large] = a.set.size <= b.set.size ? [a.set, b.set] : [b.set, a.set];
      let inter = 0;
      for (const h of small) if (large.has(h)) inter++;
      pairs.push({ a: a.url, b: b.url, brandPair: a.brand && b.brand, j: inter / (a.set.size + b.set.size - inter) });
    }
  }
  pairs.sort((x, y) => y.j - x.j || cmp(x.a, y.a) || cmp(x.b, y.b));
  for (const p of pairs) {
    const th = p.brandPair ? SIM.brand : SIM.general;
    const item = { msg: `${p.a} ↔ ${p.b}  Jaccard ${round3(p.j)}${p.brandPair ? '（品牌页阈值）' : ''}`, pages: [p.a, p.b], jaccard: round3(p.j) };
    if (p.j >= th.error) add('n1', item);
    else if (p.j >= th.warn) add('n2', item);
  }
  for (const p of pairs.slice(0, 10)) add('n3', { msg: `${p.a} ↔ ${p.b}  Jaccard ${round3(p.j)}`, pages: [p.a, p.b], jaccard: round3(p.j) });
  for (const d of docs) {
    if (REG_BY_URL.get(d.url)?.indexStatus !== 'index') continue;
    if (d.han < THIN_HAN) add('o1', { page: d.url, msg: `正文汉字 ${d.han} 字`, han: d.han });
  }
  // 供报告引用的参考数字（不是检查项）：品牌页之外相似度最高的 5 组、正文汉字最少的 5 个可收录页面
  const topNonBrandPairs = pairs.filter((p) => !p.brandPair).slice(0, 5).map((p) => ({ pages: [p.a, p.b], jaccard: round3(p.j) }));
  const thinnestIndexable = docs
    .filter((d) => REG_BY_URL.get(d.url)?.indexStatus === 'index')
    .sort((x, y) => x.han - y.han || cmp(x.url, y.url))
    .slice(0, 5)
    .map((d) => ({ page: d.url, han: d.han }));
  return { shingleSampling: mod, topNonBrandPairs, thinnestIndexable };
}

// q. 标题结构
function checkHeadings() {
  for (const pg of REG_BUILT) {
    let prev = 0;
    for (const h of pg.headings) {
      if (!h.text) add('q3', { page: pg.url, msg: `空的 h${h.level}` });
      if (prev === 0 && h.level !== 1) add('q1', { page: pg.url, msg: `第一个标题是 h${h.level}「${clip(h.text, 30)}」` });
      else if (prev && h.level > prev + 1) add('q1', { page: pg.url, msg: `h${prev} → h${h.level}「${clip(h.text, 30)}」` });
      prev = h.level;
    }
    const h2 = pg.headings.filter((h) => h.level === 2).length;
    if (h2 < 2) add('q2', { page: pg.url, msg: `只有 ${h2} 个 H2` });
  }
}

checkRegistry();
let contentInfo = { shingleSampling: 1, topNonBrandPairs: [], thinnestIndexable: [] };
if (distOk) {
  checkHead();
  checkDuplicates();
  checkKeywords();
  checkSitemap();
  checkLinks();
  checkExternal();
  checkImages();
  checkJsonLd();
  checkText();
  checkBrandData();
  checkFaq();
  contentInfo = checkContent();
  checkHeadings();
} else {
  checkDuplicates();
  checkKeywords();
}

// ---------------------------------------------------------------- 汇总与输出
const sum = (level) => CHECKS.filter((c) => c.level === level).reduce((n, c) => n + c.count, 0);
const failing = (level) => CHECKS.filter((c) => c.level === level && c.count > 0).length;
const report = {
  generatedFrom: 'scripts/audit-site.mjs',
  dist: DIST_LABEL,
  summary: {
    errors: sum('ERROR'),
    warnings: sum('WARN'),
    errorChecks: failing('ERROR'),
    warningChecks: failing('WARN'),
    checksRun: CHECKS.length,
    checksPassed: CHECKS.filter((c) => c.level !== 'INFO' && c.count === 0).length,
    pagesChecked: PAGES.length,
    registryPages: REG_PAGES.length,
    registryIndexable: REG_PAGES.filter((p) => p.indexStatus === 'index').length,
    registryNoindex: REG_PAGES.filter((p) => p.indexStatus === 'noindex').length,
    registryDraft: REG_PAGES.filter((p) => p.indexStatus === 'draft').length,
    registryPagesBuilt: REG_BUILT.length,
    registryPagesMissing: distOk ? LIVE_URLS.filter((u) => !pageBuilt(u)).length : LIVE_URLS.length,
    brandPagesChecked: BRANDS.filter((b) => PAGE_BY_URL.has(b.url)).length,
    priceFormatter: FMT_SOURCE,
    shingleSampling: contentInfo.shingleSampling,
    topNonBrandPairs: contentInfo.topNonBrandPairs,
    thinnestIndexable: contentInfo.thinnestIndexable,
  },
  checks: CHECKS,
};

fs.mkdirSync(path.dirname(REPORT_FILE), { recursive: true });
fs.writeFileSync(REPORT_FILE, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

if (JSON_ONLY) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  const s = report.summary;
  const out = [];
  out.push(`性价比机场 · 构建审计（${DIST_LABEL}/）`);
  out.push(`已解析 ${s.pagesChecked} 个 HTML 文件；注册表 ${s.registryPages} 页（index ${s.registryIndexable} / noindex ${s.registryNoindex} / draft ${s.registryDraft}），已构建 ${s.registryPagesBuilt} 页，缺少 ${s.registryPagesMissing} 页。`);
  out.push('');
  const groups = [...new Set(CHECKS.map((c) => c.id[0]))];
  for (const g of groups) {
    for (const c of CHECKS.filter((x) => x.id[0] === g && x.count > 0)) {
      out.push(`[${c.level}] ${c.id} ${c.title} ×${c.count}`);
      for (const it of c.items.slice(0, CONSOLE_ITEMS)) out.push(`    - ${it.page ? `${it.page}  ` : ''}${it.msg}`);
      if (c.count > CONSOLE_ITEMS) out.push(`    …另有 ${c.count - CONSOLE_ITEMS} 条，见 reports/AUDIT-RESULT.json`);
    }
  }
  const passed = CHECKS.filter((c) => c.level !== 'INFO' && c.count === 0).map((c) => c.id);
  out.push('');
  out.push(`[PASS] ${passed.length} 项：${passed.join(' ')}`);
  if (s.topNonBrandPairs.length) out.push(`参考：品牌页之外相似度最高 ${s.topNonBrandPairs.map((p) => `${p.pages.join(' ↔ ')} ${p.jaccard}`).join('；')}`);
  if (s.thinnestIndexable.length) out.push(`参考：正文汉字最少的可收录页面 ${s.thinnestIndexable.map((d) => `${d.page} ${d.han} 字`).join('；')}`);
  out.push(`合计：ERROR ${s.errorChecks} 项（${s.errors} 条）｜WARN ${s.warningChecks} 项（${s.warnings} 条）`);
  out.push(`结果已写入 ${path.relative(ROOT, REPORT_FILE).split(path.sep).join('/')}`);
  process.stdout.write(`${out.join('\n')}\n`);
}
process.exitCode = report.summary.errors > 0 ? 1 : 0;
