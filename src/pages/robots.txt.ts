// Robots.txt：正式构建允许抓取全部公开内容（noindex 页面仍允许抓取，以便搜索引擎读到 noindex 指令）。
// 预览构建（SITE_PREVIEW=1）整站 Disallow。
import type { APIRoute } from 'astro';
import { SITE, PREVIEW } from '../lib/site.ts';

export const GET: APIRoute = () => {
  const body = PREVIEW
    ? 'User-agent: *\nDisallow: /\n'
    : `User-agent: *\nAllow: /\nDisallow: /search-index.json\n\nSitemap: ${SITE.url}/sitemap.xml\n`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
