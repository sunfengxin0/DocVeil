# Monorepo 拆分、规则包解耦与中英文独立 NER 架构规格

> 对应架构决策：[ADR-0007](../adr/0007-monorepo-regional-rule-packs-and-ner-decoupling.md)  
> 领域术语以仓库根目录 [GLOSSARY.md](../../GLOSSARY.md) 为准。

---

## 一、背景与目标

随着产品进入分市场独立发布阶段，原单仓库中英双语混编形态在规则边界、本地语义模型选型与品牌心智上均已出现明显限制，需要拆分为一套共享底座加两个面向独立市场的纯单语**发行版**：

1. **中文发行版（`apps/zh`）**：品牌名称为纯中文「**隐墨**」（技术标识 `yinmo`），面向中国内地办公与法务场景发布纯中文界面，重点强化简体中文语义识别、中国大陆证件/联系方式规则及中英混排基础能力，彻底剔除欧美专属规则（如 US SSN / IBAN / EU VAT）与 `DocVeil` 英文品牌痕迹。
2. **英文发行版（`apps/en`）**：品牌名称为「**DocVeil**」（技术标识 `docveil`），面向海外市场发布纯英文界面，重点覆盖欧美/国际规则与英文（及未来法语等欧语）PII 语义识别，彻底剔除中国大陆专属规则与中文内容。二期扩展法语等语种时，仅需在 `pack-en` 或新增欧语**规则包**中增量挂载词典与规则，无需改造核心引擎。
3. **不兼容旧数据、彻底隔离**：两套**发行版**采用完全独立的本地存储命名空间，不做既有浏览器历史数据迁移兼容，确保两品牌在开发调试与线上部署中互不干扰。

---

## 二、Monorepo 拓扑与构建隔离

### 2.1 目录结构（`pnpm workspace`）

```text
DocVeil/
├── pnpm-workspace.yaml
├── package.json                      # 根目录脚本（dev:zh / dev:en / build:all / test）
├── packages/
│   ├── core/                         # @docveil/core（内部 workspace 包，不独立发布 npm）
│   │   ├── package.json              # exports: ./engine, ./worker, ./ui
│   │   └── src/
│   │       ├── engine/               # 规则调度、通用规则工厂、AC自动机、冲突消解、还原、Docx/MD/表格处理
│   │       ├── worker/               # createEngineWorkerApi(rulePack) 工厂
│   │       └── ui/                   # React 页面、组件、Zustand Stores、EditionProvider
│   ├── pack-zh/                      # @docveil/pack-zh（中文规则包 + 中文 NER 适配器 + 纯中文文案）
│   └── pack-en/                      # @docveil/pack-en（英文规则包 + 英文 NER 适配器 + 英文文案及多语插槽）
├── apps/
│   ├── zh/                           # 「隐墨」纯中文独立 Vite 应用
│   │   ├── index.html                # 纯中文标题与元信息
│   │   ├── public/_headers           # 中文站 COOP / COEP / CSP connect-src
│   │   ├── vite.config.ts
│   │   └── src/
│   │       ├── main.tsx              # 注入 zhEdition + packZh
│   │       └── engine.worker.ts      # 5 行：Comlink.expose(createEngineWorkerApi(packZh))
│   └── en/                           # 「DocVeil」纯英文独立 Vite 应用
│       ├── index.html                # 纯英文标题与元信息
│       ├── public/_headers           # 英文站 COOP / COEP / CSP connect-src
│       ├── vite.config.ts
│       └── src/
│           ├── main.tsx              # 注入 enEdition + packEn
│           └── engine.worker.ts      # 5 行：Comlink.expose(createEngineWorkerApi(packEn))
└── scripts/
    ├── export-zh-ner.py              # 中文模型 PyTorch -> ONNX INT8 导出与量化脚本
    └── eval-ner.mjs                  # 中英文样本召回率 / 误报率 / 推理耗时对比评测脚本
```

### 2.2 `packages/core` 子路径与依赖约束

为防止 Web Worker 误引入 React UI 代码、或核心引擎绑定特定 NER 运行时依赖，`packages/core` 通过 `package.json` 的 `exports` 严格划分三个子入口：

