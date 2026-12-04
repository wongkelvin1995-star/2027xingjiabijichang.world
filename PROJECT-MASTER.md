# PROJECT-MASTER · 性价比机场 Value Airport 2027 项目总规格

> **关于本文件**：项目规格最初以《VALUE AIRPORT 2027 · CLAUDE CODE MASTER DEVELOPMENT WORLD ULTIMATE V1.0》下达，原文没有保存在仓库中。本文件是其中文整理版，依据 `CLAUDE.md`、`scripts/seo-source.mjs`、`scripts/import-brands.mjs`、`src/` 中已实现的代码与生成的注册表编写。凡标注“据实现归纳”的部分，表示原规格的具体措辞已无法核对，内容按仓库现状描述。
>
> 规格与代码冲突时，以 `CLAUDE.md` 的“不可违反的规则”为最高约束；数字一律以 `data/*.json` 与 `seo-planning/*.json` 的最新生成结果为准。本文所述状态截至 2026-12-04：**网站尚未部署**，未进行任何搜索引擎提交。

---

## 第一章 项目身份与目标

| 项目 | 内容 |
|---|---|
| 站名 | 性价比机场 · Value Airport 2027 |
| 口号 | 不止于便宜，更在于值得。 |
| 域名 | https://2027xingjiabijichang.world/ |
| 定位 | 2027 年度机场综合消费决策门户：价格研究、流量成本、消费指南、真实实测档案 |
| 语言 / 货币 / 时区 | 简体中文 / CNY / UTC+8 |
| 目标搜索引擎 | Bing |
| 技术形态 | Astro 静态生成，可部署到任意静态托管（建议 Cloudflare Pages） |

目标：

1. 让读者用真实的价格、流量与实测资料，按自己的预算和用量做购买决定，而不是只看一张推荐榜。
2. 把“便宜”和“值得”分开：用每 GB 成本、折合月费与实际付款金额的区别、流量使用率等指标解释价格。
3. 公开数据来源、计算方法和商业关系，让每个结论都能被核对。

本站不销售套餐，不是任何品牌的官方网站或下载站，不处理品牌售后。品牌外链为推广链接，并在页面上披露。

---

## 第二章 六大融合框架

原规格以六个框架的融合描述整体方案。仓库中可确认原名的有三个（见 `src/styles/global.css` 首行注释）；另外三个的原始名称未能保存，下表第 4–6 项为**据实现归纳**的描述性称呼。

| # | 框架 | 在本项目中的落实 |
|---|---|---|
| 1 | Consumer Intelligence Portal PRO（消费情报门户） | 以消费决策为主线的信息架构：12 个内容中心、15 项计算与比较工具、按预算与人群分流 |
| 2 | Swiss Grid（瑞士网格） | `grid12` 栅格、严格对齐、克制配色、数据表优先，标题左侧色条统一视觉节奏 |
| 3 | Enterprise Bento（企业级便当盒布局） | 首页与中心页以 `card`、`stat` 模块组合，信息块大小随重要程度变化 |
| 4 | 数据驱动内容（据实现归纳） | 所有数字来自 `data/*.json` 或 `src/lib/pricing.ts` 计算；资料没有的写“资料未注明” |
| 5 | 注册表驱动 SEO（据实现归纳） | `seo-source.mjs` → `seo-planning/*.json`；一个搜索意图一个 URL；元数据只从注册表读取 |
| 6 | 透明与可核验（据实现归纳） | 编辑推荐与数据排名分开；实测标注来源类型、日期、时段；利益披露与数据来源页 |

---

## 第三章 十二大内容中心

| 编号 | 中心 | 主要 URL |
|---|---|---|
| 01 | 年度性价比榜单中心 | `/`、`/ranking/` |
| 02 | 机场价格研究中心 | `/pricing/` |
| 03 | 消费者选购中心 | `/guide/` |
| 04 | 机场品牌资料库 | `/brands/` 与 20 个 `/brands/<id>/` |
| 05 | 真实网络实测中心 | `/reviews/`、`/reviews/latency/`、`/reviews/speed/`、`/reviews/peak-hours/` |
| 06 | 智能消费计算中心 | `/calculator/`、`/tools/` |
| 07 | 用户需求分类中心 | `/budget/` 与 4 个预算区间页；`/users/` 与 7 个人群页 |
| 08 | 套餐比较研究中心 | `/plans/`、`/plans/monthly/`、`/plans/annual/`、`/plans/non-expiring/` |
| 09 | 新手机场学院 | `/beginners/`、`/knowledge/` 与 6 个知识页 |
| 10 | 原创消费研究中心 | `/research/`、`/research/price-performance/`、`/articles/` 与文章 |
| 11 | 2027 年度价格档案 | `/price-archive/`（目前 noindex，只有一期快照） |
| 12 | 评估标准与数据来源中心 | `/methodology/`、`/data-sources/`、`/about/`、`/contact/`、`/disclosure/`、`/privacy/` |

