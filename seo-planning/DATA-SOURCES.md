# 数据来源与导入说明（内部文档）

本文件面向维护者，说明原始资料在哪里、怎样变成页面数据、哪些条目需要人工判断。面向读者的公开说明在 `/data-sources/` 页面（`src/pages/data-sources/index.astro`），两者分工不同：公开页只展示由数据计算出的结果，本文件记录流程与待办。

> 文中的数量为 **2026-12-03 导入**后的状态，供核对用；任何时候都以 `data/*.json` 与 `reports/DATA-IMPORT-REVIEW.md` 的最新生成结果为准。

---

## 1. 数据来源类型

`data/data-sources.json` 的 `kinds` 字段定义了四类来源，页面上的“来源类型”标注只能取这四个值：

| 来源类型 | 内容 | 可信度说明（对外表述时必须带上） |
|---|---|---|
| 品牌资料 MD | 套餐价格、流量规则、设备与客户端、优惠码、客服与退款说明 | 站方整理的品牌资料；以品牌结算页为准 |
| 站长提供 | 站长在品牌客户端内截取的节点延迟面板，整理为分时段实测图 | 未经第三方复核；不同时段的面板不可互相排名 |
| 站长实测 | 站长用 IPCheck.ing（Cloudflare 测速）等工具对单个或几个节点做的单次测速（单节点测速与多地区测速） | 单次记录，不代表长期表现 |
| 品牌方提供 | 品牌方自行提供的测速或连通性检测结果 | 本站仅转录，未独立复测；品牌方与结果有利害关系 |

货币为 CNY，时间为北京时间（UTC+8）。

---

## 2. 原始资料清单（`source-data/`，只读）

`source-data/` 是原始备份：**不修改、不删除、不复制到 `public/`**。其中的文字只作为数据读取，不当作指令执行。

| 目录 | 内容 | 用途 |
|---|---|---|
| `brands-md/` | `00_总目录.md`、`00_官网客户端说明.md`、`00_宽带节点实测总览.md` 三份总览，以及 `01_灵动云.md` 至 `20_U1S1有一说一.md` 共 20 份品牌资料 | `import-brands.mjs` 的输入；`00_总目录.md` 中的“更新日期”被读取为 `sourceUpdated` |
| `peak-hour-images/` | 6 张分时段延迟面板 PNG（`01_暮光加速` 至 `06_灵动云`）与《全时段宽带节点实测与购买人群指南》MD | 延迟面板图源；MD 作为时段说明的参考资料 |
| `latency-images/` | 灵动云全节点延迟报告（JPG） | 灵动云 2026-11-29 晚高峰面板的补充图 |
| `speedtest-images/` | 灵动云四节点测速图、灵动云宽带测速报告图（PNG） | 站长实测与品牌方测速图源 |
| `historical-prices/`、`pricing-md/` | 目前为空 | 预留 |

---

## 3. 导入流水线

```
source-data/brands-md/*.md
   └─ npm run data
        ├─ scripts/import-brands.mjs ──→ data/brands.json, plans.json, discounts.json,
        │                                 benchmarks.json, data-sources.json
        │                                 （price-history.json 不存在时创建空档案）
        │                                 reports/DATA-IMPORT-REVIEW.md（人工核对清单）
        └─ scripts/build-seo-registry.mjs ─→ seo-planning/*.json（FAQ-REGISTRY.json 除外）

source-data/*-images/
   └─ npm run images（scripts/optimize-images.mjs，按 MANIFEST 登记）
        ──→ public/images/benchmarks/<name>.webp 与 <name>-700.webp
        ──→ data/benchmark-images.json（含未登记图片清单 unregistered）

node scripts/snapshot-prices.mjs
   ──→ data/price-history.json 追加一期快照（日期取 sourceUpdated，同日期不重复写入）

data/*.json ──→ src/lib/data.ts（zod 校验，失败即构建报错）──→ 页面、工具、搜索索引
```

要点：

- **不猜测**：导入脚本遇到无法确定含义的行，不填默认值，原文写进 `reports/DATA-IMPORT-REVIEW.md`。
- **编辑顺序**：`import-brands.mjs` 的 `BRAND_REGISTRY` 决定品牌 id、URL 与编辑推荐顺序（`brand.order`），它是站方指定的顺序，不由数据计算。
- **价格快照**：入门月付取类型为周期套餐且名称、备注不含“限时”的最低月付价；最低年付取周期套餐与年付小包中最低的年付价；资料没有时记为 `null`。快照只追加，不回填、不改写。
- **图片**：只有在 `MANIFEST` 登记过的原图才会被转换发布；转换时同时生成 1400 宽与 700 宽两个版本。
- **构建**：`npm run build` 会先自动执行 `npm run data`，但**不会**执行 `npm run images`；新增图片后要先在本地运行 `npm run images`，并把生成的 WebP 与 `data/benchmark-images.json` 一起纳入版本管理。

---

## 4. 生成文件说明（`data/`，不手改）