| 子路径 | 职责内容 | 允许依赖 | 禁止依赖 |
| :--- | :--- | :--- | :--- |
| `@docveil/core/engine` | `RulePack` / `NerProvider` 契约、规则调度、通用规则工厂、Aho-Corasick、冲突消解与**还原**引擎、`.docx`/`.md`/`.xlsx` 处理器 | 纯 TS 工具库（`jszip`、`papaparse`、`markdown-it`、`dompurify`） | `react`、`react-dom`、`zustand`、`@huggingface/transformers` |
| `@docveil/core/worker` | `createEngineWorkerApi(rulePack)` 工厂、表格单元格批量 NER 调度 | `@docveil/core/engine`、`comlink` | `react`、`pack-zh`、`pack-en` |
| `@docveil/core/ui` | 工作台 / **还原** / 规则配置页面、**映射本**抽屉、**脱敏标签**组件、Zustand Stores、`EditionProvider` | `react`、`zustand`、`@docveil/core/engine`、UI 组件库 | 任何具体**规则包**或具体模型 ID |

```mermaid
flowchart TD
  AppZh["apps/zh（隐墨）"] --> CoreUI["@docveil/core/ui"]
  AppZh --> CoreWorker["@docveil/core/worker"]
  AppZh --> PackZh["@docveil/pack-zh"]
  AppEn["apps/en（DocVeil）"] --> CoreUI
  AppEn --> CoreWorker
  AppEn --> PackEn["@docveil/pack-en"]
  PackZh --> CoreEngine["@docveil/core/engine"]
  PackEn --> CoreEngine
  CoreWorker --> CoreEngine
  CoreUI --> CoreEngine
```

### 2.3 Worker 静态打包隔离机制

现有单仓库模式下，`src/workers/engine.worker.ts` 直接静态导入 `runRuleEngine` 与 `LocalNerClient`。拆分后，`packages/core/worker` 只暴露 `createEngineWorkerApi(rulePack)`，不在包内调用 `Comlink.expose`；`apps/zh/src/engine.worker.ts` 与 `apps/en/src/engine.worker.ts` 分别静态传入 `packZh` 和 `packEn` 并由 Vite `?worker` 独立打包：

- `apps/zh` 构建出的 Worker bundle 仅包含 `@docveil/pack-zh` 及其声明的中文 NER 依赖与中文规则；
- `apps/en` 构建出的 Worker bundle 仅包含 `@docveil/pack-en` 及其声明的英文 NER 依赖与欧美规则；
- 各自独立的 `public/_headers` 可分别配置对应 CDN/R2 模型托管域名的 `CSP connect-src`，互不暴露对方模型源。

---

## 三、规则引擎解耦契约（`RulePack` 单一事实源）

### 3.1 开放分类体系：`CoreCategory` 与 `CategoryId`

原 `src/types/index.ts` 将 23 个区域规则全部写死在封闭联合类型 `EntityCategory` 中。重构后：

- `packages/core/engine` 仅定义引擎自身必须理解的 4 个核心语义/兜底锚点：
  ```ts
  export type CoreCategory = 'person' | 'organization' | 'address' | 'custom';
  export type CategoryId = CoreCategory | (string & {});
  ```
- 所有区域/业务规则 ID（如 `cn_mobile`、`cn_id_card`、`us_ssn`、`iban`、`fr_nir` 等）均为各**规则包**自行注册的 `CategoryId` 字符串，核心引擎、**映射本**、色板系统与冲突消解器不再对具体区域 ID 做穷举 `switch` 或 `Record<EntityCategory, ...>` 约束。

### 3.2 通用规则工厂（`packages/core/engine/rules/factories`）

将当前混杂在 `src/engine/rules/patterns.ts` 中的跨地区通用能力抽离为参数化工厂函数，**校验算法纯函数留守 `core/engine` 复用，语言/地区敏感词与货币单位由规则包注入**：

