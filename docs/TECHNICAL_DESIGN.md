# DocVeil / 隐墨 技术方案设计（Monorepo 区域发行版架构）

本文对应 [ADR-0007](file:///Users/sunfengxin/Documents/DocVeil/docs/adr/0007-monorepo-regional-rule-packs-and-ner-decoupling.md) 与 [区域规则包及发行版架构规格](file:///Users/sunfengxin/Documents/DocVeil/docs/specs/monorepo-regional-edition-architecture.md)，说明**纯浏览器本地运行**的三层 Monorepo 架构：共享核心引擎与工作台 UI，按中文市场（**隐墨 / `yinmo`**）与英文市场（**DocVeil / `docveil`**）拆分**规则包（Rule Pack）**、本地 NER 模型与独立**发行版（Edition）**构建产物。

---

## 一、技术栈选型与 Monorepo 分层

### 1.1 Workspace 拓扑（pnpm workspace）
| 层级 | 包 / 应用路径 | 职责说明 |
| :--- | :--- | :--- |
| **共享核心** | `packages/core` (`@docveil/core`) | 包含零 UI 依赖的规则调度器、冲突消解、滑窗 NER 运行器、OOXML `.docx`/`.xlsx`/CSV/Markdown 引擎、`EditionProvider`、`useMessages()`、`MappingVault` 与纯 UI 工作台；**绝不硬编码区域规则、区域语言词条或 `@huggingface/transformers`** |
| **中文规则包** | `packages/pack-zh` (`@docveil/pack-zh`) | `packZh`（大陆 9 项 + 通用 + 英文公司后缀、`allowFullwidthBrackets: true`、中文表格表头启发式与 `列N` 回退）、`ChineseNerProvider`（`uer/roberta-base-finetuned-cluener2020-chinese` INT8 ONNX + 独立省市行政区划过滤）、`zhMessages`（纯中文文案）、`zhEditionConfig`（`editionId: 'yinmo'`、`brandName: '隐墨'`、`storagePrefix: 'yinmo'`） |
| **英文规则包** | `packages/pack-en` (`@docveil/pack-en`) | `packEn`（US SSN / IBAN / EU VAT / 国际电话 / 英文街道地址正则 + 通用、`allowFullwidthBrackets: false`、英文表格表头启发式与 `Col N` 回退）、`EnglishNerProvider`（`Wismut/nym-pii-multilingual-small` `edge-int8` ONNX + 粗粒度地名过滤）、`enMessages`（纯英文文案，预留 `locales` 扩展槽位）、`enEditionConfig`（`editionId: 'docveil'`、`brandName: 'DocVeil'`、`storagePrefix: 'docveil'`） |
| **中文发行版** | `apps/zh` (`@docveil/app-zh`) | 独立 Vite 8 构建入口：仅绑定 `packZh` 与 `zhEditionConfig`，页面标题与导出前缀全部使用 **隐墨**，无语言切换开关 |
| **英文发行版** | `apps/en` (`@docveil/app-en`) | 独立 Vite 8 构建入口：仅绑定 `packEn` 与 `enEditionConfig`，页面标题与导出前缀全部使用 **DocVeil**，首期纯英文界面（预留后续法语/德语等多语言扩充槽位） |

### 1.2 前端与工程技术栈
| 层次 | 选型 | 说明 |
| :--- | :--- | :--- |
| **框架与构建** | **React 19 + TypeScript + Vite 8 + pnpm** | `tsconfig.base.json` 共享严格类型检查；Vite 8 基于 Rolldown + Oxc，原生 `?worker` 与 WASM 支持 |
| **UI 与样式** | **Tailwind CSS v4 + shadcn/ui** | `apps/*/src/index.css` 导入 `@docveil/core/styles.css` 并通过 `@source` 扫描核心 UI；提供无障碍 Drawer（映射本）、Popover（原地改代号）、三态 Checkbox |
| **状态与 Worker 通信** | **Zustand + Comlink** | `createEngineWorkerApi(rulePack)` 为核心 Worker 工厂；UI 通过 `registerEngineWorkerFactory` 按发行版注入 Worker，不再直接依赖单一静态 Worker |
| **本地 NER 推理** | **`@huggingface/transformers` v4 + `onnxruntime-web`** | 仅由 `pack-zh` 与 `pack-en` 分别依赖并树摇打包；配合 COOP/COEP 自动开启 WASM SIMD 多线程 |
| **词典与匹配** | **Aho-Corasick + 强校验纯函数** | 通用算法（Luhn、IPv4）留在 `@docveil/core`；区域校验算法（GB 11643 身份证、GB 32100 USCC、IBAN MOD-97、US SSN）下沉至各自规则包 |
| **文档读写与预览** | **`jszip` + 原生 `DOMParser` / `XMLSerializer` + `docx-preview` + `@tanstack/react-virtual` + `papaparse`** | `.docx`/`.xlsx`/CSV/Markdown 全量无损处理与只读带格式联动预览 |
| **单元测试** | **Vitest** | 覆盖通用核心引擎、区域规则包隔离、`Export Glossary v2` 跨发行版还原与包构建隔离校验 |

### 1.3 运行时数据流总览
```text
apps/zh 或 apps/en 启动
  ├─ configureEdition(editionConfig) ──▶ 初始化 storagePrefix 隔离的存储名
  │     ├─ IndexedDB: ${storagePrefix}_vault        (yinmo_vault / docveil_vault)
  │     ├─ localStorage: ${storagePrefix}_rules_config_v1
  │     └─ BroadcastChannel: ${storagePrefix}_mapping_vault_sync
  ├─ registerEngineWorkerFactory(...) ──▶ 启动绑定单一 packZh 或 packEn 的 Web Worker
  │     └─ createEngineWorkerApi(rulePack)
  │           ├─ runRuleEngine(text, options, rulePack)
  │           ├─ rulePack.createNerProvider()       (CLUENER2020 INT8 / nym-pii edge-int8)
  │           └─ parseSpreadsheetBuffer / redactSpreadsheetBatch
  └─ <EditionProvider config={editionConfig}><App /></EditionProvider>
        └─ useEdition() / useMessages() 驱动全量本地化 UI 文案、代号前缀与导出命名
```

---

## 二、区域规则包拆分与本地 NER 选型

### 2.1 规则包设计（`RulePack` + `EditionConfig` 单一事实来源）
每个区域规则包一次性声明：`categories`（规则分类、代号前缀、默认开关、颜色）、`groups`、`validators`、`ruleFactories`、自定义 Aho-Corasick 词条、英文/中文表格表头启发式（`spreadsheetHeuristics`）、默认空白列回退名（`列N` / `Col N`）、`allowFullwidthBrackets` 与 `createNerProvider()`：

- **`pack-zh`（隐墨）**：
  - **规则组**：通用标识（邮箱、银行卡、护照、网址/IP、API Key / Secret、金额）+ 中国大陆规则（手机号、18 位身份证 GB 11643、统一社会信用代码 GB 32100、微信号、QQ 号、车牌、固话、邮编、56 民族名录[默认关闭]）+ 常见英文公司后缀正则。已剔除 US SSN、IBAN、EU VAT 与 `intl_phone`。
  - **本地 NER 模型**：`uer/roberta-base-finetuned-cluener2020-chinese`（INT8 量化 ONNX，可通过 [scripts/export-zh-ner.py](file:///Users/sunfengxin/Documents/DocVeil/scripts/export-zh-ner.py) 导出）。内置独立省/市地名守卫函数，避免「北京」「广东省」等泛地名误脱敏。
- **`pack-en`（DocVeil）**：
  - **规则组**：通用标识 + 欧美合规规则（US SSN/ITIN、IBAN MOD-97、EIN/EU VAT、国际电话 E.164/NANP、英文街道地址后缀正则）。已全部剔除 9 项中国大陆专属规则与 56 民族词库；`allowFullwidthBrackets: false`。
  - **本地 NER 模型**：`Wismut/nym-pii-multilingual-small`（托管子目录 `edge-int8/model.onnx`，通过 `subfolder: 'edge-int8', model_file_name: 'model', dtype: 'fp32'` 加载），并辅以评估脚本 [scripts/eval-ner.mjs](file:///Users/sunfengxin/Documents/DocVeil/scripts/eval-ner.mjs) 进行对比测试。
- **跨发行版词表还原兼容**：导入的 **导出词表 v2（Export Glossary v2）** 不受本地规则包限制均可精确按原文还原；若遇到当前规则包未注册的跨区域类别（例如英文版还原中文版 `cn_mobile`），配色与展示标签自动降级为 `custom`，且「未匹配黄色预警」仅扫描当前激活规则包的内置代号前缀。

### 2.2 冲突消解与代号预分配
- 优先级：`手动标记 > 自定义敏感词 > 带校验码强规则 > 普通/上下文规则 > 区域 NER 模型`；同优先级保留更长区间；白名单剔除（手动标记除外）。
- 仅在用户点击「复制脱敏文本」或「导出脱敏文件」时将新增映射写入 `${storagePrefix}_vault`，通过 `${storagePrefix}_mapping_vault_sync` 多标签页同步；中文版 **不兼容旧 `docveil_*` 本地存储键**，彻底隔离双品牌持久化数据。

---

## 三、文档解析、无损回写与表格引擎

- **`.docx` 解析与回写**：基于 `jszip` + 浏览器原生 `DOMParser`/`XMLSerializer`，扫描正文、表格、页眉/页脚、批注、脚注/尾注、修订新增与文本框（跳过 `mc:Fallback` 与删除线修订重复文本），逆序跨 `<w:t>` 回写并清理 `docProps/core.xml` 元数据。
- **`.xlsx` / `.csv` 管道**：CSV 自动识别 UTF-8 / BOM / GBK 编码；支持多行合并表头推导与单单元格语义表头覆写；提供「整列代号替换 / 格式保留变换（数值仿射 $y=ax+b$ 与日期平移）/ 内容扫描 / 不脱敏」四类列策略；全量处理无 5,000 行截断；还原阶段采用 `sharedStrings` 拆分保护、Excel 智能数值类型回写、公式静态值切换及 >1,000 条映射本提交确认弹窗（同步生成 v2 导出词表）。

---

## 四、部署、模型托管与构建隔离约束

- `apps/zh` 与 `apps/en` 分别拥有独立的 `index.html`、`vite.config.ts`、`public/_headers`（`COOP: same-origin`、`COEP: require-corp`、`CSP` 限制仅允许 `'self'` 与配置的模型 CDN）。
- 通过 `pnpm build:zh` 与 `pnpm build:en` 分别产物构建，并通过 CI / 检验命令保证：
  - `apps/en/dist/assets/*.js` 不包含任何中文 UI、中国民族名录、统一社会信用代码或 `隐墨` 字符串；
  - `apps/zh/dist/assets/*.js` 不包含任何 `DocVeil` 品牌名、`us_ssn` 或美国社保校验逻辑。
