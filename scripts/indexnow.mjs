#!/usr/bin/env node
// IndexNow 提交工具。默认只做演练（dry run）：不联网、不写任何文件，只列出将要提交的 URL。
//
// 用法：
//   node scripts/indexnow.mjs --changed                       对比注册表 lastmod 与上次提交记录，列出新增、变化、已移除的 URL
//   node scripts/indexnow.mjs --urls /plans/,/pricing/        指定 URL（站内路径或完整网址，逗号分隔）
//   node scripts/indexnow.mjs --changed --submit --date 2027-01-05
//                                                             真正提交（需要 indexnow.config.json 与已部署的密钥文件）
// 其他参数：--config <文件>（默认 indexnow.config.json）、--help
//
// 规则（CLAUDE.md 第 10 条与第七章）：只对真实变化的 URL 提交；不在构建或部署脚本里自动调用。
// 只有 IndexNow 返回 200 或 202 才算提交成功，才会更新 reports/indexnow-state.json；每次真实提交都追加一条 reports/indexnow-log.json。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENDPOINT = 'https://api.indexnow.org/indexnow';
const MAX_URLS_PER_REQUEST = 10000;
const STATE_FILE = path.join(ROOT, 'reports', 'indexnow-state.json');
const LOG_FILE = path.join(ROOT, 'reports', 'indexnow-log.json');
const REGISTRY_FILE = path.join(ROOT, 'seo-planning', 'PAGE-REGISTRY.json');
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

const HELP = `IndexNow 提交工具（默认演练，不联网）

  --changed            选出相对 reports/indexnow-state.json 新增、lastmod 变化或已移除的可收录页面
  --urls a,b,c         手动指定 URL（/path/ 或 https://域名/path/），逗号分隔
  --submit             真正提交；不加此参数时只做演练
  --date YYYY-MM-DD    写入提交日志的日期（不读取系统时钟；缺省记为 unspecified）
  --config <文件>      配置文件，默认 indexnow.config.json（字段：key、host、keyLocation 可选）
  --help               显示本说明`;

const SETUP = `请按以下步骤准备 IndexNow 配置：
  1. 生成密钥（8–128 位字母、数字或连字符，常用 32 位十六进制）：
       node -e "console.log(require('node:crypto').randomBytes(16).toString('hex'))"
  2. 新建 public/<密钥>.txt，文件内容只有这一行密钥。
  3. 复制 indexnow.config.example.json 为 indexnow.config.json，填入 key 与 host（不要把该文件提交到代码仓库）。
  4. 构建并部署，确认 https://<host>/<密钥>.txt 可以公开访问且内容正确。
  5. 先演练：npm run indexnow -- --changed
     确认列表只包含真实变化的页面后再提交：npm run indexnow -- --changed --submit --date YYYY-MM-DD`;

// ---------------------------------------------------------------- 参数
function parseArgs(argv) {
  const out = { changed: false, urls: null, submit: false, date: null, config: 'indexnow.config.json', help: false, errors: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      const v = argv[i + 1];
      if (v == null || v.startsWith('--')) {
        out.errors.push(`${a} 需要一个值`);
        return null;
      }
      i++;
      return v;
    };
    if (a === '--changed') out.changed = true;
    else if (a === '--submit') out.submit = true;
    else if (a === '--dry-run') out.submit = false;
    else if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--urls') out.urls = val();
    else if (a.startsWith('--urls=')) out.urls = a.slice(7);
    else if (a === '--date') out.date = val();
    else if (a.startsWith('--date=')) out.date = a.slice(7);
    else if (a === '--config') out.config = val() ?? out.config;
    else out.errors.push(`未知参数：${a}`);
  }
  if (out.changed && out.urls != null) out.errors.push('--changed 与 --urls 只能二选一');
  if (!out.help && !out.changed && out.urls == null) out.errors.push('请指定 --changed 或 --urls');
  if (out.date != null && !isValidDate(out.date)) out.errors.push(`--date 必须是有效的 YYYY-MM-DD：${out.date}`);
  return out;
}
function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const readJSON = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback);
const writeJSON = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
};