| 工厂函数 | 底层复用校验 | 规则包可注入参数 |
| :--- | :--- | :--- |
| `createEmailRule(opts?)` | 标准邮箱边界正则 | `defaultEnabled`、`prefix`、`color` |
| `createBankCardRule(opts?)` | `isValidLuhn`（13–19 位卡号） | `defaultEnabled`、`prefix`、`color` |
| `createPassportRule(opts)` | 护照号结构正则 + 上下文窗口守卫 | `contextPattern`（如中文含「护照」，英文仅含 `passport`/`pass no`）、`contextWindow` |
| `createNetworkRule(opts?)` | `isValidIpv4` + 版本号前瞻排除 + URL 正则 | `stopChars`（中文包排除全角标点 `，。；：！？`，英文包专注半角边界） |
| `createSecretRule(opts?)` | API Key（`sk-`/`ghp_`/`AKIA`）/ JWT / Bearer 凭证正则 | `extraKeywords`、`defaultEnabled` |
| `createAmountRule(opts)` | 货币格式与千分位数字 | 完整 `pattern`（中文包支持 `¥`/`￥`/万/亿/元/人民币；英文包专注 `$`/`€`/`£`/k/M/B/USD/EUR/GBP） |

### 3.3 核心 TypeScript 接口契约

```ts
export type CategoryColorToken =
  | 'indigo' | 'violet' | 'blue' | 'emerald' | 'cyan'
  | 'fuchsia' | 'rose' | 'amber' | 'orange' | 'pink' | 'slate';

export interface RuleGroupSpec {
  id: string;
  label: string;
  order: number;
}

export interface CategorySpec {
  id: CategoryId;
  groupId: string;
  label: string;
  description: string;
  placeholderPrefix: string;   // 如 '人名' 或 'PERSON_'
  defaultEnabled: boolean;
  color: CategoryColorToken;
  /** 用于表格未配置列策略时的前 100 行强规则预检采样 */
  strongSampling?: boolean;
  /** 归一化 key 生成器（省略则默认 `${id}:${original.trim()}`） */
  normalizeKey?: (original: string) => string;
  /** 正则规则条目（可多条） */
  regexRules?: RegexRuleSpec[];
  /** 词典自动机词表（如中文 56 民族名录） */
  acTerms?: string[];
}

export interface HeaderKeywordRuleSpec {
  pattern: RegExp;
  policy: ColumnPolicyType;
  category: CategoryId;
  transformKind?: FormatPreservingKind;
}

export interface SpreadsheetHeuristicsSpec {
  headerKeywordRules: HeaderKeywordRuleSpec[];
  fallbackColumnPrefix: string; // 中文 '列' -> '列1'；英文 'Col ' -> 'Col 1'
}

export interface NerProgressCallback {
  (progress: number, loadedMB: number, totalMB: number): void;
}

export interface NerProvider {
  isReady(): boolean;
  init(modelSource?: string, onProgress?: NerProgressCallback): Promise<void>;
  detect(
    text: string,
    enabledSemantic: { person: boolean; organization: boolean; address: boolean },
  ): Promise<RawDetection[]>;
}

export interface RulePack {
  id: 'zh' | 'en' | string;
  groups: RuleGroupSpec[];
  categories: CategorySpec[];
  spreadsheet: SpreadsheetHeuristicsSpec;
  createNerProvider: () => NerProvider;
  defaultModelBaseUrl: string;
  /** 支持未匹配黄标检测的内置前缀（仅限当前规则包） */
  builtinPlaceholderPrefixes: string[];
  allowFullwidthBrackets: boolean; // 中文版 true，英文版 false
  defaults: {
    whitelistRaw: string;
    customTermsRaw: string;
    sampleText: string;
  };
}
```

### 3.4 现有 6 处耦合点改造映射

