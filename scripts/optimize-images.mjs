// 实测图处理：source-data/*-images/ 原图（只读）→ public/images/benchmarks/*.webp（1400w + 700w）
// 新增图片时在 MANIFEST 中登记一条；未登记的图片不会被发布，并写入人工核对清单。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'source-data');
const OUT = path.join(ROOT, 'public', 'images', 'benchmarks');
const CREDIT = '图源：站长提供的客户端截图，由 jichangjiedian.blog 整理成图';

export const MANIFEST = [
  { dir: 'peak-hour-images', match: '暮光加速', out: 'muguang-latency-0100', brandId: 'muguang', testId: 'muguang-t1', kind: 'latency-panel', alt: '暮光加速 01:00–02:00 凌晨时段节点延迟实测图：60 个节点各地区平均延迟', caption: '暮光加速 · 北京时间 01:00–02:00 节点延迟面板（2026-11-30 至 12-02 之间）', credit: CREDIT },
  { dir: 'peak-hour-images', match: '隐形人', out: 'yinxingren-latency-0700', brandId: 'yinxingren', testId: 'yinxingren-t1', kind: 'latency-panel', alt: '隐形人 07:00–08:00 早间时段节点延迟实测图：60 个节点响应与超时情况', caption: '隐形人 · 北京时间 07:00–08:00 节点延迟面板（2026-11-30 至 12-02 之间）', credit: CREDIT },
  { dir: 'peak-hour-images', match: '飞猫云', out: 'flycat-latency-1100', brandId: 'flycat', testId: 'flycat-t1', kind: 'latency-panel', alt: '飞猫云 11:00–12:00 午间时段节点延迟实测图：19 个节点各地区延迟', caption: '飞猫云 · 北京时间 11:00–12:00 节点延迟面板（2026-11-30 至 12-02 之间）', credit: CREDIT },
  { dir: 'peak-hour-images', match: '梯子云', out: 'laddercloud-latency-1400', brandId: 'laddercloud', testId: 'laddercloud-t1', kind: 'latency-panel', alt: '梯子云 14:00–15:00 下午时段节点延迟实测图：49 个可识别节点延迟与异常节点', caption: '梯子云 · 北京时间 14:00–15:00 节点延迟面板（2026-11-30 至 12-02 之间）', credit: CREDIT },
  { dir: 'peak-hour-images', match: 'FLYV', out: 'flyv-latency-1700', brandId: 'flyv', testId: 'flyv-t1', kind: 'latency-panel', alt: 'FLYV 17:00–18:00 傍晚时段节点延迟实测图：60 个节点各地区平均延迟', caption: 'FLYV · 北京时间 17:00–18:00 节点延迟面板（2026-11-30 至 12-02 之间）', credit: CREDIT },
  { dir: 'peak-hour-images', match: '灵动云', out: 'lingdongyun-latency-2000', brandId: 'lingdongyun', testId: 'lingdongyun-t1', kind: 'latency-panel', alt: '灵动云 2026-11-29 20:00–21:00 晚高峰节点延迟实测图：60 个节点逐个延迟读数', caption: '灵动云 · 2026-11-29 北京时间 20:00–21:00 节点延迟面板', testDate: '2026-11-29', credit: CREDIT },
  { dir: 'latency-images', match: '全节点延迟报告', out: 'lingdongyun-latency-report', brandId: 'lingdongyun', testId: 'lingdongyun-t1', kind: 'latency-panel', alt: '灵动云全节点延迟报告：新加坡、香港、台湾、日本、美国 60 个节点延迟列表', caption: '灵动云 · 2026-11-29 全节点延迟报告（品牌客户端截图整理）', testDate: '2026-11-29', credit: '图源：站长提供的灵动云客户端截图整理' },
  { dir: 'speedtest-images', match: '四节点测速图', out: 'lingdongyun-speed-4nodes', brandId: 'lingdongyun', testId: null, kind: 'speedtest', alt: '灵动云新加坡、日本、美国、香港四个节点的 Cloudflare Speed Test 下载、上传、延迟与抖动读数', caption: '灵动云 · 四节点 Cloudflare Speed Test 汇总（原图只标注测试时段 01:08–01:15，未标注日期）', testDate: null, credit: '图源：站长提供，已隐去节点 IP 与 ASN 信息', review: '原图未标注测试日期，页面如实说明“日期未注明”，不参与任何按日期的比较。' },
  { dir: 'speedtest-images', match: '宽带测速报告', out: 'lingdongyun-speed-brand-1130', brandId: 'lingdongyun', testId: 'lingdongyun-t4', kind: 'brand-speed', alt: '灵动云 2026-11-30 10:40 新加坡出口宽带测速与 17 项服务连通性检测结果', caption: '灵动云 · 2026-11-30 10:40 新加坡出口测速与连通性检测（品牌方提供）', testDate: '2026-11-30', credit: '图源：品牌方提供，本站未独立复测' },
];

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const images = [];
  const unregistered = [];
  const used = new Set();
  for (const dir of ['latency-images', 'speedtest-images', 'peak-hour-images']) {
    const abs = path.join(SRC, dir);
    if (!fs.existsSync(abs)) continue;
    for (const f of fs.readdirSync(abs).filter((f) => /\.(png|jpe?g|webp)$/i.test(f))) {
      const m = MANIFEST.find((x) => x.dir === dir && f.includes(x.match));
      if (!m) { unregistered.push(`${dir}/${f}`); continue; }
      used.add(m.out);
      const input = path.join(abs, f);
      const meta = await sharp(input).metadata();
      const w = Math.min(meta.width, 1400);
      const big = path.join(OUT, `${m.out}.webp`);
      const small = path.join(OUT, `${m.out}-700.webp`);
      const srcStat = fs.statSync(input);
      if (!fs.existsSync(big) || fs.statSync(big).mtimeMs < srcStat.mtimeMs) {
        await sharp(input).resize({ width: w }).webp({ quality: 80 }).toFile(big);
        await sharp(input).resize({ width: 700 }).webp({ quality: 78 }).toFile(small);
      }
      const out = await sharp(big).metadata();
      images.push({ file: `${dir}/${f}`, src: `/images/benchmarks/${m.out}.webp`, srcSmall: `/images/benchmarks/${m.out}-700.webp`, width: out.width, height: out.height, brandId: m.brandId, testId: m.testId, kind: m.kind, alt: m.alt, caption: m.caption, testDate: m.testDate ?? null, credit: m.credit, review: m.review ?? null });
    }
  }
  fs.writeFileSync(path.join(ROOT, 'data', 'benchmark-images.json'), JSON.stringify({ note: '由 scripts/optimize-images.mjs 生成。原图保存在 source-data/，不直接发布。', images, unregistered }, null, 2) + '\n', 'utf8');
  console.log(`[images] published=${images.length} unregistered=${unregistered.length}`);
  if (unregistered.length) console.log('  未登记（未发布）：', unregistered.join(', '));
}
main();