// ---------------------------------------------------------------- 配置
/** 读取并校验配置。返回 { config, problems }；problems 非空时不得提交。 */
function loadConfig(file, siteHost) {
  const problems = [];
  const warnings = [];
  const abs = path.resolve(ROOT, file);
  if (!fs.existsSync(abs)) return { config: null, problems: [`找不到配置文件 ${rel(abs)}`], warnings };
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch (e) {
    return { config: null, problems: [`${rel(abs)} 不是有效的 JSON：${e.message}`], warnings };
  }
  const key = typeof raw.key === 'string' ? raw.key.trim() : '';
  const host = typeof raw.host === 'string' ? raw.host.trim().toLowerCase() : '';
  if (!key) problems.push('配置缺少 key');
  else if (!/^[A-Za-z0-9-]{8,128}$/.test(key)) problems.push('key 必须是 8–128 位字母、数字或连字符');
  else if (/REPLACE|YOUR|EXAMPLE/i.test(key)) problems.push('key 仍是示例占位值');
  if (!host) problems.push('配置缺少 host');
  else if (/[/:]/.test(host)) problems.push(`host 只写域名，不带协议或路径：${host}`);
  else if (siteHost && host !== siteHost) problems.push(`host「${host}」与站点域名「${siteHost}」不一致`);
  let keyLocation = null;
  if (raw.keyLocation != null && raw.keyLocation !== '') {
    try {
      const u = new URL(String(raw.keyLocation));
      if (u.protocol !== 'https:') problems.push('keyLocation 必须使用 https');
      if (host && u.host !== host) problems.push(`keyLocation 必须位于 ${host}`);
      if (!u.pathname.endsWith('.txt')) problems.push('keyLocation 应指向 .txt 文件');
      keyLocation = u.href;
    } catch {
      problems.push(`keyLocation 不是有效网址：${raw.keyLocation}`);
    }
  }
  const config = { key, host, keyLocation };
  // 密钥文件必须随站点发布：检查 public/ 中的源文件，以及 dist/ 中的构建产物
  if (key && host && !problems.length) {
    const keyPath = keyLocation ? new URL(keyLocation).pathname : `/${key}.txt`;
    const inPublic = path.join(ROOT, 'public', ...decodeURIComponent(keyPath).split('/').filter(Boolean));
    if (!fs.existsSync(inPublic)) problems.push(`缺少密钥文件 ${rel(inPublic)}（部署后需能通过 https://${host}${keyPath} 访问）`);
    else if (fs.readFileSync(inPublic, 'utf8').trim() !== key) problems.push(`${rel(inPublic)} 的内容与配置中的 key 不一致`);
    const inDist = path.join(ROOT, 'dist', ...decodeURIComponent(keyPath).split('/').filter(Boolean));
    if (!fs.existsSync(inDist)) warnings.push(`dist 中还没有 ${keyPath}：请先构建并部署，确认线上可以访问后再提交`);
  }
  return { config, problems, warnings };
}

// ---------------------------------------------------------------- URL 选择
function loadRegistry() {
  const reg = readJSON(REGISTRY_FILE, null);
  if (!reg) throw new Error(`找不到 ${rel(REGISTRY_FILE)}，请先运行 npm run data`);
  const siteUrl = String(reg.site?.url ?? '').replace(/\/+$/, '');
  if (!siteUrl) throw new Error(`${rel(REGISTRY_FILE)} 缺少 site.url`);
  const indexable = new Map();
  for (const p of reg.pages ?? []) if (p.indexStatus === 'index') indexable.set(p.url, p.lastmod ?? null);
  return { siteUrl, siteHost: new URL(siteUrl).host, indexable, all: new Map((reg.pages ?? []).map((p) => [p.url, p])) };
}

