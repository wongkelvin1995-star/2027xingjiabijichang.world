# 性价比机场 · Value Airport 2027

2027 年度机场综合消费决策门户：整理各品牌公开的套餐价格、流量规则与实测记录，提供价格研究、流量成本计算、选购指南和实测档案。简体中文，货币 CNY，时间 UTC+8，目标搜索引擎 Bing。

- 站点地址：https://2027xingjiabijichang.world/
- 当前状态（2026-12-04）：**尚未部署**；未进行 Bing 站点验证，未提交 sitemap 或 IndexNow。
- 规格与规则：`PROJECT-MASTER.md`（项目总规格）、`CLAUDE.md`（长期执行规范）、`SEO-RULES.md`（SEO 写法）、`seo-planning/SEO-MASTER.md`（SEO 策略与 Bing 步骤）。

## 技术栈

| 组件 | 版本 | 用途 |
|---|---|---|
| Astro | 7.4 | 静态生成（SSG），`trailingSlash: 'always'`，目录式输出 |
| Tailwind CSS | 4.3（`@tailwindcss/vite`） | 样式；设计令牌在 `src/styles/global.css` 的 `@theme` |
| TypeScript | 6.0（`astro/tsconfigs/strict`） | 类型检查 |
| zod | 4.6 | `src/lib/data.ts` 读取数据时校验 |
| sharp | 0.35 | `npm run images` 把实测原图转为 WebP |
| Playwright | 1.65 | 端到端测试 |
| Node.js | ≥ 22.23.4 | Astro 7.4 的最低要求 |

页面不加载任何第三方脚本、字体或图片；计算工具、收藏清单和站内搜索都在浏览器本地运行。

## 常用命令

| 命令 | 作用 |
|---|---|
| `npm install` | 安装依赖 |
| `npm run dev` | 本地开发服务器 |
| `npm run data` | 解析 `source-data/brands-md/*.md` → `data/*.json`，并重建 `seo-planning/*.json`（`build` 前自动执行） |
| `npm run images` | `source-data/*-images/` 原图 → `public/images/benchmarks/*.webp`（需先在 MANIFEST 登记） |
| `npm run build` | 先执行 `npm run data`，再构建到 `dist/`；构建结束时由 `scripts/cjk-spacing.mjs` 删除中文之间、句末全角标点之后多余的半角空格（`npm run dev` 不做这一步） |
| `SITE_PREVIEW=1 npm run build` | 预览构建：全站 noindex、robots 全部禁止、sitemap 为空（PowerShell 中写作 `$env:SITE_PREVIEW='1'; npm run build`） |
| `npm run preview` | 本地预览 `dist/` |
| `npm run check` | `astro check` 类型与模板检查 |
| `npm run audit` | 对 `dist/` 做 SEO、链接、数据一致性检查（`scripts/audit-site.mjs`） |
| `npm run test:calc` | 单元测试：资料导入一致性、计算函数、评分、SEO 注册表与构建后的中文空格整理（`node --test tests/unit/`） |
| `npm run test:e2e` | Playwright 端到端测试（对已构建的 `dist/` 运行，不会触发构建；配置见 `playwright.config.ts`） |
| `npm run verify` | `build` + `audit` + `test:calc`，部署前必须通过 |
| `npm run indexnow` | 向 IndexNow 提交变化的 URL（`scripts/indexnow.mjs`，默认只预演；仅在正式上线后由站长执行） |
| `node scripts/snapshot-prices.mjs` | 把当前入门月付价与最低年付价追加到价格档案 |

> `scripts/audit-site.mjs`、`scripts/indexnow.mjs`、`tests/unit/`（5 个测试文件）与 `tests/e2e/`（3 个用例文件及公共辅助文件）均已在仓库中。`npm run audit` 只读检查 `dist/`，结果写入 `reports/AUDIT-RESULT.json`，存在 ERROR 级问题时退出码为 1。`npm run indexnow` 默认只演练、不联网，加 `--submit` 才会真正提交，且需要站长自备的 `indexnow.config.json`（由 `indexnow.config.example.json` 复制，不提交到仓库）与已部署的密钥文件。本文件不记录任何测试或审计的运行结果，以每次实际运行的输出为准。

## 目录结构

