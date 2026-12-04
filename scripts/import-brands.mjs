// 统一数据处理脚本：source-data/brands-md/*.md  →  data/*.json
// 原则：只读取、不执行；无法识别的行进入 reports/DATA-IMPORT-REVIEW.md 人工核对，绝不猜测填写。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'source-data', 'brands-md');
const OUT = path.join(ROOT, 'data');

/** 站方指定的编辑推荐顺序与 URL 归属（见 PROJECT-MASTER 第九章 / 第五章）。match 用于识别 MD 标题。 */
export const BRAND_REGISTRY = [
  { id: 'lingdongyun', name: '灵动云', display: '灵动云', match: ['灵动云'] },
  { id: 'muguang', name: '暮光加速', display: '暮光加速', match: ['暮光加速'] },
  { id: 'weifeng', name: '微风网络', display: '微风网络', match: ['微风网络'] },
  { id: 'flycat', name: '飞猫云', display: '飞猫云', match: ['飞猫云'] },
  { id: 'dalaoyun', name: '大佬云', display: '大佬云', match: ['大佬云'] },
  { id: 'flyv', name: 'FLYV', display: 'FLYV', match: ['飞V', 'FlyV', 'FLYV'] },
  { id: 'wavenet', name: '浪网', display: '浪网', match: ['浪网'] },
  { id: 'yinxingren', name: '隐形人', display: '隐形人', match: ['隐形人'] },
  { id: 'laddercloud', name: '梯子云', display: '梯子云', match: ['梯子云'] },
  { id: 'wuyou', name: '无忧', display: '无忧', match: ['无忧'] },
  { id: 'firefly', name: 'Firefly', display: 'Firefly', match: ['Firefly'] },
  { id: 'globalcloud', name: '全球云', display: '全球云', match: ['全球云'] },
  { id: 'lingmao', name: '灵猫网络', display: '灵猫网络', match: ['灵猫'] },
  { id: 'flashleap', name: '闪跃', display: '闪跃 FlashLeap', match: ['闪跃'] },
  { id: 'kuajie', name: '跨界云', display: '跨界云', match: ['跨界'] },
  { id: 'sogo', name: 'Sogo云', display: 'Sogo云', match: ['Sogo'] },
  { id: 'rabbit', name: '唯兔云', display: '唯兔云（V2云）', match: ['唯兔'] },
  { id: 'u1s1', name: 'U1S1', display: 'U1S1（有一说一）', match: ['U1S1'] },
  { id: 'lightspeed', name: '光速云', display: '光速云 LightSpeed', match: ['光速云'] },
  { id: 'stardream', name: '星岛梦', display: '星岛梦 StarDream', match: ['星岛梦'] },
];

const review = []; // 人工核对条目
const flag = (brand, where, msg) => review.push({ brand, where, msg });

// 优惠码“使用限制”的站长补充（2026-12-04 站长提供：各家优惠码均为新用户一次性使用）。
// 只在品牌资料原文未注明时采用，原文有写的以原文为准；措辞逐家不同，但都同时写明“新用户”与“限用一次 / 一次性”，
// 页面上判断“只对首笔订单有效”的规则（/首单|一次性|限用一次/）据此生效。
const OWNER_DISCOUNT_LIMITS_DATE = '2026-12-04';
const OWNER_DISCOUNT_LIMITS = {
  lingdongyun: '新用户专享，限用一次',
  muguang: '新用户专属折扣，一次性使用',
  weifeng: '仅限新用户首单，每个账号限用一次',
  yinxingren: '一次性使用，仅对新用户开放',
  laddercloud: '新用户专属，下单时限用一次',
  wuyou: '新用户首单一次性优惠',
  lingmao: '新用户首次购买可用，限用一次',
  globalcloud: '新用户专享折扣，一次性有效',
  flashleap: '一次性优惠码，仅限新用户',
  sogo: '新用户注册后首单限用一次',
  lightspeed: '新用户专属，单账号限用一次',
  u1s1: '限新用户一次性使用',
};

const CN_NUM = '一二三四五六七八九十';
const num = (s) => Number(String(s).replace(/,/g, ''));

