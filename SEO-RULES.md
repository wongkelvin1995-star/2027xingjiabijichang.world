# SEO 规则（SEO-RULES）

适用于 https://2027xingjiabijichang.world/ 的全部页面与文章。策略、关键词归属与 Bing 操作步骤见 `seo-planning/SEO-MASTER.md`；本文件只规定“怎么写、怎么配置”。

**总原则**：元数据只从注册表读取。页面（`.astro`）中不写 `<title>`、description、canonical 和 H1 文本，全部由 `<Base path="...">` 从 `seo-planning/TITLE-REGISTRY.json` 输出；要改文案，改 `scripts/seo-source.mjs`（品牌页改 `BRAND_META`，文章改 frontmatter），再运行 `npm run data`。

---

## 1. Title

- **来源**：普通页面为 `PAGES[url].title`，品牌页为 `BRAND_META[id].title`，文章为 frontmatter 的 `title`。
- **核心词**：只有首页 Title 以“性价比机场”为主词。其他页面不得以“性价比机场”开头或作为主词；信任类页面可在末尾使用“｜性价比机场 2027”作站名后缀。
- **结构**：`主词｜补充说明`。主词放最前，补充说明写本页独有的内容（档位、周期、研究角度），不堆叠同义词。
- **长度**：现有 Title 为 15–32 个字符（按字符计，中英文各算 1），新增页面保持在这一范围内。
- **年份**：需要年份时写“2027”；文章与页面都不写“最新”“今日”等会过时的时间词。
- **用词**：不使用“最好、第一、最快、最稳、100%、永不掉线、保证、必买、闭眼入”等绝对化或促销用语；不写“官方”“官网认证”等暗示本站或链接具有品牌官方身份的字样（如实转述品牌自己的客户端政策，例如“仅限官方客户端”，不在此列）；品牌页 Title 不承接“官网 / 下载 / 客户端”意图。
- **唯一**：全站 Title 不得重复，由 `SEO-CANNIBALIZATION.json` 的 `duplicateTitles` 检查。
- **分类榜**：`/ranking/` 的 Title 与 H1 不使用“性价比”一词。

## 2. H1

- 每页只有一个 H1，由 `Base.astro` 输出 `PAGES[url].h1`；首页使用 `hero={false}` 并自行渲染 `<h1>{meta('/').h1}</h1>`。**页面内不得再写 H1**。
- 品牌页 H1 由生成脚本统一为“`品牌名`套餐价格与消费研究”。
- H1 与 Title 服务同一意图，但措辞可以不同；H1 同样不以“性价比机场”为主词（首页除外），`/about/` 的“关于性价比机场”属于站名用法。
- 页面区块标题从 H2 开始，依次使用 H3、H4，不跳级。
- 全站 H1 不得重复（`duplicateH1` 检查）。

## 3. Description

- 来源与 Title 相同；文章的 `description` 为 50–140 字（内容集合 schema 强制），但站点审计对 50–130 字以外的 Description 给出 WARN，文章也宜控制在 130 字以内。现有非文章页面为 60–87 字、已加入的文章为 79–102 字，新增页面建议控制在 60–90 字。
- 写清本页能回答什么问题、包含哪些数据或工具，句子完整，不堆关键词。
- 出现的价格、流量、档位名称必须与 `data/*.json` 一致；资料更新导致不一致时，同步修改 `BRAND_META`（见 `CLAUDE.md` 第七节）。
- 不写评分、销量、用户数、“推荐指数”等资料中不存在的数字。
- 全站不得重复（`duplicateDescriptions` 检查）。`og:title`、`og:description` 默认与 Title、Description 相同，首页单独设置。

## 4. Canonical

- 每页的 canonical 为 `https://2027xingjiabijichang.world` + 注册表 URL：https、绝对地址、带尾斜杠，由 `Base.astro` 输出。页面不得自行覆盖。
- 站内不生成带查询参数的页面；工具的筛选状态只存在于浏览器中，不产生新 URL。
- 预览构建同样输出正式域名的 canonical，并整体 noindex。

## 5. URL

- 小写英文与短横线，语义清晰：`/plans/annual/`、`/budget/under-10/`。不用中文、不加日期、不加参数。
- `astro.config.mjs` 设定 `trailingSlash: 'always'` 与 `build.format: 'directory'`：所有站内 URL 必须带尾斜杠。
- 品牌页：`/brands/<id>/`，`id` 来自 `scripts/import-brands.mjs` 的 `BRAND_REGISTRY`，品牌改名也不改 id。
- 文章：`/articles/<slug>/`，`slug` 即文件名（英文短横线），发布后不再修改。
- 一个搜索意图只有一个 URL；不为关键词变体、筛选参数、单条 FAQ、“A vs B”对比建页。
- 未在 `PAGES` 登记的 path 传给 `<Base>` 会直接构建报错；登记流程见 `seo-planning/SEO-MASTER.md` 第 3 节。

## 6. 内部链接

