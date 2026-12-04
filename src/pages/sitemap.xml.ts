// XML Sitemap：只包含注册表中 indexStatus=index 的页面；lastmod 取注册表登记的真实内容修改日期。
import type { APIRoute } from 'astro';
import { indexablePages, PREVIEW } from '../lib/site.ts';

export const GET: APIRoute = () => {
  const pages = PREVIEW ? [] : indexablePages().sort((a, b) => a.url.localeCompare(b.url));
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages
    .map((p) => `  <url><loc>${p.canonical}</loc>${p.lastmod ? `<lastmod>${p.lastmod}</lastmod>` : ''}</url>`)
    .join('\n')}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