function splitSections(text) {
  const lines = text.replace(/\r\n/g, '\n').replace(/^﻿/, '').split('\n');
  const sections = {};
  let intro = [];
  let cur = null;
  let title = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i === 0) { title = line.trim(); continue; }
    if (/^[=-]{5,}\s*$/.test(line)) continue;
    const m = line.match(new RegExp(`^([${CN_NUM}]+)、\\s*(.+?)\\s*$`));
    if (m && /^-{5,}/.test(lines[i + 1] || '')) { cur = m[2]; sections[cur] = []; continue; }
    if (cur) sections[cur].push(line); else intro.push(line);
  }
  return { title, intro, sections };
}

/** 解析“键：值”区块。缩进行归入上一键的 sub；attachLoose 时非键值行也归入上一键。 */
function parseKV(lines, { attachLoose = false } = {}) {
  const fields = [];
  const notes = [];
  let last = null;
  for (const raw of lines) {
    if (!raw.trim()) continue;
    const indented = /^\s+/.test(raw);
    const line = raw.trim();
    const m = !indented && line.match(/^([^：:]{1,18})[：:]\s*(.*)$/);
    if (m && !/^https?$/i.test(m[1]) && !/^\d+\.$/.test(m[1])) {
      last = { key: m[1].trim(), value: m[2].trim(), sub: [] };
      fields.push(last);
    } else if (indented && last) {
      last.sub.push(line);
    } else if (attachLoose && last) {
      last.sub.push(line);
    } else {
      notes.push(line);
    }
  }
  const get = (...keys) => {
    for (const k of keys) {
      const f = fields.find((x) => x.key === k) || fields.find((x) => x.key.startsWith(k));
      if (f) return f;
    }
    return null;
  };
  return { fields, notes, get, val: (...k) => get(...k)?.value || null };
}

const CYCLE_KEYS = { 月付: 'monthly', 季付: 'quarterly', 半年付: 'semiannual', 年付: 'annual', 两年付: 'biennial', 二年付: 'biennial', 三年付: 'triennial' };

function parsePlans(brandId, lines) {
  const plans = [];
  const cycleNotes = [];
  let group = null;
  let groupType = null;
  for (const raw of lines) {
    if (!raw.trim()) continue;
    const indented = /^\s+/.test(raw);
    const line = raw.trim();
    if (!indented && /[：:]\s*$/.test(line)) {
      group = line.replace(/[：:]\s*$/, '');
      if (/不限时/.test(group)) groupType = 'non-expiring';
      else if (/独享|定制/.test(group)) groupType = 'dedicated';
      else if (/年付小包|年付轻量|年付/.test(group)) groupType = 'annual-small';
      else if (/长周期/.test(group)) groupType = 'cycle-note';
      else if (/周期套餐|订阅|套餐/.test(group)) groupType = 'cycle';
      else { groupType = 'unknown'; flag(brandId, '套餐与价格', `未识别的套餐分组：「${group}」`); }
      continue;
    }
    if (!group) { flag(brandId, '套餐与价格', `分组之外的行：「${line}」`); continue; }
    if (groupType === 'cycle-note') { cycleNotes.push(line); continue; }
    const m = line.match(/^(.+?)[：:]\s*(.+)$/);
    if (!m || !/¥/.test(m[2])) {
      if (groupType === 'cycle' || groupType === 'unknown') cycleNotes.push(line);
      else flag(brandId, '套餐与价格', `「${group}」下无法解析为套餐的行：「${line}」`);
      if (m && !/¥/.test(m[2])) flag(brandId, '套餐与价格', `缺少价格、未入库：「${line}」`);
      continue;
    }
    const name = m[1].trim();
    const rest = m[2].trim();
    const t = rest.match(/([\d.,]+)\s*(GB|TB|G|T)\s*(\/\s*月)?/i);
    let trafficGB = null;
    let perMonth = false;
    if (t) {
      trafficGB = num(t[1]) * (/^T/i.test(t[2]) ? 1000 : 1);
      perMonth = Boolean(t[3]);
    } else {
      flag(brandId, '套餐与价格', `未识别流量额度：「${line}」`);
    }
    const prices = {};
    for (const pm of rest.matchAll(/(月付|季付|半年付|两年付|二年付|三年付|年付)\s*¥\s*([\d.,]+)/g)) {
      prices[CYCLE_KEYS[pm[1]]] = num(pm[2]);
    }
    let oneTime = null;
    if (!Object.keys(prices).length) {
      const per = rest.match(/¥\s*([\d.,]+)\s*\/\s*(月|年)/);
      if (per) prices[per[2] === '月' ? 'monthly' : 'annual'] = num(per[1]);
      else {
        const one = rest.match(/¥\s*([\d.,]+)/);
        if (one) oneTime = num(one[1]);
      }
    }
    const noteM = rest.match(/（([^）]+)）\s*$/);
    let type = groupType;
    if (type === 'unknown') type = perMonth ? 'cycle' : 'non-expiring';
    if (type === 'non-expiring' && perMonth) flag(brandId, '套餐与价格', `不限时分组内出现按月流量：「${line}」`);
    if (type === 'cycle' && !prices.monthly && !Object.keys(prices).length) flag(brandId, '套餐与价格', `周期套餐未识别到价格：「${line}」`);
    plans.push({
      id: `${brandId}-${plans.length + 1}`,
      brandId,
      name,
      group,
      type,
      trafficGB,
      trafficPeriod: perMonth ? 'month' : 'once',
      prices,
      oneTimePrice: oneTime,
      note: noteM ? noteM[1] : null,
      raw: line,
    });
  }
  return { plans, cycleNotes };
}

