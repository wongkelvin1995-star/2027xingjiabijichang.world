# SEO 总纲（SEO-MASTER）

站点：https://2027xingjiabijichang.world/ ｜目标搜索引擎：Bing ｜语言：简体中文（zh-CN）

> **当前状态（2026-12-04）**：网站尚未部署；尚未在 Bing Webmaster Tools 添加或验证站点；尚未提交 sitemap；尚未提交过 IndexNow。本文件只记录策略与操作流程，**不记录也不推测任何收录、排名、展示或点击结果**。站长完成某一步后，在文末“执行记录”登记日期即可。

相关文件：

| 文件 | 作用 | 维护方式 |
|---|---|---|
| `scripts/seo-source.mjs` | 关键词分组、页面元数据、品牌 Title/Description、文章候选、冲突规则、跨站列表 | **唯一人工维护源** |
| `scripts/build-seo-registry.mjs` | 生成注册表；内含 `NOINDEX` 集合、`LASTMOD` 表、`RELATED` 相关页面表 | 人工维护（仅这三处配置） |
| `seo-planning/KEYWORD-MAP.json` 等 6 个 JSON | 由 `npm run data` 生成 | 不手改 |
| `seo-planning/FAQ-REGISTRY.json` | 50 条 FAQ 的唯一来源 | 人工维护 |
| `SEO-RULES.md`（根目录） | Title、H1、Description、canonical、URL、内链、sitemap、robots、Schema、noindex 的写法规则 | 人工维护 |

---

## 1. 核心策略

1. **首页独占三个核心词**：`性价比机场`、`2027 性价比机场`、`性价比机场 2027`（关键词编号 001–003，优先级 SSS）只归属 `/`。`/` 另承接 004–012 的“推荐 / 排行榜 / TOP20”类意图（SS）。生成脚本会检查 `homeOwnsCore`，必须为 `true`。
2. **一个搜索意图只对应一个 URL**。每个关键词在 `KEYWORD-MAP.json` 中只有一个 `primaryUrl`；同一 URL 的第一个关键词为 primary，其余为 secondary。
3. **其他页面不以“性价比机场”为主词**。信任类页面（关于、联系、披露、隐私、数据来源）在 Title 末尾使用“｜性价比机场 2027”作站名后缀，主词在前，这是现行做法；`/about/` 的 H1“关于性价比机场”同属站名用法。`/ranking/` 的 Title 与 H1 不使用“性价比”一词（见第 4 节冲突规则）。
4. **优先级只是内部开发顺序**。SSS、SS、S、A+、A、B+、B 用于安排开发与内容投入，不代表 Bing 的权重，也不预示排名。
5. **不为变体建页**。关键词变体、筛选参数、单条 FAQ、“A vs B”式品牌对比都不建立独立收录页；变体由主 URL 的正文与 FAQ 自然覆盖。
6. **内容先于关键词**。页面只有在能用站内真实数据回答该意图时才收录；条件不足的页面加入 `NOINDEX`（目前为 `/price-archive/`，只有一期价格快照）。

---

## 2. 主题集群与关键词归属

关键词总数 300（编号 001–300 连续、无重复）。优先级分布：SSS 3、SS 27、S 60、A+ 60、A 60、B+ 40、B 50。下表按 URL 汇总，详细条目以 `KEYWORD-MAP.json` 为准。