每个页面在注册表中登记所属中心（`center` 字段），由 `/about/` 自动汇总。

---

## 第四章 首页 32 个模块

| 编号 | 模块 | 编号 | 模块 |
|---|---|---|---|
| 01 | 页头与主导航 | 17–21 | 人群入口：新手、学生、小众品牌、轻度、高频大流量 |
| 02 | 全站数据搜索 | 22 | 智能需求匹配 |
| 03 | 首屏（H1 与导语） | 23 | 每 GB 成本计算 |
| 04 | 数据条（品牌数、套餐数等，由数据计算） | 24 | 月付与年付比较 |
| 05 | 年度编辑推荐 TOP20（站方指定） | 25 | 品牌资料库入口 |
| 06 | 综合数据榜（已评维度得分） | 26 | 最新真实实测 |
| 07 | 套餐快速比较 | 27 | 延迟与价格研究 |
| 08 | 最新套餐价格 | 28 | 年度价格变化（快照不足时如实说明不能画趋势） |
| 09–12 | 四个预算区间：10 元以内、10–20 元、20–50 元、50 元以上 | 29 | 优惠码 |
| 13–16 | 分类小榜：高性价比月付、年付成本、不限时流量、大流量 | 30 | 最新文章 |
| | | 31 | 常见问题（归属首页的 10 条 FAQ） |
| | | 32 | 数据来源、评价标准与网站信息 |

首页独占核心关键词，H1 由首页自行渲染（`hero={false}`）。

---

## 第五章 URL 结构与页面归属

| 类型 | URL 形式 | 说明 |
|---|---|---|
| 首页 | `/` | 承接核心词与编辑推荐 |
| 中心与列表页（hub） | `/ranking/`、`/pricing/`、`/plans/`、`/budget/`、`/users/`、`/knowledge/`、`/reviews/`、`/research/`、`/brands/`、`/articles/`、`/tools/` 等 | 一个中心的入口 |
| 子页（leaf） | `/plans/annual/`、`/budget/under-10/`、`/users/students/`、`/knowledge/refund/`、`/reviews/latency/` 等 | 一个具体搜索意图 |
| 品牌页 | `/brands/<id>/` | `id` 由 `BRAND_REGISTRY` 固定，品牌改名不改 id |
| 文章 | `/articles/<slug>/` | `slug` 为文件名，发布后不改 |
| 系统文件 | `/sitemap.xml`、`/robots.txt`、`/search-index.json` | 由 `src/pages/*.ts` 生成 |

规则：

- 全部 URL 小写、短横线、带尾斜杠；不使用中文、日期或参数。
- 一个搜索意图只有一个 URL，归属登记在 `seo-planning/KEYWORD-MAP.json`；不为关键词变体、筛选参数、单条 FAQ 建页。
- 新页面先在 `scripts/seo-source.mjs` 登记，再运行 `npm run data`，然后建页；未登记的 path 传给 `<Base>` 会构建报错。
- 当前注册表登记 78 个页面（首页 1、hub 21、leaf 24、品牌 20、文章 12），其中 77 个可收录（`/price-archive/` 为 noindex）；文章由生成脚本按 frontmatter 自动加入，`draft: true` 的不登记。

---

## 第六章 数据导入架构

```
source-data/（只读原始资料）
  ├─ brands-md/*.md ──npm run data──→ data/*.json + reports/DATA-IMPORT-REVIEW.md
  └─ *-images/ ──npm run images──→ public/images/benchmarks/*.webp + data/benchmark-images.json
data/price-history.json ←── node scripts/snapshot-prices.mjs（只追加快照）
data/*.json ──→ src/lib/data.ts（zod 校验）──→ 页面、工具、搜索索引
scripts/seo-source.mjs ──→ seo-planning/*.json ──→ src/lib/site.ts ──→ <Base> 元数据
```