function parseRate(text) {
  if (!text) return null;
  const m = text.match(/(\d+(?:\.\d+)?)\s*折/);
  if (!m) return null;
  const n = Number(m[1]);
  if (n >= 10) return n / 100; // 85 折
  return n / 10; // 8 折
}

function parseBenchmarks(brandId, lines) {
  const blocks = [];
  let cur = null;
  for (const raw of lines) {
    if (!raw.trim()) continue;
    const line = raw.trim();
    const h = line.match(/^【(.+?)】\s*(.*)$/);
    if (h) { cur = { label: h[1], head: h[2], lines: [], indented: [] }; blocks.push(cur); continue; }
    if (!cur) { flag(brandId, '节点测速与实测', `区块之外的行：「${line}」`); continue; }
    cur.lines.push({ text: line, indented: /^\s+/.test(raw) });
  }
  return blocks.map((b, i) => {
    const text = b.lines.map((l) => l.text);
    const find = (re) => { for (const l of text) { const m = l.match(re); if (m) return m; } return null; };
    const kv = (key) => { const l = text.find((x) => x.startsWith(key + '：')); return l ? l.slice(key.length + 1).trim() : null; };
    const dates = [...b.head.matchAll(/(\d{4}-\d{2}-\d{2})/g)].map((m) => m[1]);
    const timeRange = b.head.match(/(\d{1,2}:\d{2})\s*[–\-~至]\s*(\d{1,2}:\d{2})/);
    const timePoint = !timeRange && b.head.match(/(\d{1,2}:\d{2})/);
    let kind = 'other';
    let sourceType = '未注明';
    if (/宽带节点实测图/.test(b.label)) { kind = 'latency-panel'; sourceType = '站长提供'; }
    else if (/品牌方提供测速/.test(b.label)) { kind = 'brand-speed'; sourceType = '品牌方提供'; }
    else if (/品牌方/.test(b.label)) { kind = 'connectivity'; sourceType = '品牌方提供'; }
    else if (/站长实测/.test(b.label)) { kind = 'speedtest'; sourceType = '站长实测'; }
    else flag(brandId, '节点测速与实测', `未识别的实测区块类型：【${b.label}】`);

    const rec = {
      testId: `${brandId}-t${i + 1}`,
      brandId,
      kind,
      label: b.label,
      sourceType,
      source: kv('数据来源')?.replace(/官方客户端/g, '客户端') ?? null, // 实测卡片以本站口吻展示数据来源，不保留“官方”字样
      testDate: dates[0] || null,
      testDateEnd: dates[1] || null,
      testDateNote: dates.length ? null : '原始资料未注明日期',
      testTime: timeRange ? `${timeRange[1]}–${timeRange[2]}` : timePoint ? timePoint[1] : null,
      timezone: 'UTC+8',
      headText: b.head,
      testLocation: /中国测试/.test(b.head) ? '中国（未注明具体地区）' : null,
      isp: kv('测试网络'),
      testTool: kv('测试工具'),
      testLine: kv('测试线路'),
      protocol: kv('协议'),
      period: kv('网络时段'),
      pending: text.some((l) => /待补充/.test(l)),
      summary: null,
      regions: [],
      auxiliary: kv('辅助策略（不计入统计）'),
      lowNodes: kv('低延迟节点'),
      highNodes: kv('高延迟节点'),
      abnormal: kv('异常节点'),
      nodeNote: kv('节点说明'),
      scope: kv('统计口径'),
      recommendedHours: kv('推荐主力时段'),
      audience: kv('适合人群'),
      advice: kv('使用建议'),
      conclusion: kv('结论'),
      disclaimer: kv('说明'),
      speed: null,
      regionSpeeds: [],
      lines: text,
      verificationStatus: sourceType === '站长实测' ? '站长自测记录，未经第三方复核' : '来源方提供，本站未独立复测',
    };

    if (kind === 'latency-panel' && !rec.pending) {
      const nodeLine = kv('节点');
      if (nodeLine) {
        const total = nodeLine.match(/(\d+)\s*个/);
        const resp = nodeLine.match(/响应\s*(\d+)\s*个/);
        const to = nodeLine.match(/超时\s*(\d+)\s*个(?:（([^）]+)）)?/);
        const rate = nodeLine.match(/(?:响应率\s*|（)(\d+(?:\.\d+)?)%/);
        const avg = nodeLine.match(/平均延迟\s*([\d.]+)\s*ms/);
        const min = nodeLine.match(/最低\s*([\d.]+)\s*ms/);
        const max = nodeLine.match(/最高\s*([\d.]+)\s*ms/);
        const allOk = /全部(?:有效)?响应|零超时/.test(nodeLine);
        const n = total ? num(total[1]) : null;
        rec.summary = {
          nodes: n,
          responded: resp ? num(resp[1]) : allOk ? n : null,
          timeouts: to ? num(to[1]) : allOk ? 0 : null,
          timeoutNodes: to?.[2] || null,
          responseRate: rate ? num(rate[1]) : allOk ? 100 : null,
          avgMs: avg ? num(avg[1]) : null,
          minMs: min ? num(min[1]) : null,
          maxMs: max ? num(max[1]) : null,
          raw: nodeLine,
        };
        if (!avg) flag(brandId, '节点测速与实测', `延迟汇总行未识别到平均延迟：「${nodeLine}」`);
      } else flag(brandId, '节点测速与实测', `【${b.label}】缺少“节点：”汇总行`);
      for (const l of b.lines.filter((x) => x.indented)) {
        const m = l.text.match(/^(.+?)（(\d+)\s*个(?:，(\d+)\s*个响应)?）：\s*(.+)$/);
        if (!m) { flag(brandId, '节点测速与实测', `地区延迟行无法解析：「${l.text}」`); continue; }
        const body = m[4];
        const avg = body.match(/(?:平均\s*)?([\d.]+)\s*ms/);
        const range = body.match(/（([\d.]+)\s*[–\-~]\s*([\d.]+)\s*ms）/);
        const nodes = num(m[2]);
        rec.regions.push({
          region: m[1].trim(),
          nodes,
          responded: m[3] != null ? num(m[3]) : nodes,
          avgMs: /超时/.test(body) && !avg ? null : avg ? num(avg[1]) : null,
          minMs: range ? num(range[1]) : avg ? num(avg[1]) : null,
          maxMs: range ? num(range[2]) : avg ? num(avg[1]) : null,
          raw: l.text,
        });
      }
    }
    if (kind === 'speedtest') {
      const s = find(/下载\s*([\d.,]+)\s*Mbps[｜|]上传\s*([\d.,]+)\s*Mbps[｜|]延迟\s*([\d.,]+)\s*ms(?:[｜|]抖动\s*([\d.,]+)\s*ms)?/);
      if (s) rec.speed = { downloadMbps: num(s[1]), uploadMbps: num(s[2]), latencyMs: num(s[3]), jitterMs: s[4] ? num(s[4]) : null };
      for (const l of text) {
        const m = l.match(/^(.+?)：下载\s*([\d.,]+)\s*Mbps\s*\/\s*上传\s*([\d.,]+)\s*Mbps，延迟\s*([\d.,]+)\s*ms(?:，抖动\s*([\d.,]+)\s*ms)?/);
        if (m) rec.regionSpeeds.push({ region: m[1], downloadMbps: num(m[2]), uploadMbps: num(m[3]), latencyMs: num(m[4]), jitterMs: m[5] ? num(m[5]) : null });
      }
      const node = kv('测试节点');
      rec.nodeName = node ? node.replace(/（.*$/, '').trim() : null; // 公开展示时去除出口 ASN 等细节
    }
    if (kind === 'brand-speed') {
      for (const l of b.lines.filter((x) => x.indented)) {
        const m = l.text.match(/^(.+?)（(\d+)\s*个节点）：平均速度中位数\s*([\d.,]+)\s*MB\/s（约\s*([\d.,]+)\s*Mbps），TLS 延迟中位数\s*([\d.,]+)\s*ms/);
        if (!m) { flag(brandId, '节点测速与实测', `品牌方测速行无法解析：「${l.text}」`); continue; }
        rec.regionSpeeds.push({ region: m[1], nodes: num(m[2]), medianMBs: num(m[3]), medianMbps: num(m[4]), tlsLatencyMs: num(m[5]) });
      }
      const tn = kv('测试节点');
      rec.nodeCountTested = tn ? num((tn.match(/(\d+)/) || [])[1] || NaN) || null : null;
    }
    // 去除节点出口 ASN / 机房信息后再公开
    rec.lines = rec.lines.map((l) => l.replace(/（出口[^）]*）/g, ''));
    return rec;
  });
}