```
├─ source-data/             原始资料备份（只读：不修改、不删除、不放进 public/）
│  ├─ brands-md/            00_ 开头为总览，01–20 为品牌资料
│  ├─ peak-hour-images/     分时段延迟面板原图与时段说明
│  ├─ latency-images/       延迟报告原图
│  └─ speedtest-images/     测速原图
├─ data/                    生成的数据 JSON（不手改）
├─ reports/                 DATA-IMPORT-REVIEW.md（导入时需人工核对的原始行）、AUDIT-RESULT.json（站点审计输出）等报告
├─ seo-planning/            SEO 注册表（生成物）、FAQ-REGISTRY.json（人工维护）与策略文档
├─ scripts/
│  ├─ import-brands.mjs     品牌 MD → data/*.json；BRAND_REGISTRY 定义品牌 id 与编辑推荐顺序
│  ├─ seo-source.mjs        关键词、页面元数据、冲突规则的唯一人工维护源
│  ├─ build-seo-registry.mjs 生成 seo-planning/*.json（含 NOINDEX、LASTMOD、RELATED 配置）
│  ├─ optimize-images.mjs   实测图转换（MANIFEST 登记）
│  ├─ snapshot-prices.mjs   价格快照
│  ├─ cjk-spacing.mjs       构建结束时整理中文之间多余的半角空格（astro.config.mjs 中的集成）
│  ├─ audit-site.mjs        构建后站点审计（只读 dist/）
│  └─ indexnow.mjs          IndexNow 提交工具（默认演练，不联网）
├─ public/                  favicon、默认分享图、实测图 WebP
├─ src/
│  ├─ layouts/Base.astro    输出 head 元数据、面包屑、H1、数据日期、相关页面
│  ├─ components/           通用组件；components/tools/ 为 15 项交互工具
│  ├─ tools/                工具的浏览器端脚本
│  ├─ lib/                  data.ts（数据入口）pricing.ts（纯计算）score.ts（评分）site.ts（注册表、导航、FAQ、JSON-LD）
│  ├─ content/articles/     原创文章（Markdown，schema 见 src/content.config.ts）
│  ├─ pages/                页面路由；robots.txt.ts、sitemap.xml.ts、search-index.json.ts
│  └─ styles/global.css
└─ tests/                   unit/（导入、计算、评分、注册表与中文空格整理的单元测试）、e2e/（Playwright）
```

## 新增或更新品牌资料

1. 把资料 MD 放入 `source-data/brands-md/`，文件名为 `NN_品牌.md`。**新品牌**还要在 `scripts/import-brands.mjs` 的 `BRAND_REGISTRY` 登记 id、名称与标题匹配词（顺序即站方指定的编辑推荐顺序），并在 `scripts/seo-source.mjs` 的 `BRAND_KEYWORD_NAMES`、`BRAND_META` 中登记。注意：品牌关键词编号 151–210 只为 20 家品牌预留，已经用满；`BRAND_KEYWORD_NAMES` 超过 20 家时，`scripts/build-seo-registry.mjs` 会直接报错并停止生成，需要站长先调整 300 词规划与编号段（见 `seo-planning/SEO-MASTER.md` 第 2 节）。
2. 新的实测图放入对应的 `source-data/*-images/`，在 `scripts/optimize-images.mjs` 的 `MANIFEST` 登记（文件匹配词、输出名、品牌、对应实测记录、alt、说明文字、图源署名），然后运行 `npm run images`。`npm run build` 不会重新生成图片，生成的 WebP 需要一并提交。
3. 运行 `npm run data`，逐条阅读 `reports/DATA-IMPORT-REVIEW.md`；无法确定的内容保持“资料未注明”，不要猜测填写。
4. 套餐特点有变化时，同步修改 `BRAND_META` 中的 Title / Description，并在 `scripts/build-seo-registry.mjs` 的 `LASTMOD` 登记该页的修改日期；然后运行 `node scripts/snapshot-prices.mjs`。
5. 运行 `npm run verify`，通过后再部署。

详细说明见 `seo-planning/DATA-SOURCES.md`。

## 部署到 Cloudflare Pages（待站长执行）

本项目没有部署过。以下为建议配置，由站长在 Cloudflare 控制台操作：

| 设置项 | 值 |
|---|---|
| 构建命令 | `npm run build` |
| 输出目录 | `dist` |
| 根目录 | 仓库根目录 |
| 环境变量（生产） | `NODE_VERSION`：满足 `>=22.23.4` 的 Node 版本；**不要**设置 `SITE_PREVIEW` |
| 环境变量（预览） | `NODE_VERSION` 同上；`SITE_PREVIEW` = `1`，使预览地址整站 noindex |

说明：

- 构建过程会执行 `npm run data`，因此 `source-data/` 与 `data/` 需要在仓库中；`public/images/benchmarks/` 中的 WebP 也需要提交。
- 自定义域名 `2027xingjiabijichang.world` 的绑定与 DNS 由站长操作。
- 部署后先检查 `/robots.txt`、`/sitemap.xml` 与任一页面的 `meta robots`，再按 `seo-planning/SEO-MASTER.md` 第 6 节进行 Bing Webmaster Tools 设置；IndexNow 只对内容真实变化的 URL 提交。
- 也可部署到其他静态托管平台，配置相同（构建命令 + `dist` 目录）。

## 内容与数据规则（摘要）

- 价格、流量、优惠码、节点数、延迟、速度等数字只来自 `data/*.json` 或 `src/lib/pricing.ts` 的计算；资料没有的写“资料未注明”。
- 编辑推荐顺序（`brand.order`）是站方指定的，只能标注为“编辑推荐”；数据榜单按真实字段排序并写明排序字段与数据日期。
- 实测记录必须带来源类型、日期、时段；单次测试不写成长期表现，不同时段的延迟面板不互相排名。
- 品牌外链使用 `affiliateUrl`，带 `rel="sponsored nofollow noopener" target="_blank"`，附近注明“推广链接”。
- 完整规则见 `CLAUDE.md`。