| 现状文件 | 原耦合方式 | 重构后归宿 |
| :--- | :--- | :--- |
| `src/engine/rules/patterns.ts` | 通用、中国大陆、欧美规则与 56 民族硬编码在同一 `REGEX_RULES` 数组 | 通用工厂入 `core/engine`；大陆规则与民族入 `pack-zh`；欧美规则入 `pack-en`；`runRuleEngine(text, options, compiledPack)` 消费注入规则 |
| `src/engine/documents/spreadsheetPolicy.ts` | 写死 `STRONG_SAMPLING_RULES`（23 键）、`HEADER_KEYWORD_RULES`（中英混杂）与 `列${c + 1}` | 改为读取 `rulePack.categories` 的 `strongSampling`、`rulePack.spreadsheet.headerKeywordRules` 与 `fallbackColumnPrefix` |
| `src/engine/restore.ts` | 写死 `BUILTIN_ZH_PREFIXES` / `BUILTIN_EN_PREFIXES` 与双语 `PREFIX_CATEGORY_TABLE` | 按当前**发行版** `rulePack` 动态编译内置占位符正则与前缀反查表；跨版导入 JSON 未知分类自动降级为 `custom` |
| `src/lib/categoryColors.ts` | `CATEGORY_COLOR_MAP` 穷举 `Record<EntityCategory, CategoryColorScheme>` | 改为 `PALETTE[token]` 查找，颜色 token 由 `CategorySpec.color` 声明，未知分类兜底 `PALETTE.pink`（`custom`）或 `PALETTE.slate` |
| `src/i18n/messages.ts` | `RULE_DEFINITIONS` 与 `RULE_GROUP_META` 同时承担规则元数据与双语 UI 文案 | 规则元数据收口进 `RulePack.groups` / `RulePack.categories`；纯 UI 界面文案由 `EditionConfig.messages` 提供 |
| `src/store/useRulesStore.ts` | 启动时调用写死的 `buildDefaultEnabledMap()`、固定白名单与固定 `localStorage` key | Store 工厂化或延迟初始化：由 `EditionConfig` 传入 `storagePrefix` 与 `RulePack` 推导默认开关与默认白名单 |

---

## 四、中英文规则包边界与一期范围

### 4.1 中文规则包（`@docveil/pack-zh`）

- **语义识别**：中文 NER（`person` / `organization` / `address`）+ 轻量英文企业后缀辅助规则（如 `\b[A-Z][A-Za-z0-9&.,' -]{1,40}\s+(?:Inc\.|LLC|Ltd\.|Corp\.|Limited|Co\.,?\s*Ltd\.)\b`），兼顾中国企业合同/简历中的中英混排实体。
- **通用规则**：`email`、`bank_card`、`passport`（中文+常用英文护照关键词）、`network`、`secret`、`amount`（`¥`/`￥`/元/万元/亿元/人民币等）。
- **中国大陆专属规则**：`cn_mobile`、`cn_id_card`（GB 11643 校验）、`cn_uscc`（GB 32100 校验）、`wechat`、`qq`、`cn_plate`（31 省车牌）、`cn_landline`、`cn_postcode`、`cn_ethnicity`（56 民族 Aho-Corasick）。
- **剔除项**：彻底移除 `intl_phone`、`us_ssn`、`iban`、`tax_id`。
- **表格表头**：保留并提纯中文及国内业务常用英文缩写**表头区**关键词（如身份证、银行卡、统一社会信用代码、手机号、座机、姓名、用人单位、地址、微信号、车牌、工资/金额、日期、备注等），兜底列名 `列{n}`。

### 4.2 英文规则包（`@docveil/pack-en`）— 一期范围与二期预留