/** 去掉引用站外样本的比较性说法（例如“在 34 家中并列第 1”）：本站只收录 20 家，无法核对该排名。 */
function dropExternalRank(id, s) {
  if (!s || !/\d+\s*家/.test(s)) return s;
  const kept = s.split(/[，,]/).filter((c) => !/\d+\s*家/.test(c)).map((c) => c.trim()).filter(Boolean).join('，');
  flag(id, '基本信息', `已从公开展示中移除站外样本比较：「${s}」→「${kept || '（整句移除）'}」`);
  return kept || null;
}

/** 按顿号 / 逗号拆分列表，但不拆括号内的内容（如“欧洲（英国、德国、法国）”保持为一项） */
function splitList(s) {
  if (!s) return [];
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '（' || ch === '(') depth++;
    else if (ch === '）' || ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && /[、，,]/.test(ch)) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.replace(/等$/, '').trim()).filter(Boolean);
}

function parseBrandFile(file) {
  const text = fs.readFileSync(path.join(SRC, file), 'utf8');
  const { title, intro, sections } = splitSections(text);
  const reg = BRAND_REGISTRY.find((r) => r.match.some((k) => title.includes(k)));
  if (!reg) return null;
  const id = reg.id;
  const sec = (name) => sections[Object.keys(sections).find((k) => k.includes(name))] || [];

  const base = parseKV(sec('基本信息'), { attachLoose: true });
  const net = parseKV(sec('线路与节点'));
  const dev = parseKV(sec('设备与客户端'));
  const media = parseKV(sec('流媒体'));
  const disc = parseKV(sec('优惠码'));
  const sup = parseKV(sec('客服'));
  const { plans, cycleNotes } = parsePlans(id, sec('套餐与价格'));
  const benchmarks = parseBenchmarks(id, sec('节点测速'));

  // 线路与节点
  const regionLine = net.val('节点地区') || '';
  const nodeM = regionLine.match(/共\s*(\d+)\s*(\+)?\s*个?节点/) || regionLine.match(/(\d+)\s*(\+)?\s*个?节点/);
  const regionCountM = regionLine.match(/共\s*(\d+)\s*个地区/);
  const regions = splitList(regionLine.split(/，共|,共|等，|等,/)[0]);
  const perRegionField = net.get('各地区节点数');
  const perRegion = {};
  if (perRegionField) {
    // 括号内是来源 / 补充说明（如“2026 年 11 月客户端记录”“共 49 个”），不参与地区计数
    const perText = perRegionField.value.replace(/（[^）]*）|\([^)]*\)/g, '');
    for (const m of perText.matchAll(/([一-龥A-Za-z]+)\s*(\d+)/g)) perRegion[m[1]] = num(m[2]);
  }
  const lineField = net.get('线路类型', '各地区线路类型');
  if (!regionLine) flag(id, '线路与节点', '缺少“节点地区”');
  if (!nodeM) flag(id, '线路与节点', `未识别节点数量：「${regionLine}」`);

  // 适合人群
  const audF = base.get('适合人群');
  let audience = [];
  if (audF) {
    const circled = audF.sub.filter((l) => /^[①-⑳]/.test(l)).map((l) => l.replace(/^[①-⑳]\s*/, ''));
    audience = circled.length ? circled : splitList(audF.value);
  }
  const advF = base.get('最大优势');
  const advantages = advF ? (advF.value ? [advF.value] : advF.sub.filter((l) => /^\d+\./.test(l)).map((l) => l.replace(/^\d+\.\s*/, ''))) : [];

  const code = disc.val('优惠码');
  const limitsRaw = disc.val('使用限制');
  const limitsByOwner = !limitsRaw && code ? OWNER_DISCOUNT_LIMITS[id] ?? null : null;
  const discount = code
    ? {
        brandId: id,
        code,
        discountText: disc.val('折扣'),
        rate: parseRate(disc.val('折扣')),
        applies: disc.val('适用套餐'),
        excludes: disc.val('不适用'),
        limits: limitsRaw ?? limitsByOwner,
        usage: disc.val('使用方法'),
        notes: limitsByOwner ? [...disc.notes, `使用限制由站长于 ${OWNER_DISCOUNT_LIMITS_DATE} 补充（品牌资料原文未注明）`] : disc.notes,
      }
    : null;
  if (code && !discount.rate) flag(id, '优惠码', `优惠码 ${code} 未注明折扣幅度，页面仅展示代码，不计算折后价`);

  const introParas = intro.map((l) => l.trim()).filter(Boolean);
  const brand = {
    id,
    order: BRAND_REGISTRY.indexOf(reg) + 1,
    name: reg.name,
    display: reg.display,
    cnName: base.val('中文名') || reg.name,
    enName: base.val('英文名', '英文品牌'),
    url: `/brands/${id}/`,
    affiliateUrl: base.val('推广链接'),
    officialUrl: base.val('官网'),
    founded: base.val('成立时间') || (introParas.join('').match(/成立于\s*(\d{4}\s*年(?:\s*\d{1,2}\s*月)?)/) || [])[1] || null,
    positioning: dropExternalRank(id, base.val('品牌定位')),
    tier: base.val('品牌档次'),
    advantages: advantages.map((a) => dropExternalRank(id, a)).filter(Boolean),
    audience,
    intro: introParas,
    network: {
      regions,
      regionCount: regionCountM ? num(regionCountM[1]) : regions.length || null,
      nodeCount: nodeM ? num(nodeM[1]) : null,
      nodeCountPlus: Boolean(nodeM?.[2]),
      perRegion,
      perRegionRaw: perRegionField?.value || null,
      lineType: lineField ? lineField.value || null : null,
      lineTypeDetail: lineField ? lineField.sub : [],
      protocol: net.val('协议'),
      multiplier: net.val('倍率'),
      notes: net.notes,
    },
    cycleNotes,
    trafficRules: sec('流量规则').map((l) => l.trim()).filter(Boolean),
    devices: Object.fromEntries(dev.fields.map((f) => [f.key, [f.value, ...f.sub].filter(Boolean).join('；')])),
    deviceNotes: dev.notes,
    media: {
      streaming: splitList(media.val('流媒体')),
      ai: splitList(media.val('AI 工具')),
      crossBorder: media.val('跨境 / 社交'),
      ipNote: media.notes.find((n) => /IP/.test(n)) || null,
      checks: [
        ...media.fields.filter((f) => /实测|检测/.test(f.key)).flatMap((f) => (f.value ? [`${f.key}：${f.value}`] : f.sub)),
        ...media.notes.filter((n) => /实测|检测/.test(n)),
      ],
      disclaimer: media.val('说明'),
    },
    support: Object.fromEntries(sup.fields.map((f) => [f.key, f.value])),
    supportNotes: sup.notes,
    purchaseSteps: sec('购买流程').map((l) => l.trim()).filter(Boolean).map((l) => l.replace(/^\d+\.\s*/, '')),
    sourceFile: `source-data/brands-md/${file}`,
  };
  for (const n of dev.notes) if (!/^$/.test(n)) void 0;
  return { brand, plans, discount, benchmarks };
}

