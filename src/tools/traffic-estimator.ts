// 07 每月流量需求估算：各用途「每天小时数 × 每小时参考流量 × 30 天」之和，加每月下载量。参考值来自 pricing.ts 的 USAGE_RATES。
import { loadData, esc, $, numVal, offerTableHTML, estimateMonthlyGB, USAGE_RATES, fmtGB, round } from './shared.ts';

const HEADROOM = 1.2; // 留约 20% 余量
const STEP = 10; // 建议值向上取整到 10 GB
const TOP = 5;
const empty = (msg: string): string => `<p class="result-empty">${esc(msg)}</p>`;

export function init(root: HTMLElement): void {
  if (root.dataset.ready) return;
  root.dataset.ready = '1';
  const out = $('[data-result]', root);
  if (!out) return;
  const data = loadData();
  const downloadEl = $<HTMLInputElement>('[name="download"]', root);

  const render = (): void => {
    const hours: Record<string, number> = {};
    let invalid = false;
    let hourSum = 0;
    for (const r of USAGE_RATES) {
      const v = numVal($<HTMLInputElement>(`[name="h-${r.key}"]`, root));
      if (v == null) continue;
      if (v < 0 || v > 24) invalid = true;
      hours[r.key] = v;
      hourSum += v;
    }
    const download = numVal(downloadEl) ?? 0;
    if (invalid || download < 0) {
      out.innerHTML = empty('每天小时数请填 0 到 24 之间的数字，每月下载量不能为负数。');
      return;
    }
    const total = estimateMonthlyGB(hours, download);
    if (!(total > 0)) {
      out.innerHTML = empty('至少填写一项用途的每天使用时长，或填写每月下载量，这里会给出每月流量的粗略估算。');
      return;
    }
    const parts = USAGE_RATES.map((r) => ({ label: r.label, gb: estimateMonthlyGB({ [r.key]: hours[r.key] ?? 0 }, 0) }));
    if (download > 0) parts.push({ label: '文件下载 / 更新', gb: round(download, 1) });
    const used = parts.filter((p) => p.gb > 0).sort((a, b) => b.gb - a.gb);
    const suggest = Math.ceil((total * HEADROOM) / STEP) * STEP;

    let html = `<div class="result"><div class="grid gap-4 grid-cols-1 xs:grid-cols-2"><div class="stat"><span class="stat-label">估算每月用量</span><span class="stat-value">约 ${esc(fmtGB(total))}</span><span class="xs muted">按每月 30 天计算</span></div><div class="stat"><span class="stat-label">建议关注的每月流量</span><span class="stat-value">不少于 ${esc(fmtGB(suggest))}</span><span class="xs muted">在估算值上留约 20% 余量</span></div></div></div>`;
    html += `<ul class="mt-4 grid gap-3">${used
      .map((p) => {
        const share = Math.min(100, Math.max(1, (p.gb / total) * 100));
        return `<li class="min-w-0"><div class="flex justify-between gap-3 small"><span class="min-w-0">${esc(p.label)}</span><span class="num flex-none">约 ${esc(fmtGB(p.gb))}</span></div><div class="bar mt-1" aria-hidden="true"><span style="width:${share.toFixed(1)}%"></span></div></li>`;
      })
      .join('')}</ul>`;
    if (hourSum > 24) html += `<p class="small muted mt-3">各项时长相加超过了每天 24 小时。如果是多台设备或多人同时使用，这样填是合理的；否则请检查是否有重复计算。</p>`;

    if (data) {
      const monthly = data.offers.filter((o) => o.c === 'monthly' && o.mg != null);
      const fit = monthly.filter((o) => (o.mg as number) >= suggest).sort((a, b) => a.p - b.p || (a.pg ?? Infinity) - (b.pg ?? Infinity));
      if (fit.length > 0) {
        const top = fit.slice(0, TOP);
        html += `<p class="mt-4">已收录的常规月付套餐中，有 <strong>${fit.length} 个</strong>每月流量不少于 ${esc(fmtGB(suggest))}。${fit.length > top.length ? `以下是其中月付金额较低的 ${top.length} 个` : '全部列出如下'}（按实付金额从低到高）：</p><div class="mt-2">${offerTableHTML(top)}</div>`;
      } else {
        const max = monthly.reduce((m, o) => Math.max(m, o.mg as number), 0);
        html += `<p class="callout callout-warn small mt-4">已收录的常规月付套餐中没有每月流量达到 ${esc(fmtGB(suggest))} 的档位${max > 0 ? `，目前收录的月付档最大为 ${esc(fmtGB(max))}/月` : ''}。可以考虑分摊到多个套餐，或核对填写的时长是否偏高。</p>`;
      }
      html += `<p class="xs muted mt-3">套餐数据日期 ${esc(data.date)} · 实付金额以品牌结算页为准</p>`;
    } else {
      html += `<p class="small muted mt-4">本页未加载套餐数据，无法列出对应档位的套餐。</p>`;
    }
    html += `<p class="callout small mt-3">以上只是粗略估算：每小时流量取常见码率的近似值，实际用量会随平台、画质设置、自动播放与后台同步而变化；部分线路还可能按倍率计流量。建议先买月付用一个月，以面板上的实际用量为准再调整档位。</p>`;
    out.innerHTML = html;
  };

  root.addEventListener('input', render);
  $('[data-reset]', root)?.addEventListener('click', () => {
    root.querySelectorAll<HTMLInputElement>('input[type="number"]').forEach((el) => { el.value = ''; });
    render();
  });
  render();
}