| URL | 搜索意图 | 优先级 | 关键词编号 | 首要关键词 |
|---|---|---|---|---|
| `/` | 寻找 2027 年度综合性价比机场的总入口与榜单 | SSS | 001–003 | 性价比机场 |
| `/` | 想直接看推荐与综合排行 | SS | 004–012 | 性价比机场推荐 |
| `/ranking/` | 按单一维度查看分类排名 | SS | 013–021 | 机场分类排行榜 |
| `/guide/` | 学习挑选机场的通用方法与决策步骤 | SS | 022–030 | 机场选购指南 |
| `/pricing/` | 横向查看各品牌收费与价格区间 | S | 031–040 | 机场价格对比 |
| `/plans/` | 比较套餐档位、流量额度与权益 | S | 041–050 | 机场套餐比较 |
| `/plans/monthly/` | 只看按月购买的套餐 | S | 051–060 | 机场月付套餐 |
| `/plans/annual/` | 评估包年价格与长期成本 | S | 061–070 | 机场年付套餐 |
| `/plans/non-expiring/` | 了解一次性、流量不过期套餐 | S | 071–080 | 不限时流量机场 |
| `/calculator/` | 自己计算每 GB 成本与实际费用 | S | 081–090 | 机场流量成本 |
| `/budget/` | 按每月预算规划消费 | A+ | 091–096 | 机场预算选择 |
| `/budget/under-10/` | 折合每月不到 10 元的套餐 | A+ | 097–102 | 10元以内机场 |
| `/budget/10-20/` | 每月 10–20 元的套餐 | A+ | 103–108 | 10到20元机场 |
| `/budget/20-50/` | 每月 20–50 元的套餐 | A+ | 109–114 | 20到50元机场 |
| `/budget/50-plus/` | 每月 50 元以上是否值得 | A+ | 115–120 | 50元以上机场 |
| `/users/students/` | 学生群体的预算与流量 | A+ | 121–126 | 学生机场推荐 |
| `/users/light/` | 低流量、低频使用者 | A+ | 127–132 | 轻度使用机场 |
| `/users/heavy/` | 高频、大流量使用者 | A+ | 133–138 | 大流量机场套餐 |
| `/users/niche/` | 小众品牌的套餐与风险 | A+ | 139–144 | 小众机场 |
| `/beginners/` | 第一次购买的入门知识 | A+ | 145–150 | 新手机场推荐 |
| `/brands/<id>/`（20 页） | 查询某品牌套餐价格与消费研究（非官网、非下载意图） | A | 151–210（每家 3 个：价格 / 套餐 / 2027套餐价格） | 品牌名 + 价格 |
| `/reviews/` | 实测档案总览与记录方式 | B+ | 211–218 | 机场真实实测 |
| `/reviews/latency/` | 节点延迟数据与读法 | B+ | 219–226 | 机场节点延迟 |
| `/reviews/speed/` | 下载、上传速度实测 | B+ | 227–234 | 机场网络速度 |
| `/reviews/peak-hours/` | 高峰与低峰时段差异 | B+ | 235–242 | 机场高峰期表现 |
| `/research/price-performance/` | 价格与网络表现的关系 | B+ | 243–250 | 机场价格与速度 |
| `/methodology/` | 性价比评分的算法与依据 | B | 251–255 | 机场性价比评估标准 |
| `/knowledge/refund/` | 退款条款与购买风险 | B | 256–260 | 机场退款政策 |
| `/knowledge/discounts/` | 优惠码条件与折后计算 | B | 261–265 | 机场优惠价格 |
| `/knowledge/traffic/` | 估算每月需要多少流量 | B | 266–270 | 机场每月需要多少流量 |
| `/knowledge/traffic-rules/` | 重置、结转、倍率与限制 | B | 271–275 | 机场流量重置 |
| `/knowledge/device-limits/` | 设备数量与账号共用 | B | 276–280 | 机场设备数量限制 |
| `/knowledge/privacy/` | 账户、付款与个人信息保护 | B | 281–285 | 机场隐私政策 |
| `/users/video/` | 影音用户的流量与预算 | B | 286–290 | 影音用户机场套餐 |
| `/users/work/` | 办公用户的稳定性与长期费用 | B | 291–295 | 办公用户机场套餐 |
| `/users/everyday/` | 普通日常用户 | B | 296–300 | 普通用户机场套餐 |

**不分配关键词的页面**（导航、索引与信任页，仍可收录）：`/users/`、`/knowledge/`、`/research/`、`/brands/`、`/articles/`、`/tools/`、`/data-sources/`、`/about/`、`/contact/`、`/disclosure/`、`/privacy/`；`/price-archive/` 为 noindex。原创文章的主关键词写在各自 frontmatter 的 `primaryKeyword`，发布后由生成脚本汇入 `ARTICLE-REGISTRY.json`，不得与上表关键词重复。

> 编号 001–300 已全部使用。**新增第 21 家品牌前必须先调整编号方案**：品牌关键词按 `151 + 序号 × 3` 顺延，第 21 家会得到 211–213，与 `/reviews/` 的编号重叠。为此 `build-seo-registry.mjs` 设有 `BRAND_SLOTS = 20`：`BRAND_KEYWORD_NAMES` 超过 20 家时直接报错并停止生成，不会自动顺延编号；需要站长先调整 300 词规划与编号段。