- **语义识别**：英文/欧语 PII NER（`person` / `organization` / `address`）+ 补齐英文街道地址辅助正则（如门牌号 + 街道后缀 `St/Street/Ave/Avenue/Rd/Road/Blvd/Ln/Dr/Way/Suite/Apt` 等结构匹配，弥补短文本漏检）。
- **通用规则**：`email`、`bank_card`、`passport`（纯英文上下文 `passport`/`pass no`）、`network`（半角标点边界）、`secret`、`amount`（`$`/`€`/`£`/k/M/B/USD/EUR/GBP）。
- **欧美/国际规则（一期）**：`intl_phone`（E.164 与北美 `(xxx) xxx-xxxx` 等格式）、`us_ssn`（含 SSN/ITIN 合法性校验）、`iban`（国家长度 + ISO 7064 MOD-97 校验）、`tax_id`（EIN / 欧盟 VAT）。
- **剔除项**：彻底移除全部 9 项中国大陆专属规则、56 民族名录与中文地址/中文表头词条。
- **表格表头（一期补齐）**：构建纯英文**表头区**关键词库（补充 `SSN`、`Routing`、`Employer`、`Street`、`Zip` / `Postal Code`、`DOB`、`Mobile`、`Phone`、`Email`、`Company`、`Salary`、`Remarks` 等），兜底列名 `Col {n}`。
- **二期扩展路径（法语等其他国家语言）**：
  - UI 文案字典层在 `apps/en` / `pack-en` 中预留轻量 `LocaleDictionary` 注入接口（一期仅激活 `en` 并隐藏切换器，二期接入 `fr` 字典即可恢复语言选择器）；
  - 规则层无需改 `packages/core`，可直接向 `pack-en`（或按需拆出 `pack-fr` 子模块并组合）追加法国 NIR 社保号（含 97 校验位）、法国 IBAN/SIRET/SIREN 等区域规则与法语表头关键词；
  - 模型层得益于一期即选用多欧语覆盖的 `Wismut/nym-pii-multilingual-small`，二期上法语时默认无需更换 NER 模型。

---

## 五、浏览器端 NER 调研结论与双端落地方案

### 5.1 推理库层选型对比

| 候选方案 | 体积与运行时 | 优点 | 局限与一期结论 |
| :--- | :--- | :--- | :--- |
| **`@huggingface/transformers` (v4) + `onnxruntime-web`** | WASM + SIMD（可选 WebGPU），自带 Tokenizer 与 Cache Storage 缓存 | 生态成熟、Token 对齐与滑窗管线稳定、已在本仓库跑通 | **一期两端均采用**（依赖装入各自规则包，不锁死 `core`） |
| `@lmoe/gliner-onnx` (GLiNER / GLiNER2) | `onnxruntime-web` | Zero-shot 任意自定义标签，无需重训即可扩实体类 | Small INT8 模型仍偏大（150MB+），WASM 延迟偏高且中文弱；留作英文版二期可选实验后端 |
| 纯 JS 轻量 NLP（`compromise` / `wink-nlp`） | 约 200–500 KB，零模型下载 | 即开即用、毫秒级响应 | 对非高频人名、复杂公司名与长地址召回率显著弱于 Transformer，仅适合极端降级兜底 |

### 5.2 模型层选型对比

| 适用市场 | 模型名称 | 架构 / 参数 | 量化 ONNX 体积 | 特点与评估结论 |
| :--- | :--- | :--- | :--- | :--- |
| 原共用现状 | `CheezOne/pii-detector-chinese-japanese-korean-english-small` | mmBERT-small (~140M) | ~140 MB (q8) | 中英日韩混排开箱即用，但中文机构/地址粒度一般，对欧语覆盖有限 |
| **中文候选（主推）** | `uer/roberta-base-finetuned-cluener2020-chinese` | Chinese RoBERTa-base | **~100–110 MB (INT8)** | 原生 10 类细粒度标签（`name`/`company`/`organization`/`government`/`address` 等），贴合度最高；需自导出 ONNX + 加省市名守卫 |
| 中文备选 | `shibing624/bert4ner-base-chinese` | Chinese BERT-base | ~100 MB (INT8) | 偏标准新闻语料 PER/LOC/ORG，细粒度不如 CLUENER |
| **英文主推（一期）** | **`Wismut/nym-pii-multilingual-small`** | Pruned mmBERT (16L) | **`edge-int8` ~104 MB** / `int8` ~133 MB | 官方原生提供 ONNX 与裁剪 `tokenizer.json`；专为表格/CSV/OCR PII 脱敏训练，40 类 PII、覆盖英/法/德等 23 语，二期加法语免换模型 |
| 英文轻量备选 | `onnx-community/distilbert_finetuned_ai4privacy_v2-ONNX` | DistilBERT (66M) | ~65–70 MB (INT8) | 首屏下载最快，但仅限纯英文，二期扩法语需换模型 |
| 英文重型备选 | `onnx-community/piiranha-v1-detect-personal-information-ONNX` | mDeBERTa-v3-base | FP32 ~1.15 GB / INT8 ~280–350 MB | 欧语精度高但下载与浏览器内存开销过大，不适合首屏纯前端加载 |

