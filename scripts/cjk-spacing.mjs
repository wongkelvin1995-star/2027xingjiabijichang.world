// 构建后整理中文排版（astro.config.mjs 中的 cjkSpacing 集成在 astro build 结束时调用）。
//
// 页面模板里，插值两侧和多行段落之间的空白会在输出中留下半角空格，例如“以 灵动云「拂风」为例”“年付价。 如果只用了”。
// 这里只处理文本节点（不动标签、属性值，以及 <script>/<style>/<pre>/<code>/<textarea> 的内容），只删两类空格：
//   1) 中文（或句末全角标点、右括号、右引号）与中文（或左括号、左引号）之间的空格；
//   2) 句末全角标点（。，；：！？、）之后的空格；后面是间隔号、箭头、乘除号、斜杠等排版符号时保留。
// 中文与英文、数字之间的空格（“共 20 条”“FLYV 进阶方案”）保留；跨元素的空格（“见 <a>评估标准</a>”）不在同一文本节点里，也保留。
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HAN = '\\p{Script=Han}';
const STOP = '。，；：！？、';
const CLOSE = '」』】）”';
const OPEN = '「『【（“';
const SPACE = '[ \\t\\r\\n]+';
const RE_BETWEEN = new RegExp(`([${HAN}${STOP}${CLOSE}])${SPACE}(?=[${HAN}${OPEN}])`, 'gu');
const RE_AFTER_STOP = new RegExp(`([${STOP}])${SPACE}(?=[^\\s·•→←↔|/×÷–—~])`, 'gu');
// 受保护的片段：整段跳过；其余部分是文本节点
const PROTECTED = /(<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>|<pre\b[\s\S]*?<\/pre\s*>|<code\b[\s\S]*?<\/code\s*>|<textarea\b[\s\S]*?<\/textarea\s*>|<!--[\s\S]*?-->|<[^>]*>)/i;

/** 返回整理后的 HTML 与删除的空格处数 */
export function tidyCjkSpacing(html) {
  let removed = 0;
  const parts = html.split(PROTECTED);
  for (let i = 0; i < parts.length; i += 2) {
    const t = parts[i];
    if (!t || !/\S/.test(t)) continue;
    parts[i] = t
      .replace(RE_BETWEEN, (_, a) => { removed++; return a; })
      .replace(RE_AFTER_STOP, (_, a) => { removed++; return a; });
  }
  return { html: parts.join(''), removed };
}

async function htmlFiles(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await htmlFiles(p)));
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}

/** 对构建产物目录里的全部 HTML 执行整理 */
export async function tidyDir(dir) {
  let pages = 0;
  let changed = 0;
  let removed = 0;
  for (const f of await htmlFiles(dir)) {
    pages++;
    const src = await readFile(f, 'utf8');
    const r = tidyCjkSpacing(src);
    if (r.removed > 0) {
      changed++;
      removed += r.removed;
      await writeFile(f, r.html, 'utf8');
    }
  }
  return { pages, changed, removed };
}

/** Astro 集成：只在 astro build 结束时运行，开发服务器不受影响 */
export function cjkSpacing() {
  return {
    name: 'cjk-spacing',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const r = await tidyDir(fileURLToPath(dir));
        const msg = `整理中文之间的多余空格：${r.changed}/${r.pages} 个页面，共 ${r.removed} 处`;
        if (logger?.info) logger.info(msg);
        else console.log(`[cjk-spacing] ${msg}`);
      },
    },
  };
}
