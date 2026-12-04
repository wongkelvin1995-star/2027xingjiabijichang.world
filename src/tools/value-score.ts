// 性价比评分计算：展示服务端算好的品牌分项得分（id="va-scores"），并用与 score.ts 相同的固定锚点做线性试算。
// 网络稳定性与实际测速两项暂不出分，因此不生成 100 分制总分。
import { esc, $, $$, numVal, fmtCNY, fmtPerGB, round } from './shared.ts';
import { ANCHORS, WEIGHTS, linear, type DimKey } from '../lib/score.ts';

type InputKey = keyof typeof ANCHORS;
interface Inputs { entryMonthly: number | null; entryPlan: string | null; minYearly: number | null; minYearlyPlan: string | null; mainstreamPerGB: number | null; mainstreamPlan: string | null; bestPerGB: number | null; bestPerGBPlan: string | null }
interface BrandScore { id: string; name: string; url: string; dims: Record<DimKey, number | null>; inputs: Inputs; ratedTotal: number; ratedMax: number; missing: string[] }
interface Payload { date: string; brands: BrandScore[] }

// 线性折算直接复用 src/lib/score.ts 的 linear：v ≤ best 得满分，v ≥ worst 得 0 分，中间按比例，保留一位小数
const empty = (msg: string): string => `<p class="result-empty">${esc(msg)}</p>`;
const maxOf = (key: DimKey): number => WEIGHTS.find((w) => w.key === key)?.max ?? 0;
const FULL = WEIGHTS.reduce((n, w) => n + w.max, 0);
const INPUT_LABEL: Record<InputKey, string> = { entryMonthly: '最低常规月付', minYearly: '一年最低实付', mainstreamPerGB: '主流档每GB成本', bestPerGB: '最低每GB成本' };
const isPerGB = (k: InputKey): boolean => k === 'mainstreamPerGB' || k === 'bestPerGB';
const fmtIn = (k: InputKey, v: number): string => (isPerGB(k) ? fmtPerGB(v) : fmtCNY(v));
const anchorText = (k: InputKey): string => {
  const a = ANCHORS[k];
  const unit = isPerGB(k) ? '/GB' : '';
  return `不高于 ¥${a.best}${unit} 得满 ${a.max} 分，不低于 ¥${a.worst}${unit} 得 0 分，两者之间按线性折算`;
};

function load(root: HTMLElement): Payload | null {
  const el = root.querySelector('#va-scores') ?? document.getElementById('va-scores');
  if (!el?.textContent) return null;
  try { return JSON.parse(el.textContent) as Payload; } catch { return null; }
}

const bar = (label: string, v: number | null, max: number, nullText = '待可比实测，暂不出分'): string =>
  `<div class="grid grid-cols-[7.5em_1fr_4.5em] items-center gap-3 text-[14px]"><span class="text-navy">${esc(label)}</span>${
    v != null
      ? `<span class="bar" role="img" aria-label="${esc(`${label} ${v} / ${max}`)}"><span style="width:${Math.min(Math.max((v / max) * 100, 0), 100)}%"></span></span>`
      : `<span class="xs muted">${esc(nullText)}</span>`
  }<span class="num text-right">${v != null ? `<strong class="text-navy">${esc(v)}</strong>` : '<span class="muted">—</span>'}<span class="muted"> / ${esc(max)}</span></span></div>`;