---

## 3. 新页面上线前的 10 步检查

1. **查意图**：在 `KEYWORD-MAP.json` 与 `seo-source.mjs` 的 `CANNIBALIZATION_RULES` 中确认该意图没有被现有 URL 承接；若已有承接页，把内容并入该页，不新建页面。
2. **登记页面**：在 `scripts/seo-source.mjs` 的 `PAGES` 中写入 `title`、`h1`、`description`、`crumb`、`center`、`parent`（叶子页）。未登记的 path 传给 `<Base>` 会直接构建报错。
3. **登记关键词**（如需要）：在 `KEYWORD_GROUPS` 新增一组，编号从 301 起连续，不复用、不跳号；primary 关键词放在该组第一个。
4. **写冲突规则**：与相邻页面意图接近时，在 `CANNIBALIZATION_RULES` 写明双方分工（谁回答什么、谁引用谁）。
5. **补内链**：在 `build-seo-registry.mjs` 的 `RELATED` 中为新页登记相关页面，并把新页加入其父页及 1–2 个相关页的列表。
6. **生成并检查注册表**：运行 `npm run data`，打开 `SEO-CANNIBALIZATION.json`：`duplicateKeywords`、`keywordIdGaps`、`duplicateTitles`、`duplicateH1`、`duplicateDescriptions`、`keywordsPointingToMissingPage` 均为空数组，`homeOwnsCore` 为 `true`。
7. **按规范建页**：使用 `<Base path="/新路径/">`，页面内不写 `<title>`、description、canonical 和 H1，区块标题从 H2 开始；如有 FAQ，先写入 `FAQ-REGISTRY.json` 再用 `<Faq owner>` 渲染。
8. **核对数据与文字**：页面上的价格、流量、数量全部由 `src/lib/data.ts` 读取或 `src/lib/pricing.ts` 计算；资料没有的写“资料未注明”；正文为原创且不与其他页面复用段落；不出现绝对化、促销用语。
9. **核对链接**：站内链接用绝对路径并带尾斜杠，只指向已登记页面；品牌外链使用 `brand.affiliateUrl`，带 `rel="sponsored nofollow noopener" target="_blank"`，附近有“推广链接”字样；不链接 `CROSS_SITE` 中的其他站点。
10. **验证与收录状态**：运行 `npm run verify`（build + audit + test:calc）。内容条件不足的页面加入 `NOINDEX`；页面内容确实发生变化时才在 `LASTMOD` 中登记日期，不使用构建时间。

---

## 4. 关键词蚕食的识别与处理

### 4.1 自动检查（每次 `npm run data`）

| 检查项 | 含义 | 期望 |
|---|---|---|
| `duplicateKeywords` | 规范化后（去空格、小写）相同的关键词出现两次 | 空 |
| `keywordIdGaps` | 001–300 之间的空号 | 空 |
| `duplicateTitles` / `duplicateH1` / `duplicateDescriptions` | 已上线页面之间文案重复 | 空 |
| `keywordsPointingToMissingPage` | 关键词指向未登记的 URL | 空 |
| `homeOwnsCore` | SSS 关键词全部归属首页 | `true` |

### 4.2 人工规则（`CANNIBALIZATION_RULES`，摘要）

