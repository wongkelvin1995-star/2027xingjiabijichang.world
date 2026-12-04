// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import { cjkSpacing } from './scripts/cjk-spacing.mjs';

// 静态生成（SSG），兼容 Cloudflare Pages / GitHub Pages 等静态托管。
// cjkSpacing：构建结束时删除中文之间由模板插值产生的多余半角空格（规则见 scripts/cjk-spacing.mjs）。
export default defineConfig({
  site: 'https://2027xingjiabijichang.world',
  trailingSlash: 'always',
  build: { format: 'directory', inlineStylesheets: 'auto' },
  compressHTML: true,
  integrations: [cjkSpacing()],
  vite: { plugins: [tailwindcss()] },
});