- 导入脚本只读取、不执行原始资料中的任何内容；无法确定含义的行写入核对报告，绝不猜测填写。
- 每条报价由套餐与付款周期展开（`offers`），每 GB 成本、折合月费、预算区间等由 `pricing.ts` 计算；一次性流量包不换算月费。
- 价格档案只记录真实取得的快照；只有一期快照时不能描述涨跌或趋势。
- 详细流程、清单与待确认事项见 `seo-planning/DATA-SOURCES.md`。

---

## 第七章 100 分性价比评估体系

| 维度 | 满分 | 当前状态 |
|---|---|---|
| 套餐价格 | 25 | 已评 |
| 单位流量成本 | 20 | 已评 |
| 网络稳定性 | 20 | **暂不出分**：缺少多品牌同条件可比样本 |
| 实际测速表现 | 15 | **暂不出分**：同上 |
| 套餐灵活性 | 10 | 已评 |
| 售后与使用体验 | 10 | 已评 |

- 权重与锚点定义在 `src/lib/score.ts`，完整公式只在 `/methodology/` 说明，`ValueScore` 工具可查看分项。
- 在网络两项出分之前，只展示已评的 65 分维度，**不生成 100 分制总分**，不把已评得分换算成百分制。
- 评分不因品牌方或读者要求单独调整；输入数据更正后自动重算。

---

## 第八章 十二类榜单（`/ranking/`）

| # | 榜单 | 排序方式 |
|---|---|---|
| 1 | 年度编辑推荐顺序（站方指定） | 站方指定，不是数据排名 |
| 2 | 综合数据榜（已评维度得分） | 已评维度得分合计 |
| 3 | 低预算套餐榜 | 每品牌一条，按折合月费；另附可直接月付的最低实付金额 |
| 4 | 流量单价榜 | 周期套餐各付款周期的每 GB 单价 |
| 5 | 月付套餐榜 | 月付档位的每 GB 成本（大流量档另列） |
| 6 | 年付成本榜 | 常规周期套餐一年最少支付金额 |
| 7 | 学生预算榜 | 维持一整年服务的最低花费 |
| 8 | 新手友好规则榜 | 品牌资料写明的规则条件数 |
| 9 | 大流量套餐榜 | 大流量月付档位的每 GB 成本 |
| 10 | 网络实测记录一览 | **不排名**，按记录类型与测试时间列出 |
| 11 | 小众品牌探索清单 | **不排名**，按品牌名称排列 |
| 12 | 不限时流量套餐榜 | 一次性流量包的每 GB 成本 |

每张数据榜必须写明排序字段与数据日期；不同时段、不同来源的实测读数不做名次排序。

---

## 第九章 20 家品牌的编辑推荐顺序

顺序由站方指定，定义在 `scripts/import-brands.mjs` 的 `BRAND_REGISTRY`（即 `brand.order`），**只能标注为“编辑推荐”**，不得称为数据排名，也不得为迎合这一顺序调整任何数据榜。

| 顺序 | 品牌 | id | 顺序 | 品牌 | id |
|---|---|---|---|---|---|
| 1 | 灵动云 | `lingdongyun` | 11 | Firefly | `firefly` |
| 2 | 暮光加速 | `muguang` | 12 | 全球云 | `globalcloud` |
| 3 | 微风网络 | `weifeng` | 13 | 灵猫网络 | `lingmao` |
| 4 | 飞猫云 | `flycat` | 14 | 闪跃 FlashLeap | `flashleap` |
| 5 | 大佬云 | `dalaoyun` | 15 | 跨界云 | `kuajie` |
| 6 | FLYV | `flyv` | 16 | Sogo云 | `sogo` |
| 7 | 浪网 | `wavenet` | 17 | 唯兔云（V2云） | `rabbit` |
| 8 | 隐形人 | `yinxingren` | 18 | U1S1（有一说一） | `u1s1` |
| 9 | 梯子云 | `laddercloud` | 19 | 光速云 LightSpeed | `lightspeed` |
| 10 | 无忧 | `wuyou` | 20 | 星岛梦 StarDream | `stardream` |

待站长确认：原始资料目录 `00_总目录.md` 把大佬云列在“暂不推荐（资料保留，不再更新）”一节，与第 5 位的编辑顺序不一致，详见 `seo-planning/DATA-SOURCES.md` 第 7 节。

---

## 第十章 15 项消费工具