| 页面 A | 页面 B | 分工 |
|---|---|---|
| `/` | `/ranking/` | 首页承接核心词与编辑推荐 TOP20；分类榜只做单一维度数据榜，Title、H1 不用“性价比” |
| `/pricing/` | `/plans/` | 价格页回答“多少钱”，套餐页回答“档位有何区别”；价格总表只在价格页完整出现 |
| `/plans/annual/` | `/calculator/` | 年付页给已收录套餐的年付结论；计算器页是自定义输入工具，不重复年付价格表 |
| `/budget/` | `/pricing/` | 预算页以“我有多少钱”为入口；价格页以品牌为入口 |
| `/budget/under-10/` | `/users/students/` | 预算页按价格带列套餐；学生页按学期与寒暑假做年度规划，引用预算页 |
| `/users/light/` | `/plans/non-expiring/` | 轻度用户页比较两种低频方案；不限时页是该类型的完整清单与规则 |
| `/users/heavy/` | `/budget/50-plus/` | 前者以流量需求为入口；后者以价格带为入口并讨论是否值得 |
| `/knowledge/traffic/` | `/knowledge/traffic-rules/` | 前者估算“需要多少”；后者解释重置、结转、倍率 |
| `/knowledge/discounts/` | 第 19 篇 | 知识页负责优惠码条件与计算工具；文章只讨论比较决策并引用工具 |
| `/calculator/` | 第 37 篇 | 计算器是工具与说明；文章讲原理与常见错误，不嵌入工具 |
| `/research/price-performance/` | 第 43 篇 | 第 43 篇暂不单独发布，结论并入研究页 |
| 第 8 篇 | 第 38 篇 | 第 8 篇讲使用率对跨套餐比较的影响；第 38 篇算单个套餐的浪费金额；互链、示例不重复 |
| `/reviews/peak-hours/` | `/reviews/latency/` | 延迟页按品牌与地区组织；分时段页按时间段组织 |
| `/methodology/` | `/ranking/` | 公式与权重只在方法页完整说明；榜单页只给结果与链接 |
| `/brands/*` | `/pricing/` | 品牌页是单品牌完整价格表；价格页只给入门价与区间摘要 |
| `/beginners/` | `/guide/` | 新手页解释概念与首购清单；指南页给完整决策流程 |

### 4.3 发现冲突后的处理顺序

1. 判断是否为**同一搜索意图**：用户输入这两个词时期待的是不是同一份答案。
2. 同一意图：保留一个主 URL，另一页的独有内容并入主 URL；若另一页尚未上线，直接取消；若已上线并可能被收录，删除前在托管平台为其设置 301 重定向到主 URL，再从注册表移除。
3. 不同意图：调整 Title/H1 主词、改写 description 使两页回答的问题明显不同，并在正文中互相引用而非重复。
4. 把判断结果写进 `CANNIBALIZATION_RULES`，运行 `npm run data` 复查。
5. 上线后若在 Bing Search Performance 中看到同一查询词由多个 URL 交替获得展示，按本节重新评估。

---

## 5. 跨站差异化（`CROSS_SITE`）

以下为与本站主题相邻的站点及其主意图（来自 `seo-source.mjs` 的 `CROSS_SITE`），仅用于本站避让，**本项目不修改其他站点，也不与它们互相链接**。

| 域名 | 主意图 | 本站的避让方式 |
|---|---|---|
| 2027xingjiabijichang.world | 性价比机场、年度消费决策 | 本站 |
| remenjichang.blog | 热门机场、人气品牌 | “热门”不作为本站任何页面的 Title 主词 |
| jichangbijiao.com | 机场比较、品牌横向比较 | 本站 `/pricing/` 用“价格对比”、`/plans/` 用“套餐比较”，不建“A vs B”品牌对比收录页 |
| jichangrizhi.blog | 机场日志、品牌动态 | 本站不做品牌新闻与动态流 |
| jichangjiedian.blog | 机场节点、分时段网络表现 | 本站 `/reviews/*` 定位为“选购参考档案”；该站整理的实测图只在图片说明与数据来源页以文字注明出处，不加链接 |
| jichangshice.com.cn | 机场真实实测 | 同上，本站实测页 Title 带研究、档案属性 |
| jichangyouxuan.blog | 优质品牌筛选 | “优选”不作为 Title 主词 |
| jichang-pianyi.blog | 便宜机场、低价套餐 | 本站预算页以“折合月费与实付金额的区别、年度成本”为主线，不用“便宜机场”作 Title 主词 |
| tztuijian.blog | 梯子推荐 2027 | “梯子推荐”不作为 Title 主词 |
| feijichang2027.blog | 飞机场 2027 | “飞机场”不作为 Title 主词 |

---

## 6. Bing Webmaster Tools 设置步骤（全部待站长执行）

前提：已用**正式构建**（不设置 `SITE_PREVIEW`）部署到 https://2027xingjiabijichang.world/。预览环境的 robots 会整站禁止抓取、sitemap 为空，不能用于提交。