export function init(root: HTMLElement): void {
  if (root.dataset.ready) return;
  root.dataset.ready = '1';
  const out = $('[data-result]', root);
  if (!out) return;
  const data = load(root);
  if (!data) {
    out.innerHTML = empty('本页未加载评分数据，暂时无法计算。');
    return;
  }
  const sel = $<HTMLSelectElement>('[name="brand"]', root);
  const modeChips = $$<HTMLButtonElement>('[data-mode]', root);
  const customPanel = $('[data-panel="custom"]', root);
  const KEYS: InputKey[] = ['entryMonthly', 'minYearly', 'mainstreamPerGB', 'bestPerGB'];
  const inputs = Object.fromEntries(KEYS.map((k) => [k, $<HTMLInputElement>(`[name="${k}"]`, root)])) as Record<InputKey, HTMLInputElement | null>;
  let mode = 'brand';
  const current = (): BrandScore | null => data.brands.find((b) => b.id === (sel?.value ?? '')) ?? null;
  const missingNote = `<p class="small muted mt-3">网络稳定性（${maxOf('stability')} 分）与实际测速（${maxOf('speed')} 分）两项需要多品牌同条件的可比样本，目前暂不出分，因此没有 ${FULL} 分制总分。</p>`;

  const renderBrand = (): void => {
    const b = current();
    if (!b) {
      out.innerHTML = empty('选择品牌后，这里会显示各维度得分、用到的原始数值和每一项的计算方式。');
      return;
    }
    const i = b.inputs;
    const inputRow = (k: InputKey, plan: string | null): string => {
      const v = i[k];
      return `<tr><td class="lead" data-label="输入项">${esc(INPUT_LABEL[k])}</td><td class="n" data-label="数值">${v != null ? `<span class="price">${esc(fmtIn(k, v))}</span>` : '<span class="muted">资料未注明</span>'}</td><td data-label="对应套餐">${plan ? esc(plan) : '<span class="muted">—</span>'}</td><td class="n" data-label="折算得分">${v != null ? `${esc(linear(v, ANCHORS[k]))} / ${esc(ANCHORS[k].max)}` : '—'}</td><td data-label="折算规则">${esc(anchorText(k))}</td></tr>`;
    };
    out.innerHTML = `<h4 class="!text-[16px] mb-3"><a href="${esc(b.url)}">${esc(b.name)}</a> 的分项得分</h4>
<div class="space-y-2.5">${WEIGHTS.map((w) => bar(w.label, b.dims[w.key], w.max)).join('')}</div>
<p class="mt-3 pt-2 border-t border-line">已评 ${esc(b.ratedMax)} 分中得 <strong class="text-navy num">${esc(b.ratedTotal)}</strong> 分${b.missing.length ? `<span class="muted">（${esc(b.missing.join('、'))}尚无可比数据）</span>` : ''}</p>
<h4 class="!text-[16px] mt-5 mb-2">价格与单位成本用到的原始数值</h4>
<table class="dtable"><thead><tr><th scope="col">输入项</th><th scope="col" class="n">数值</th><th scope="col">对应套餐</th><th scope="col" class="n">折算得分</th><th scope="col">折算规则</th></tr></thead><tbody>${inputRow('entryMonthly', i.entryPlan)}${inputRow('minYearly', i.minYearlyPlan)}${inputRow('mainstreamPerGB', i.mainstreamPlan)}${inputRow('bestPerGB', i.bestPerGBPlan)}</tbody></table>
<h4 class="!text-[16px] mt-5 mb-2">各维度怎么算</h4>
<ul class="small list-disc pl-5 space-y-1.5">
<li><strong>套餐价格（${maxOf('price')} 分）</strong>：最低常规月付的折算得分与一年最低实付的折算得分相加。一年最低实付在“年付小包、常规年付、最低月付连续付 12 个月”三者中取最小值。${b.dims.price != null ? `该品牌得 ${esc(b.dims.price)} 分。` : '该品牌缺少输入，未出分。'}</li>
<li><strong>单位流量成本（${maxOf('unit')} 分）</strong>：主流档每GB成本的折算得分与最低每GB成本的折算得分相加。主流档指月流量最接近 300 GB 的常规月付档；最低每GB成本在全部常规周期报价中取最小值。${b.dims.unit != null ? `该品牌得 ${esc(b.dims.unit)} 分。` : '该品牌缺少输入，未出分。'}</li>
<li><strong>套餐灵活性（${maxOf('flex')} 分）</strong>：按资料中可选的付款周期种类、常规档位数量、是否提供年付小包、是否提供不限时流量包、是否写明支持第三方客户端逐项累加，封顶 ${maxOf('flex')} 分。</li>
<li><strong>售后与使用体验（${maxOf('service')} 分）</strong>：按资料中的退款说明、客服渠道数量与服务时间、付款方式数量、是否不限设备数逐项累加，封顶 ${maxOf('service')} 分。只依据资料文字，不代表实际服务体验。</li>
<li><strong>网络稳定性与实际测速</strong>：暂不出分，原因见下方说明。</li>
</ul>
${missingNote}<p class="xs muted mt-2">数据日期 ${esc(data.date)} · 锚点固定，不随收录品牌增减而变化 · 得分只统计常规周期套餐，不含限时档与独享定制</p>`;
  };

  const renderCustom = (): void => {
    const vals = {} as Record<InputKey, number | null>;
    for (const k of KEYS) vals[k] = numVal(inputs[k]);
    if (KEYS.every((k) => vals[k] == null)) {
      out.innerHTML = empty('填写任意一项数值后开始试算；价格与单位成本两项各需要填齐两个输入才会给出该维度得分。');
      return;
    }
    const bad = KEYS.find((k) => vals[k] != null && !((vals[k] as number) > 0));
    if (bad) {
      out.innerHTML = empty(`“${INPUT_LABEL[bad]}”需要是大于 0 的数字。`);
      return;
    }
    const sub = (k: InputKey): number | null => (vals[k] != null ? linear(vals[k] as number, ANCHORS[k]) : null);
    const line = (k: InputKey): string => {
      const v = vals[k];
      const s = sub(k);
      return `<li>${esc(INPUT_LABEL[k])}：${v != null && s != null ? `${esc(fmtIn(k, v))} → <strong class="num">${esc(s)}</strong> / ${esc(ANCHORS[k].max)} 分` : '<span class="muted">未填写</span>'}<span class="xs muted block">${esc(anchorText(k))}</span></li>`;
    };
    const sum = (a: number | null, b: number | null): number | null => (a != null && b != null ? round(a + b, 1) : null);
    const price = sum(sub('entryMonthly'), sub('minYearly'));
    const unit = sum(sub('mainstreamPerGB'), sub('bestPerGB'));
    const need = (v: number | null, what: string): string => (v == null ? `<p class="xs muted mt-1">${esc(what)}两项都填写后才会合计。</p>` : '');
    out.innerHTML = `<div class="result"><p class="small muted mb-3">以下为按你输入的数值试算的结果，与任何品牌无关。</p>
<div class="space-y-2.5">${bar('套餐价格', price, maxOf('price'), '两项输入填齐后出分')}${bar('单位流量成本', unit, maxOf('unit'), '两项输入填齐后出分')}</div>
${need(price, '最低常规月付与一年最低实付')}${need(unit, '主流档每GB成本与最低每GB成本')}
<ul class="small list-disc pl-5 space-y-1.5 mt-3">${KEYS.map(line).join('')}</ul></div>
<p class="small muted mt-3">试算只覆盖用固定锚点线性折算的两项；灵活性、售后两项依据资料条目累加，无法用四个数字试算。</p>${missingNote}`;
  };

  const render = (): void => {
    if (customPanel) customPanel.hidden = mode !== 'custom';
    if (mode === 'custom') renderCustom(); else renderBrand();
  };

  modeChips.forEach((chip) =>
    chip.addEventListener('click', () => {
      mode = chip.dataset.mode ?? 'brand';
      modeChips.forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
      render();
    }),
  );
  sel?.addEventListener('change', render);
  root.addEventListener('input', render);
  $('[data-run]', root)?.addEventListener('click', render);
  $('[data-fill]', root)?.addEventListener('click', () => {
    const b = current();
    if (!b) {
      out.innerHTML = empty('请先在上方选择一个品牌，再填入它的数值。');
      sel?.focus();
      return;
    }
    for (const k of KEYS) {
      const el = inputs[k];
      const v = b.inputs[k];
      if (el) el.value = v != null ? String(isPerGB(k) ? round(v, 4) : round(v, 2)) : '';
    }
    render();
  });
  render();
}