### 5.3 中文版（`pack-zh`）后处理与导出评测管线

1. **CLUENER 标签映射**：
   - `name` → `person`
   - `company`、`organization`、`government` → `organization`
   - `address` → `address`
   - `book`、`game`、`movie`、`position`、`scenic` → 忽略（避免非 PII 实体误脱敏）
2. **两项必须配套的后处理守卫**：
   - **孤立省市名守卫**：当 `address` 命中仅包含孤立行政区划名（如「北京市」「上海」「广东省」「杭州市」）且不含有具体地址后缀/特征（路、街、道、巷、弄、胡同、号、栋、幢、座、室、层、大厦、广场、园区、小区、村、镇等）时予以过滤，延续「不误杀孤立省市名」产品规则。
   - **英文企业后缀补充**：对纯中文语料训练模型漏检的英文实体（如合同中的 `Acme Holdings Ltd.`），由 `pack-zh` 的辅助正则兜底。
3. **导出与实测门禁**：
   - 新增 `scripts/export-zh-ner.py`：基于 `optimum` 一键将 `uer/roberta-base-finetuned-cluener2020-chinese` 导出为 Transformers.js 标准目录并执行动态 INT8 量化（输出 `onnx/model_quantized.onnx`、`tokenizer.json`、`config.json`）。
   - 新增 `scripts/eval-ner.mjs`：在本地对比评测 `cluener2020-int8`、`CheezOne` 与 `nym-pii-multilingual-small` 在仓库测试文档（含 `test/综合脱敏测试长文档.docx` 及英文测试样本）上的实体召回率、误报率与平均段落耗时。
   - **开发过渡机制**：模型未完成自托管前，`apps/zh` 通过 `VITE_MODEL_BASE_URL` 或 `/models/zh-ner/` 本地静态目录加载测试；实测锁定后再切换生产默认 R2/OSS 模型地址。

### 5.4 英文版（`pack-en`）模型集成策略

- 使用 `Wismut/nym-pii-multilingual-small` 的 `edge-int8` 变体（~104 MB），直接复用其自带的 `tokenizer.json`（199k 裁剪词表）。
- 尽管模型支持 40 类 PII 标签，在 DocVeil 架构中仍遵守「**正则强规则优先、NER 负责三类语义实体**」分工：
  - `pack-en` 的 NER 适配器仅提取并映射 `person`（人名相关标签）、`organization`（公司/机构相关标签）和 `address`（街道地址/位置标签，配合纯城市/国家短名防误杀检查）；
  - 邮箱、银行卡、SSN、IBAN、IP、Secret 等仍由高确定性正则 + 校验位规则接管，避免模型概率波动引发校验类实体漏检或误匹配，冲突时由 `resolveConflicts` 按 `manual > custom_dict > strong_rule > rule > ner` 统一消解。

---

## 六、UI 复用、双品牌隔离、存储与还原兼容边界

### 6.1 `EditionProvider` 注入契约

`packages/core/ui` 暴露 `<EditionProvider config={editionConfig}>`，由 `apps/zh` 和 `apps/en` 在各自入口传入唯一配置：

- **应用元信息**：`editionId`（`'yinmo'` vs `'docveil'`）、`brandName`（`'隐墨'` vs `'DocVeil'`）、页面 `<title>`。
- **规则与默认态**：`rulePack`（含规则列表、表头策略、NER 工厂、默认白名单/示例文本）。
- **界面文案**：`messages`（纯中文或纯英文文案表；`apps/en` 保留 `i18n` 字典扩展位，一期固定 `'en'` 且不渲染语言切换按钮；`apps/zh` 彻底移除语言切换按钮，且全站文案及隐私核验弹窗均不出现 `DocVeil` 字样）。
- **存储隔离配置**：`storagePrefix`（`'yinmo'` vs `'docveil'`）。