| 步骤 | 操作 | 状态 |
|---|---|---|
| 1 | 部署后在浏览器确认 `https://2027xingjiabijichang.world/robots.txt` 含 `Sitemap:` 行、`/sitemap.xml` 只列出可收录页面、任一页面源码中 `meta robots` 为 `index, follow, max-image-preview:large` | 待站长执行 |
| 2 | 登录 Bing Webmaster Tools，添加站点 `https://2027xingjiabijichang.world/` | 待站长执行 |
| 3a | 验证方式一（XML 文件）：下载 Bing 提供的 `BingSiteAuth.xml`，放入 `public/` 根目录，重新构建并部署，使其可在 `/BingSiteAuth.xml` 访问，然后在 Bing 中点验证 | 待站长执行 |
| 3b | 验证方式二（DNS）：在域名的 DNS 服务商处添加 Bing 给出的 CNAME 记录。DNS 由站长本人操作，开发流程不修改 DNS | 待站长执行 |
| 3c | 验证方式三（meta 标签）：当前 `Base.astro` 没有预留 `msvalidate.01` 标签，如选此方式需先修改布局文件 | 未采用 |
| 4 | 在 Sitemaps 中提交 `https://2027xingjiabijichang.world/sitemap.xml` | 待站长执行 |
| 5 | 用 URL Inspection 抽查：首页、`/ranking/`、任一品牌页、任一知识页，以及 `/price-archive/`（应显示为 noindex） | 待站长执行 |
| 6 | 用 Keyword Research 查看 `KEYWORD-MAP.json` 中各组首要关键词的搜索情况，只作内容取舍参考，不为变体新建页面 | 待站长执行 |
| 7 | 上线一段时间后查看 Search Performance：按页面对照关键词归属，检查是否有查询词落到非主 URL（蚕食信号，按第 4.3 节处理） | 待站长执行 |

注意：

- 验证文件中的代码属于站长账号信息，由站长本人放置；不要把 Bing 账号、API 密钥写进仓库。
- 提交 sitemap 与验证站点都不代表页面会被收录，本文件不记录任何收录或排名数字。

---

## 7. IndexNow

- 命令：`npm run indexnow`（调用 `scripts/indexnow.mjs`）。约定为**默认只预演（dry-run）**：列出将要提交的 URL，不发出请求；正式提交需要站长自己生成的 IndexNow 密钥，并按协议在站点根目录提供对应的密钥文件。具体参数以脚本头部注释为准。
- 脚本现状：`scripts/indexnow.mjs` 已在仓库中。`--changed` 对比 `PAGE-REGISTRY.json` 的 lastmod 与 `reports/indexnow-state.json`，列出新增、变化或已移除的可收录页面；`--urls` 手动指定 URL；不加 `--submit` 时只演练、不联网、不写文件。真正提交需要 `indexnow.config.json`（由 `indexnow.config.example.json` 复制，不提交到仓库）和已部署可访问的密钥文件；只有 IndexNow 返回 200 或 202 才更新状态文件，每次真实提交追加一条 `reports/indexnow-log.json`。截至 2026-12-04 未执行过真实提交。
- 只在正式上线之后、只对**内容真实发生变化**的 URL 提交；不提交预览构建、noindex 页面和未变化的页面，不在每次构建时自动提交。
- 密钥由站长生成和保管，密钥文件何时放入 `public/` 由站长决定；开发协作流程不生成、不提交密钥，也不代为提交 IndexNow。

---

## 8. 预览构建与正式构建

| 项目 | 正式构建 | 预览构建（`SITE_PREVIEW=1`） |
|---|---|---|
| 页面 `meta robots` | 可收录页 `index, follow, max-image-preview:large`；noindex 页 `noindex, follow` | 全部 `noindex, follow` |
| `robots.txt` | `Allow: /`，`Disallow: /search-index.json`，附 sitemap 地址 | `Disallow: /` |
| `sitemap.xml` | 只含 `indexStatus=index` 的页面 | 空 |

托管平台的预览分支、测试域名一律使用预览构建，避免测试地址被收录后与正式域名形成重复内容。

---

## 9. 执行记录

只登记已经发生、可以核实的操作与日期；不登记收录量、排名等结果数字。

| 事项 | 状态 | 日期 | 备注 |
|---|---|---|---|
| 正式部署 | 未进行 | — | |
| Bing 站点添加与验证 | 未进行 | — | |
| 提交 sitemap | 未进行 | — | |
| IndexNow 提交 | 未进行 | — | |