function main() {
  // 公开仓库不包含 source-data/（原始 MD 与未脱敏图片不公开）：没有源资料时沿用已提交的 data/*.json，不改动任何数据
  if (!fs.existsSync(SRC)) {
    if (!fs.existsSync(path.join(OUT, 'brands.json'))) throw new Error(`缺少 ${path.relative(ROOT, SRC)}，也没有已生成的 data/*.json，无法构建。`);
    console.log(`[import] 未找到 ${path.relative(ROOT, SRC)}，沿用已提交的 data/*.json`);
    return;
  }
  const files = fs.readdirSync(SRC).filter((f) => f.endsWith('.md') && !f.startsWith('00_')).sort();
  const brands = [];
  const plans = [];
  const discounts = [];
  const benchmarks = [];
  const seen = new Set();
  for (const f of files) {
    const r = parseBrandFile(f);
    if (!r) { flag('—', f, '文件标题无法匹配到品牌注册表，已跳过'); continue; }
    if (seen.has(r.brand.id)) { flag(r.brand.id, f, '同一品牌出现多个 MD 文件，后者已跳过'); continue; }
    seen.add(r.brand.id);
    brands.push(r.brand);
    plans.push(...r.plans);
    if (r.discount) discounts.push(r.discount);
    benchmarks.push(...r.benchmarks);
  }
  brands.sort((a, b) => a.order - b.order);
  for (const reg of BRAND_REGISTRY) if (!seen.has(reg.id)) flag(reg.id, 'brands-md', '注册表中的品牌尚未导入 MD 资料，品牌页保持 noindex 草稿状态');

  // 数据日期：取资料库文件声明的更新日期（00_总目录.md），不使用构建时间，避免制造虚假更新。
  let sourceUpdated = null;
  const toc = path.join(SRC, '00_总目录.md');
  if (fs.existsSync(toc)) sourceUpdated = (fs.readFileSync(toc, 'utf8').match(/更新(?:日期)?[：:]\s*(\d{4}-\d{2}-\d{2})/) || [])[1] || null;
  if (!sourceUpdated) flag('—', '00_总目录.md', '未读取到资料更新日期');

  const sources = {
    sourceUpdated,
    currency: 'CNY',
    timezone: 'UTC+8',
    brandFiles: brands.map((b) => ({ brandId: b.id, file: b.sourceFile })),
    kinds: [
      { key: '品牌资料 MD', desc: '套餐价格、流量规则、设备与客户端、优惠码、客服与退款说明，来自站方整理的品牌资料库。' },
      { key: '站长提供', desc: '站长在品牌客户端内截取的节点延迟面板，部分截图由其他网站整理成分时段图（出处见图注），未经第三方复核。' },
      { key: '站长实测', desc: '站长使用 IPCheck.ing（Cloudflare 测速）等工具对单个或几个节点做的单次测速记录。' },
      { key: '品牌方提供', desc: '品牌方自行提供的测速或连通性检测结果，本站仅转录，未独立复测。' },
    ],
  };

  fs.mkdirSync(OUT, { recursive: true });
  const write = (name, data) => fs.writeFileSync(path.join(OUT, name), JSON.stringify(data, null, 2) + '\n', 'utf8');
  write('brands.json', brands);
  write('plans.json', plans);
  write('discounts.json', discounts);
  write('benchmarks.json', benchmarks);
  write('data-sources.json', sources);
  const ph = path.join(OUT, 'price-history.json');
  if (!fs.existsSync(ph)) {
    write('price-history.json', { note: '历史价格档案：每次导入资料后由 scripts/snapshot-prices.mjs 追加快照，不回填、不推算。', snapshots: [] });
  }

  const md = [
    '# 数据导入人工核对报告',
    '',
    `- 资料更新日期：${sourceUpdated || '未知'}`,
    `- 已导入品牌：${brands.length} / ${BRAND_REGISTRY.length}`,
    `- 套餐条目：${plans.length}｜优惠码：${discounts.length}｜实测记录：${benchmarks.length}`,
    `- 待人工核对条目：${review.length}`,
    '',
    '> 本报告由 scripts/import-brands.mjs 自动生成。以下条目为脚本无法确定含义的原始行，未做任何猜测填写。',
    '',
    '| 品牌 | 位置 | 说明 |',
    '|---|---|---|',
    ...review.map((r) => `| ${r.brand} | ${r.where} | ${r.msg.replace(/\|/g, '｜')} |`),
    '',
  ].join('\n');
  fs.mkdirSync(path.join(ROOT, 'reports'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'reports', 'DATA-IMPORT-REVIEW.md'), md, 'utf8');
  console.log(`[import] brands=${brands.length} plans=${plans.length} discounts=${discounts.length} benchmarks=${benchmarks.length} review=${review.length}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