### 6.2 双品牌与本地存储隔离对照表

| 隔离维度 | 中文**发行版**（`apps/zh`） | 英文**发行版**（`apps/en`） |
| :--- | :--- | :--- |
| 品牌显示名 | **隐墨**（纯中文，无英文副标） | **DocVeil** |
| 技术标识前缀 | `yinmo` | `docveil` |
| IndexedDB 数据库名 | `yinmo_vault` | `docveil_vault` |
| `localStorage` 规则配置键 | `yinmo_rules_config_v1` | `docveil_rules_config_v1` |
| `BroadcastChannel` 通道名 | `yinmo_mapping_vault_sync` | `docveil_mapping_vault_sync` |
| 导出默认压缩包/词表前缀 | `隐墨_*` / `yinmo_*`（全中文产物提示） | `DocVeil_*` / `docveil_*` |
| 老版本数据兼容 | **不做兼容**（启用全新命名空间） | **不做兼容**（启用全新命名空间） |

### 6.3 还原页跨版本与前缀兼容规范

1. **跨版导入词表精确还原**：两套**发行版**导出的**导出词表**均严格遵循 v2 JSON Schema（`{ version: 2, entries, columnTransforms }`）。即使用户在英文版导入中文版导出的词表（或反之），所有在词表内明确存在的占位符均能 100% 精确还原；若词条的 `category` 不在当前**发行版**注册表内，UI 自动降级使用 `custom` 配色与标签显示，不抛错。
2. **未匹配占位符黄标检测边界**：**还原**页对「疑似内置占位符但未在当前词表找到记录」的黄色告警扫描，严格只使用当前**发行版** `rulePack.builtinPlaceholderPrefixes` 生成正则（英文版不扫描 `[人名1]`，中文版不主动把未知英文内部标记当作本版内置格式告警）。
3. **全角括号兼容**：仅当 `rulePack.allowFullwidthBrackets === true`（中文版）时兼容 `【人名1】` 与 `[人名1]` 等价识别；英文版默认 `false`。

---

## 七、分阶段实施路线与验收清单

- **Phase 1a — Workspace 骨架与 `core` 抽离**：
  - 配置根目录 `pnpm-workspace.yaml` 与 `packages/core`（`/engine`、`/worker`、`/ui` 三子入口）。
  - 保持现有全部 Vitest 单元测试通过，确认 `packages/core/engine` 零 React 与零 `@huggingface/transformers` 依赖。
- **Phase 1b — 规则引擎 `RulePack` 重构与双包拆分**：
  - 落地开放 `CategoryId`、通用规则工厂与 `RulePack` 契约，完成第 3.4 节所列 6 处静态耦合点的清理。
  - 拆分出 `packages/pack-zh` 与 `packages/pack-en`，迁移原有测试并新增英文地址辅助正则、纯英文表头启发式与跨版未知分类降级还原单测。
- **Phase 1c — `NerProvider` 解耦、模型导出与实测锁定**：
  - 将 `@huggingface/transformers` 下沉至 `pack-zh` / `pack-en`；在 `pack-en` 接入 `Wismut/nym-pii-multilingual-small`（`edge-int8`）。
  - 编写 `scripts/export-zh-ner.py` 与 `scripts/eval-ner.mjs`，使用真实长文档对比实测并锁定中文默认权重及后处理守卫参数。
- **Phase 1d — 独立应用装配与打包隔离验收**：
  - 创建 `apps/zh`（隐墨）与 `apps/en`（DocVeil），配置各自独立的 `engine.worker.ts`、`index.html` 与 `public/_headers`。
  - **隔离构建验收**：检查 `apps/en` 生产构建产物中无任何中国大陆专属规则/56 民族名录/中文 UI 字符串；检查 `apps/zh` 生产构建产物中无 `DocVeil` 品牌字样、无 US SSN/IBAN/EU VAT 规则；验证双端独立启动时 IndexedDB / localStorage 键名完全隔离且离线脱敏/还原闭环全通。