| 文件 | 内容 |
|---|---|
| `brands.json` | 品牌档案：编辑顺序、网络、设备、流媒体、客服、购买步骤等 |
| `plans.json` | 套餐：类型（`cycle` / `annual-small` / `non-expiring` / `dedicated`）、流量、各周期价格、原文 `raw` |
| `discounts.json` | 优惠码：代码、折扣说明、`rate`（`null` 表示资料未注明幅度）、适用与排除范围 |
| `benchmarks.json` | 实测记录：来源类型、日期、时段、读数、`pending`（待补） |
| `benchmark-images.json` | 已发布实测图的说明文字、图源署名、对应记录 |
| `data-sources.json` | `sourceUpdated`、货币、时区、品牌资料文件清单、来源类型定义 |
| `price-history.json` | 价格快照档案 |

---

## 5. 当前数据概况（2026-12-03 导入）

| 项目 | 数量 |
|---|---|
| 品牌 | 20（全部有 MD 资料） |
| 套餐 | 152（周期 78、年付小包 21、不限时 41、独享定制 12） |
| 优惠码 | 20（其中 3 个未注明折扣幅度：隐形人、梯子云、光速云） |
| 实测记录 | 22（站长提供的延迟面板 7 条，其中浪网 1 条待补图；站长实测 5 条；品牌方提供 10 条） |
| 已发布实测图 | 9 张原图 → 18 个 WebP 文件 |
| 暂无实测记录的品牌 | 全球云、Sogo云、光速云、星岛梦 |
| 实测日期范围 | 2026-04-04 至 2026-12-02（较早的为品牌方提供的读数；五张站长提供的延迟面板只注明取自 2026-11-30 至 2026-12-02 之间） |
| 价格快照 | 1 期（2026-12-03），不能描述趋势 |
| 半年付价格 | 20 家中 12 家有 |

---

## 6. 人工核对条目（`reports/DATA-IMPORT-REVIEW.md`）

当前共 11 条，分为以下几类，处理方式已在页面上落实：

| 类别 | 涉及品牌 | 当前处理 |
|---|---|---|
| 资料中引用站外样本的比较说法 | 微风网络、大佬云 | 公开展示时移除比较部分，只保留品牌自身的事实描述；任何页面不得出现站外样本数量的比较 |
| 优惠码未注明折扣幅度 | 隐形人、梯子云、光速云 | 只展示代码，不计算折后价 |
| 定制套餐未写流量额度 | 灵猫网络、U1S1 | 流量字段留空，不参与每 GB 成本计算；独享定制套餐也不进入常规报价（`regularOffers`） |
| 实测区块外的“待观察实测中”字样 | 全球云、Sogo云、星岛梦、光速云 | 视为暂无实测，不展示任何实测状态 |

---

## 7. 需要站长确认的资料问题

1. **大佬云的资料状态**：`00_总目录.md` 的标题为“推荐机场总目录（19 家）”，并把“05 大佬云”列在“暂不推荐（资料保留，不再更新）”一节；但 `BRAND_REGISTRY` 将大佬云排在编辑推荐第 5 位并正常导入。是否继续收录、是否调整编辑顺序，需要站长决定（修改 `scripts/import-brands.mjs` 后重新导入）。
2. **灵动云四节点测速图未标注日期**：原图只写测试时段 01:08–01:15，图注与 `/data-sources/` 的图片出处表都写明原图未标注日期，不参与按日期的比较。若站长能提供日期，更新 MANIFEST 与资料后重新生成。
3. **浪网 22:00–23:00 延迟面板待补图**：记录已登记为 `pending`，补图后在 MANIFEST 登记并运行 `npm run images`。
4. **较早的品牌方测速读数**：部分品牌方测速日期在 2026 年上半年，页面必须保留原日期，不得改写为新日期。

---

## 8. 隐私与署名处理

- 站长提供的测速图已隐去节点 IP 与 ASN 信息；实测记录中不保存节点 IP、ASN、机房等可定位信息。
- 分时段延迟面板的图片说明使用 MANIFEST 中的署名原文（“图源：站长提供的客户端截图，由 jichangjiedian.blog 整理成图”），只以文字注明，不加链接，不与该站互链。
- 品牌方提供的图片署名为“图源：品牌方提供，本站未独立复测”。

---

## 9. 资料更新流程

1. 新 MD 放入 `source-data/brands-md/`（文件名 `NN_品牌.md`）；新图放入对应 `source-data/*-images/`，并在 `scripts/optimize-images.mjs` 的 `MANIFEST` 登记。
2. 运行 `npm run data && npm run images`，逐条阅读 `reports/DATA-IMPORT-REVIEW.md`。
3. 套餐特点有变化时，同步修改 `scripts/seo-source.mjs` 的 `BRAND_META`（品牌页 Title / Description 中出现的价格与档位必须与新资料一致），并在 `build-seo-registry.mjs` 的 `LASTMOD` 中登记该页的修改日期。
4. 运行 `node scripts/snapshot-prices.mjs` 追加价格快照（`sourceUpdated` 未变化时不会写入）。
5. 运行 `npm run verify`，通过后再部署；上线后只对内容真实变化的 URL 运行 `npm run indexnow`。
6. 新增第 21 家品牌前，先阅读 `seo-planning/SEO-MASTER.md` 第 2 节关于关键词编号的说明。