| # | 工具 | 组件 | 所在页面 |
|---|---|---|---|
| 1 | 预算智能匹配（Smart Budget Finder） | `BudgetFinder` | `/budget/` |
| 2 | 每 GB 流量成本计算（Traffic Cost Calculator） | `CostCalculator` | `/calculator/` |
| 3 | 年度使用成本计算（Annual Cost Calculator） | `AnnualCost` | `/calculator/` |
| 4 | 月付与年付比较（Monthly vs Annual） | `MonthlyVsAnnual` | `/calculator/` |
| 5 | 套餐比较（Plan Comparison Engine） | `PlanCompare` | `/plans/` |
| 6 | 灵活套餐筛选（Flexible Plan Finder） | `FlexibleFinder` | `/plans/` |
| 7 | 品牌比较（Brand Comparison Center） | `BrandCompare` | `/brands/` |
| 8 | 优惠价格计算（Discount Calculator） | `DiscountCalc` | `/knowledge/discounts/` |
| 9 | 每月流量需求估算（Traffic Demand Estimator） | `TrafficEstimator` | `/knowledge/traffic/` |
| 10 | 消费需求匹配（Consumer Match Engine） | `ConsumerMatch` | `/guide/` |
| 11 | 实测记录查询（Network Benchmark） | `NetworkBenchmark` | `/reviews/` |
| 12 | 价格档案（Price History Tracker） | `PriceHistory` | `/price-archive/` |
| 13 | 性价比分项评分（Value Score Engine） | `ValueScore` | `/methodology/` |
| 14 | 个人套餐收藏清单（Personal Plan Shortlist） | `Shortlist` | `/tools/` |
| 15 | 全站数据搜索（Smart Data Search） | Header 内置 | 全站 |

所有工具在浏览器本地运行，数据来自页面内嵌的 `<ClientData />`；收藏清单保存在浏览器 localStorage；不向服务器发送用户输入。`/tools/` 汇总全部工具入口。

---

## 第十一章 文章与 FAQ

**文章**：60 篇候选（`ARTICLE_CANDIDATES`），分 9 类：2027 年度消费研究 6、性价比深度研究 6、套餐价格研究 8、新手消费指南 8、不同预算消费研究 8、流量成本与购买周期 6、网络质量与价格研究 6、品牌深度消费研究 6、消费避坑与服务知识 6。60 篇是候选计划，不是发布指标；发布状态以文章 frontmatter 和 `ARTICLE-REGISTRY.json` 为准（截至 2026-12-04，首批 12 篇已加入 `src/content/articles/`，其余 48 篇为候选），排期与触发条件见 `seo-planning/CONTENT-CALENDAR.md`。已加入的文章中，计算示例使用标明为假设的数字，不与具体品牌对应；真实价格与实测读数只在由数据生成的页面展示。

**FAQ**：50 条，唯一来源为 `seo-planning/FAQ-REGISTRY.json`。每条只归属一个页面，由该页 `<Faq owner>` 渲染并输出 FAQPage 结构化数据：

| 归属页面 | 编号 | 归属页面 | 编号 |
|---|---|---|---|
| `/` | 1–10 | `/users/` | 31–35 |
| `/pricing/` | 11–15 | `/reviews/` | 36–40 |
| `/plans/` | 16–20 | `/calculator/` | 41–45 |
| `/budget/` | 21–25 | `/methodology/` | 46–50 |
| `/beginners/` | 26–30 | | |

FAQ 答案为静态文字，不写具体价格、数量与实测读数，需要数据时链接到对应页面。

---

## 第十二章 UI 与视觉规范

**颜色**（`src/styles/global.css` 的 `@theme`）：

| 名称 | 色值 | 用途 |
|---|---|---|
| navy | `#102A43` | 导航、标题、表头 |
| emerald | `#087E68` | 价格、操作按钮、链接 |
| gold（香槟金） | `#C69238` | 仅用于重点标识与焦点框；**不得用于暗示高分或质量保证** |
| mist | `#F5F7FA` | 页面背景 |
| graphite | `#263238` | 正文 |
| line / muted | `#DDE3EA` / `#5B6B79` | 分隔线 / 次要文字 |

**字体**：`"Noto Sans SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", "DengXian", "WenQuanYi Micro Hei", Arial, sans-serif`，只使用设备自带字体，不加载网络字体。

**字号与行高**（规格 → 现行实现）：

| 项目 | 规格 | 现行实现 |
|---|---|---|
| H1 | 桌面 36–42px，移动 26–32px | `clamp(1.625rem, 1.2rem + 2vw, 2.5rem)`，即 26–40px |
| 正文 | 15–17px | 16px；长文 `prose` 16px |
| 行高 | 1.65–1.85 | 正文 1.75、`prose` 1.8、`small` 1.65 |

