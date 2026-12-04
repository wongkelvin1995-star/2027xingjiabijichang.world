// Astro Content Collections：原创文章（Markdown）。frontmatter 同时被 scripts/build-seo-registry.mjs 读取，
// 因此请保持“每行一个 key: value，数组写成 JSON 形式”的简单格式。
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const articles = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/articles' }),
  schema: z.object({
    articleId: z.number().int().min(1).max(60),
    title: z.string().min(8),
    h1: z.string().min(6),
    description: z.string().min(50).max(140),
    category: z.string(),
    primaryKeyword: z.string(),
    secondaryKeywords: z.array(z.string()).default([]),
    publishDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    updatedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    links: z.array(z.string()).default([]),
    source: z.string().optional(),
    draft: z.boolean().default(false),
  }),
});

export const collections = { articles };