- 一律使用站内绝对路径并带尾斜杠（`/knowledge/refund/`），只链接已登记页面、`/brands/<id>/` 与已发布文章。FAQ 中的链接会被 `hasPage()` 过滤，未登记路径不会渲染。
- 面包屑由注册表的 `parent` 决定；页尾“相关页面”由 `build-seo-registry.mjs` 的 `RELATED` 生成、`RelatedLinks` 组件渲染，锚文本取目标页的 `crumb`。
- 正文内链使用描述性锚文本（如“年付回本计算”），避免全站用同一关键词锚文本反复指向同一页面，尤其不要用“性价比机场”大量指向首页。
- 内容相邻的页面按 `CANNIBALIZATION_RULES` 的分工互相引用，引用而不复制对方的表格或段落。
- **品牌外链**：只使用 `brand.affiliateUrl`，必须带 `rel="sponsored nofollow noopener"` 与 `target="_blank"`，链接文字附近要有“推广链接”字样。
- 不链接 `CROSS_SITE` 中的其他站点，不建立站群互链。

## 7. Sitemap

- `/sitemap.xml` 由 `src/pages/sitemap.xml.ts` 生成，只包含注册表中 `indexStatus` 为 `index` 的页面，按 URL 排序。
- `lastmod` 取注册表的真实内容修改日期：文章取 frontmatter 的 `updatedDate`，没有时取 `publishDate`（不读 `LASTMOD`）；其他页面以手工登记的 `LASTMOD` 优先，品牌页其次取资料更新日期 `sourceUpdated`，其余取 `SITE.launchDate`（`seo-source.mjs` 中登记的基准日期）。**禁止使用构建时间**，内容没变就不改日期。
- noindex 页面、草稿和未导入资料的品牌不进入 sitemap；预览构建输出空 sitemap。

## 8. Robots

- 正式构建的 `robots.txt`：`Allow: /`，`Disallow: /search-index.json`（站内搜索索引），并给出 sitemap 地址。
- 预览构建（`SITE_PREVIEW=1`）：`Disallow: /`。
- noindex 页面在 robots.txt 中**不屏蔽**，让搜索引擎能读到页面上的 noindex 指令。
- 页面 `meta robots`：可收录页为 `index, follow, max-image-preview:large`；noindex 页与预览构建为 `noindex, follow`。

## 9. 结构化数据

现行输出：

| 类型 | 输出位置 | 说明 |
|---|---|---|
| `WebSite`（含 `Organization` 作为 publisher） | 首页 | 站名、英文名、语言 |
| `WebPage` | 每页 | name、description、`dateModified`（取注册表 lastmod） |
| `BreadcrumbList` | 除首页外的每页 | 与可见面包屑一致 |
| `FAQPage` | FAQ 归属页（`<Faq owner>`）与品牌页 | 每条 FAQ 只在其归属页输出一次 |
| `ItemList` | 首页、`/ranking/`、`/articles/` | 列表顺序与页面可见顺序一致 |
| `Article`（作者与发布者为站点 `Organization`） | 每篇文章页 | headline 取 H1；`datePublished` 取 frontmatter 的 `publishDate`，`dateModified` 取 `updatedDate`（缺省时同 `publishDate`）；`articleSection` 为分类 |

规则：

- 结构化数据必须与页面可见内容一致，不输出页面上看不到的问答、列表或数字。
- 不输出 `AggregateRating`、`Review`、星级评分，也不为套餐输出带价格的 `Product` / `Offer`：本站不销售套餐，也没有用户评价数据。
- 编辑推荐顺序的 `ItemList` 不得描述为数据排名；数据榜单的顺序必须与真实字段排序一致。
- 文章页的 `Article` 只用页面上可见的标题、摘要、日期与分类：`datePublished`、`dateModified` 取 frontmatter 的真实日期，作者与发布者使用站点名称，不虚构个人作者。今后新增其他类型时同样遵守这些规则。

## 10. noindex

- **何时使用**：页面内容条件不足（例如 `/price-archive/` 目前只有一期价格快照，无法对照）；预览构建整站 noindex。资料未导入的品牌在注册表中标为 `draft`，不生成页面。
- **怎样设置**：把 URL 加入 `scripts/build-seo-registry.mjs` 的 `NOINDEX` 集合（推荐，注册表与 sitemap 会同步），或在页面上使用 `<Base noindex>`（只影响 meta robots，需同时确认 sitemap 不含该页）。
- noindex 页面保留 `follow`，站内可以继续链接它，但不分配关键词、不提交 IndexNow。
- **解除**：条件满足后（例如价格档案积累到可以对照的多期快照）从 `NOINDEX` 移除，在 `LASTMOD` 登记日期，运行 `npm run data` 并重新构建。

## 11. 发布前检查

1. `npm run data`：`seo-planning/SEO-CANNIBALIZATION.json` 中各项检查为空，`homeOwnsCore` 为 `true`。
2. `npm run verify`：构建、站点审计（`scripts/audit-site.mjs`）与单元测试（`tests/unit/`）全部通过。
3. 正式部署只用正式构建；预览环境设置 `SITE_PREVIEW=1`。
4. 不擅自部署、不改 DNS、不提交 IndexNow、不提交密钥：这些操作由站长执行。