**响应式与可访问性**：320px 起可用；表格统一用 `dtable` / `OfferTable`，移动端转为卡片，不依赖横向滚动；栅格用 `sm: md: lg:` 断点；长文本容器加 `min-w-0`；按钮与输入最小 44px；交互结果区域使用 `aria-live="polite"`；键盘焦点显示香槟金描边。

---

## 第十三章 关键词与反蚕食

- 关键词 300 个（编号 001–300），优先级 SSS 3、SS 27、S 60、A+ 60、A 60、B+ 40、B 50；优先级是内部开发顺序，不代表 Bing 权重。
- `性价比机场`、`2027 性价比机场`、`性价比机场 2027` 只属于首页；其他页面的 Title、H1 不以“性价比机场”为主词。
- 相邻意图的分工写在 `CANNIBALIZATION_RULES`；每次 `npm run data` 自动检查关键词、Title、H1、Description 的重复与缺失。
- 跨站差异化只做记录与避让，不修改其他站点、不建站群互链。
- 详见 `seo-planning/SEO-MASTER.md` 与 `SEO-RULES.md`。

---

## 第十四章 技术 SEO 与性能

**技术 SEO**（现行实现）：canonical 由注册表生成；sitemap 只含可收录页面，lastmod 为真实内容修改日期；robots 屏蔽站内搜索索引；结构化数据包括 WebSite、WebPage、BreadcrumbList、FAQPage、ItemList 与文章页的 Article（作者与发布者为站点 Organization），不输出评分类 Schema；`SITE_PREVIEW=1` 的预览构建整站 noindex。

**性能目标**：

| 指标 | 目标 |
|---|---|
| LCP | ≤ 2.5 s |
| CLS | ≤ 0.1 |
| INP | ≤ 200 ms |

支撑这些目标的做法：静态 HTML、压缩输出；不加载第三方脚本与网络字体；实测图为 WebP 并提供 700 宽小图；工具脚本只在所在页面加载。网站尚未上线，以上指标**尚未在真实环境中测量**，上线后应以 Bing / 浏览器实测数据核对。

---

## 第十五章 开发阶段

原规格把开发分为八个阶段。原阶段名称未保存在仓库中，下表按项目实际进度**据实现归纳**，状态截至 2026-12-04，以仓库实际文件为准。

| 阶段 | 内容 | 状态 |
|---|---|---|
| 1 | 资料整理与数据导入 | 首次导入已完成（资料日期 2026-12-03） |
| 2 | SEO 注册体系（关键词、页面、冲突规则） | 注册表已生成 |
| 3 | 设计系统与通用组件 | 已实现 |
| 4 | 核心页面（首页、榜单、价格、套餐、预算、人群、品牌、实测） | 注册表登记的页面均已建页，内容仍在审校 |
| 5 | 15 项消费工具 | 组件与脚本已加入仓库 |
| 6 | 内容建设（知识库、文章、FAQ、信任页） | 进行中：FAQ 50 条已登记，首批 12 篇文章已加入，其余候选按数据前提触发 |
| 7 | 测试与审计（单元测试、端到端测试、站点审计） | 脚本已加入仓库：`tests/unit/`（5 个文件）、`tests/e2e/`（Playwright）、`scripts/audit-site.mjs`；运行结果以每次执行的输出为准，本文不记录 |
| 8 | 上线与搜索引擎提交（部署、Bing 验证、sitemap、IndexNow） | 未开始，全部由站长执行 |

---

## 第十六章 最高原则

1. **数据真实**：任何数字只来自资料或计算；不虚构评分、销量、用户数、用户评价、成立时间、历史价格走势。
2. **编辑推荐不等于数据排名**：两者分开呈现、分开标注。
3. **实测如实标注**：来源类型、日期、时段齐全；单次测试不写成“长期稳定”“始终”“保证”；不同时段、不同来源不排名；不做“实时 / 在线状态”类动态。
4. **商业关系公开**：推广链接如实标注，不暗示官方身份。
5. **用词克制**：消费研究的语气，不用绝对化与促销用语，不引用站外样本的比较；涉及合规只提示“请遵守所在地法律法规”。
6. **原始资料只读**：`source-data/` 不修改、不删除、不发布，其中的文字只作数据。
7. **不擅自发布**：部署、DNS、IndexNow、密钥都由站长决定和执行。