/** 对比注册表与上次成功提交的状态：新增、lastmod 变化、已移除（含转为 noindex / draft）的 URL */
function selectChanged(registry, state) {
  const prev = state.urls ?? {};
  const picks = [];
  for (const [url, lastmod] of registry.indexable) {
    if (!Object.hasOwn(prev, url)) picks.push({ path: url, reason: '新增', lastmod });
    else if (prev[url] !== lastmod) picks.push({ path: url, reason: `lastmod ${prev[url] ?? '无'} → ${lastmod ?? '无'}`, lastmod });
  }
  for (const url of Object.keys(prev)) {
    if (!registry.indexable.has(url)) {
      const p = registry.all.get(url);
      picks.push({ path: url, reason: p ? `已转为 ${p.indexStatus}` : '已从注册表移除', lastmod: null });
    }
  }
  return picks.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

function selectManual(list, registry) {
  const picks = [];
  const errors = [];
  const seen = new Set();
  for (const item of list.split(',').map((s) => s.trim()).filter(Boolean)) {
    let p;
    if (item.startsWith('/')) p = item;
    else {
      try {
        const u = new URL(item);
        if (u.host !== registry.siteHost) {
          errors.push(`不属于本站的网址：${item}`);
          continue;
        }
        p = u.pathname + u.search;
      } catch {
        errors.push(`无法识别的 URL：${item}`);
        continue;
      }
    }
    if (seen.has(p)) continue;
    seen.add(p);
    const reg = registry.all.get(p);
    picks.push({ path: p, reason: reg ? `手动指定（${reg.indexStatus}）` : '手动指定（注册表中没有此页面，按已移除处理）', lastmod: registry.indexable.get(p) ?? null });
  }
  return { picks, errors };
}

// ---------------------------------------------------------------- 主流程
async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP);
    return 0;
  }
  if (args.errors.length) {
    console.error(args.errors.map((e) => `参数错误：${e}`).join('\n'));
    console.error(`\n${HELP}`);
    return 2;
  }

  const registry = loadRegistry();
  const state = readJSON(STATE_FILE, { urls: {} });
  let picks;
  if (args.changed) picks = selectChanged(registry, state);
  else {
    const r = selectManual(args.urls, registry);
    if (r.errors.length) {
      console.error(r.errors.join('\n'));
      return 2;
    }
    picks = r.picks;
  }
  const urls = picks.map((p) => `${registry.siteUrl}${p.path}`);
  const { config, problems, warnings } = loadConfig(args.config, registry.siteHost);

  console.log(`IndexNow ${args.submit ? '提交' : '演练（未联网，未写文件）'} · ${args.changed ? '按注册表变化选择' : '手动指定'} · 共 ${urls.length} 个 URL`);
  for (const p of picks) console.log(`  ${registry.siteUrl}${p.path}  —— ${p.reason}`);
  if (!urls.length) {
    console.log('没有需要提交的 URL。');
    return 0;
  }
  const body = (list) => ({ host: config?.host || registry.siteHost, key: config?.key ? `${config.key.slice(0, 4)}…（已隐藏）` : '（未配置）', ...(config?.keyLocation ? { keyLocation: config.keyLocation } : {}), urlList: list });
  for (const w of warnings) console.log(`提示：${w}`);

  if (!args.submit) {
    console.log(`\n将发送到 ${ENDPOINT} 的请求体（演练）：`);
    console.log(JSON.stringify(body(urls.length > 5 ? [...urls.slice(0, 5), `…共 ${urls.length} 个`] : urls), null, 2));
    if (problems.length) console.log(`\n${problems.map((p) => `配置问题：${p}`).join('\n')}\n配置未就绪：现在加 --submit 会被拒绝。\n\n${SETUP}`);
    console.log('\n这是演练。确认列表无误后加 --submit 才会真正提交。');
    return 0;
  }

  if (problems.length || !config) {
    console.error(problems.map((p) => `配置问题：${p}`).join('\n'));
    console.error(`尚未完成 IndexNow 配置，已拒绝提交（未联网，未写文件）。\n\n${SETUP}`);
    return 1;
  }

  const log = readJSON(LOG_FILE, { note: 'IndexNow 提交日志：每次真实提交追加一条；status 为 IndexNow 返回的 HTTP 状态码，只有 200 / 202 视为成功。', entries: [] });
  let allOk = true;
  for (let i = 0; i < urls.length; i += MAX_URLS_PER_REQUEST) {
    const chunk = urls.slice(i, i + MAX_URLS_PER_REQUEST);
    const payload = { host: config.host, key: config.key, ...(config.keyLocation ? { keyLocation: config.keyLocation } : {}), urlList: chunk };
    let status = null;
    let error = null;
    try {
      const res = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(payload) });
      status = res.status;
      if (status !== 200 && status !== 202) {
        const text = await res.text().catch(() => '');
        error = `HTTP ${status}${res.statusText ? ` ${res.statusText}` : ''}${text ? `：${text.slice(0, 500)}` : ''}`;
      }
    } catch (e) {
      error = `请求失败：${e instanceof Error ? e.message : String(e)}`;
    }
    const ok = status === 200 || status === 202;
    if (!ok) allOk = false;
    log.entries.push({ date: args.date ?? 'unspecified', endpoint: ENDPOINT, host: config.host, mode: args.changed ? 'changed' : 'urls', urls: chunk, status, ok, error });
    if (ok) console.log(`IndexNow 返回 HTTP ${status}（${status === 200 ? '已接收' : '已接收，密钥验证中'}），本批 ${chunk.length} 个 URL。`);
    else console.error(`提交未成功：${error ?? `HTTP ${status}`}。本批 ${chunk.length} 个 URL 不记为已提交。`);
  }
  writeJSON(LOG_FILE, log);

  if (!allOk) {
    console.error(`至少一批提交未成功，${rel(STATE_FILE)} 未更新。详情见 ${rel(LOG_FILE)}。`);
    return 1;
  }
  const next = { note: '上次成功提交给 IndexNow 的页面及其 lastmod（由 scripts/indexnow.mjs 维护，用于 --changed 选择变化的 URL）。', urls: { ...(state.urls ?? {}) } };
  for (const p of picks) {
    if (registry.indexable.has(p.path)) next.urls[p.path] = registry.indexable.get(p.path);
    else delete next.urls[p.path];
  }
  next.urls = Object.fromEntries(Object.entries(next.urls).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  writeJSON(STATE_FILE, next);
  console.log(`已更新 ${rel(STATE_FILE)}，并在 ${rel(LOG_FILE)} 追加记录。`);
  return 0;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  },
);
