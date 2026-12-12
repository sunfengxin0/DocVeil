# DocVeil / 隐墨 脱敏规则规范基线（Rule Catalog）

> **权威基线声明**：本文档是本仓库所有脱敏规则、校验算法、上下文守卫、占位符前缀、表格**表头区**语义推断及防误报边界的**单一事实源（Single Source of Truth）**。
> 任何在 `@docveil/core`、`@docveil/pack-zh`（中文发行版「隐墨」）或 `@docveil/pack-en`（英文发行版「DocVeil」）中新增、修改或调优规则的改动，**必须同步更新本文档**，并补齐对应的正向命中与防误报单元测试。

---

## 1. 架构原则与分层边界

遵循 [ADR-0007](../adr/0007-monorepo-regional-rule-packs-and-ner-decoupling.md) 与 [GLOSSARY.md](../../GLOSSARY.md)：

1. **双发行版严格物理隔离**：
   - 中文**发行版**（`apps/zh`，品牌「隐墨」，前缀 `yinmo_`）注入 `@docveil/pack-zh`，`allowFullwidthBrackets = true`，**绝不混入**欧美专属规则或英文品牌字样。
   - 英文**发行版**（`apps/en`，品牌「DocVeil」，前缀 `docveil_`）注入 `@docveil/pack-en`，`allowFullwidthBrackets = false`，界面文案与规则元数据**绝不出现**中文字符。
   - 跨**发行版**生成的**导出词表** v2 JSON 在**还原**页可互相导入兼容，但未匹配黄标警告仅扫描当前**规则包**注册的 `builtinPlaceholderPrefixes`。
2. **结构化规则与本地 NER 互补融合**：
   - 同步规则层（`runRuleEngine`，Web Worker / 主线程 `< 10ms`）负责全部格式可定义实体、校验码强规则、上下文触发规则与 Aho-Corasick 静态词典。
   - 本地 NER 层（`NerProvider.detect(text, enabledRules)`）与规则层采用**互补而非替代**的关系：只要模型输出的标签能对应到当前**规则包**中的已有 `CategoryId`，即按同一 `CategoryId` 映射保留并受对应类别的 `enabledRules[category]` 开关控制。
   - 冲突裁决遵循 `strong_rule (3) > rule (2) > ner (1)`：当正则或校验算法命中同一区间时，精确规则优先胜出；当文本写法不规范、缺少上下文前缀或属于长尾格式导致正则未命中时，NER 结果经轻量结构合法性守卫（如邮箱含 `@`、卡密/手机号/证件含最低位数或长度要求）后作为补充召回保留。
   - 仅当标签属于粗粒度地理名词（如孤立省市/国家 `CITY`/`COUNTRY`/`STATE`/`PROVINCE`）或当前**规则包**尚无对应开关类别（如 `AGE`/`GENDER`/`TIME`/`USERNAME`/`BOOK`/`GAME`/`SCENE`）时才在映射阶段忽略。
3. **代号前缀唯一性**：
   - 同一个**规则包**内所有 `CategorySpec.placeholderPrefix` 加上 `customPlaceholderPrefix` 必须严格互不重复，确保**映射本**反查与**还原**扫描无歧义。

---

## 2. 规则定义格式（Rule Definition Schema）

代码契约位于 [packages/core/src/types/index.ts](../../packages/core/src/types/index.ts)。

### 2.1 `RulePack` 顶层契约

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | `string` | 规则包标识（`'zh'` / `'en'`） |
| `groups` | `RuleGroupSpec[]` | 规则分组列表，按 `order` 升序渲染 |
| `categories` | `CategorySpec[]` | 本发行版全量实体类别声明 |
| `spreadsheet` | `SpreadsheetHeuristicsSpec` | 表格**表头区**关键词推断规则与空表头兜底前缀（`'列'` / `'Col '`） |
| `createNerProvider` | `() => NerProvider` | 实例化对应语种的本地 ONNX NER 适配器 |
| `defaultModelBaseUrl` | `string` | 本地默认模型路径（`/models/zh-ner` 或 `/models/en-ner`） |
| `builtinPlaceholderPrefixes` | `string[]` | 注册给**还原**页未匹配黄标检测的内置代号前缀全集 |
| `customPlaceholderPrefix` | `string` | 自定义敏感词默认前缀（`'敏感词'` / `'CUSTOM_'`） |
| `unknownPlaceholderPrefix` | `string` | 未知跨版类别兜底前缀（`'实体'` / `'ENTITY_'`） |
| `allowFullwidthBrackets` | `boolean` | **还原**时是否默认兼容全角 `【...】`（中文 `true`，英文 `false`） |

### 2.2 `CategorySpec` 类别契约

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | `CategoryId` | 类别唯一 ID（如 `'cn_case_no'`、`'uk_id'`） |
| `groupId` | `RuleGroupId` | 所属分组 ID |
| `label` | `string` | 规则页与审阅筛选条显示名称 |
| `description` | `string` | 规则页展示的识别范围与防误报说明 |
| `placeholderPrefix` | `string` | 脱敏占位符前缀，如 `'人名'` → `[人名1]`；`'PERSON_'` → `[PERSON_1]` |
| `defaultEnabled` | `boolean` | 首次初始化默认开关状态 |
| `color` | `CategoryColorToken` | **脱敏标签**高亮色板 token（11 色之一） |
| `strongSampling?` | `boolean` | 为 `true` 时参与表格未标注列的 100 行强规则抽样预警与自动整列判定 |
| `textOnlyInSpreadsheet?` | `boolean` | 为 `true` 时表格**还原**回写保持文本类型，防止长数字被 Excel 转为科学计数法或丢前导零 |
| `normalizeKey?` | `(original: string) => string` | 同词归一化键生成函数，用于跨文档/全文同词联动复用同一代号 |
| `regexRules?` | `RegexRuleSpec[]` | 归属该类别的正则规则列表 |
| `acTerms?` | `string[]` | 静态词典条目（由 `AhoCorasick` 单趟多模匹配） |

### 2.3 `RegexRuleSpec` 单条正则规则契约

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `category` | `CategoryId` | 归属类别 ID |
| `source` | `DetectionSource` | 来源优先级级别：`'strong_rule'` (3) 或 `'rule'` (2) |
| `pattern` | `RegExp` | 必须携带 `g` 标志；`runRuleEngine` 每次执行会新建实例避免 `lastIndex` 状态污染 |
| `captureGroup?` | `number` | 1-based 捕获组序号；仅脱敏捕获组值本身，保留前缀标签。引擎使用 ES2022 `d` 标志（`match.indices[captureGroup]`）精确计算起止偏移，即使值与前缀字符重叠（如 `CVV2: 222`、`DL#: DL123456`）也不会切错位置 |
| `trimMatch?` | `(value: string) => { trimLeft: number; trimRight: number }` | 在完整匹配基础上向内修剪前后多余词缀（如英文企业名句首的 `The `、`In `） |
| `contextPattern?` | `RegExp` | 上下文关键词守卫；仅当命中区间前后 `±contextWindow` 字符窗口内满足该正则时才生效 |
| `contextWindow?` | `number` | 上下文窗口半径（字符数），默认 `24` |
| `validator?` | `(value: string, fullText: string, matchStart: number) => boolean` | 数学校验位、日期合法性、排除条件等二次校验函数 |

### 2.4 匹配流水线、白名单与冲突消解

在 `resolveConflicts`（[merger.ts](../../packages/core/src/engine/merger.ts)）中执行固定裁决顺序：

1. **白名单剔除**：除 `source === 'manual'` 手动标记外，凡 `original.trim()` 命中白名单的候选全部剔除。
2. **来源优先级排序**：
   $$\text{manual } (5) > \text{custom\_dict } (4) > \text{strong\_rule } (3) > \text{rule } (2) > \text{ner } (1)$$
3. **同优先级消歧**：区间长度更长者优先（`b.end - b.start` 降序）；长度相同时起始位置更靠前者优先。
4. **重叠抑制**：按上述顺序逐条接纳与已接纳区间不重叠（`!(cand.start < item.end && cand.end > item.start)`）的命中。

---

## 3. Part A：通用跨区域规则规范（`@docveil/core` 工厂规则，12 项）

所有通用工厂函数位于 [packages/core/src/engine/rules/factories.ts](../../packages/core/src/engine/rules/factories.ts)，共享校验器位于 [packages/core/src/engine/rules/validators.ts](../../packages/core/src/engine/rules/validators.ts)。

| # | 规则 ID | 中文名 / 代号 | 英文名 / 代号 | 默认开 | 来源级别 | `strongSampling` | `textOnlyInSpreadsheet` |
| :-: | :--- | :--- | :--- | :-: | :--- | :-: | :-: |
| A1 | `email` | 电子邮箱 `[邮箱N]` | Email `[EMAIL_N]` | 是 | `rule` | 是 | 否 |
| A2 | `bank_card` | 银行卡号 `[银行卡N]` | Payment Card `[CARD_N]` | 是 | `strong_rule` | 是 | 是 |
| A3 | `card_security` | 卡安全码与有效期 `[卡密N]` | Card CVV & Expiry `[CVV_N]` | 是 | `rule` | 否 | 是 |
| A4 | `passport` | 护照号 `[护照N]` | Passport `[PASSPORT_N]` | 是 | `rule` | 否 | 是 |
| A5 | `network` | 网址、IP 与 MAC `[网址N]` | URL, IP & MAC `[URL_N]` | 是 | `rule` | 否 | 否 |
| A6 | `secret` | 密钥、私钥与连接串 `[密钥N]` | Secrets, Keys & Auth `[SECRET_N]` | 是 | `strong_rule` + `rule` | 否 | 是 |
| A7 | `vin` | 车架号 VIN `[车架号N]` | Vehicle VIN `[VIN_N]` | 是 | `strong_rule` + `rule` | 是 | 是 |
| A8 | `swift_bic` | SWIFT/BIC 代码 `[SWIFT_N]` | SWIFT / BIC `[BIC_N]` | 是 | `rule` | 否 | 是 |
| A9 | `dob` | 出生日期 `[生日N]` | Date of Birth `[DOB_N]` | 是 | `strong_rule` | 否 | 是 |
| A10 | `date` | 普通日期 `[日期N]` | Calendar Date `[DATE_N]` | 否 | `rule` | 否 | 是 |
| A11 | `crypto` | 加密货币地址 `[钱包N]` | Crypto Address `[CRYPTO_N]` | 否 | `strong_rule` + `rule` | 否 | 是 |
| A12 | `amount` | 金额 `[金额N]` | Monetary Amount `[AMOUNT_N]` | 否 | `rule` | 否 | 否 |

以下为各通用规则的精确匹配与校验细节：

### A1. `email`
- **正则**：`/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g`
- **归一化**：`email:${original.trim().toLowerCase()}`
- **正例**：`alice.johnson@acmeglobal.com`、`zhangsan@xingchen.cn`
- **反例**：`user@localhost`（无 TLD）、`@mention`

### A2. `bank_card`
- **正则**：`/(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g`（首尾必须为数字，防止吞并末尾空格或换行符）
- **校验器 `isValidLuhn`**：剥离空白和 `-` 后必须为 `13..19` 位纯数字，拒绝全相同数字（如 `0000000000000000`），执行标准 Luhn（Mod-10）算法。
- **归一化**：`bank_card:${original.replace(/[\s.-]/g, '').toUpperCase()}`
- **正例**：`4532 0151 1283 0366`、`6222020200112233447`
- **反例**：`4532 0151 1283 0367`（校验位错）、`1111111111111111`

### A3. `card_security`（P0 新增）
- **子规则 1（CVV/CVC/CVN2）**：
  - 正则：`/(?:CVV2?|CVC2?|CID|CVN2?|CSC|安全码|校验码|卡验证码)\s*[:：=#]?\s*(\d{3,4})(?!\d)/gi`（`captureGroup: 1`）
- **子规则 2（卡片有效期）**：
  - 正则：`/(?:exp(?:iry|iration)?(?:\s*date)?|valid\s*thru|有效期至?)\s*[:：=#]?\s*((?:0[1-9]|1[0-2])\s*[\/-]\s*(?:\d{2}|\d{4}))(?![\d\/-])/gi`（`captureGroup: 1`）
- **正例**：`CVV2: 222` → 脱敏 `222`；`Valid Thru: 08/29` → 脱敏 `08/29`
- **反例**：孤立的 `123` 或 `08/29`（无上下文关键词）

### A4. `passport`
- **正则**：`/\b(?:[EGDSP]\d{8}|E[A-Z]\d{7}|[A-Z]{1,2}\d{7,8})\b/gi`
- **上下文守卫**：由各规则包传入（中文 `/护照|passport|pass\s*no/i`，英文 `/\b(?:passport|pass\s*no\.?)\b/i`，窗口 `24` 字符）。
- **正例**：`护照号：E12345678`、`Passport No.: P1234567`
- **反例**：孤立工单号 `E12345678`（无护照上下文）

### A5. `network`（P0 增强）
- **子规则 1（HTTP/HTTPS URL）**：`https?:\/\/[^${urlStopChars}]+`（`i` 标志，中英文分别配置停用标点）
- **子规则 2（IPv4）**：`/(?<![\dvV.])(?:\d{1,3}\.){3}\d{1,3}(?!\.\d|\d)/g`
  - **校验器**：`isValidIpv4`（4 段 `0..255` 且拒绝前导零如 `01`）+ 前 10 字符拒绝 `ver` / `version` / `v` 前缀，避免误杀软件版本号 `v1.2.3.4`。
- **子规则 3（IPv6，P0 新增）**：`/(?<![0-9A-Za-z:])(?:[0-9a-fA-F]{0,4}:){2,7}[0-9a-fA-F]{0,4}(?:\.\d{1,3}\.\d{1,3}\.\d{1,3})?(?![0-9A-Za-z:])/g`
  - **校验器 `isValidIpv6`**：
    1. 拒绝 6 段 2 位冒号分隔的 MAC 地址（移交子规则 4 处理）；
    2. 拒绝 `HH:MM:SS`（3 段全为 `00..59` 十进制且含 `:` 无 `::` 时视为时间）；
    3. 最多允许 1 个 `::`；各 hex 段满足 `/^[0-9a-fA-F]{1,4}$/`；若尾部为 IPv4 则校验 `isValidIpv4` 且按 2 段计算；
    4. 无 `::` 时总段数必须等于 `8`；有 `::` 时总段数 `<= 7`，且为避免误杀短字符串（如 `a:b:`），要求至少包含 2 个非空 hex 段或存在长度 `>= 3` 的 hex 段（如 `fe80::1`、规则上下文窗口外的压缩地址）。
- **子规则 4（MAC 地址，P0 新增）**：`/(?<![0-9A-Fa-f:-])(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}(?![0-9A-Fa-f:-])/g`
  - **校验器 `isValidMacAddress`**：要求 6 段两两之间的分隔符必须一致（全 `:` 或全 `-`），拒绝混用。
- **归一化**：`network:${original.trim().toLowerCase()}`

### A6. `secret`（P0 增强）
- **子规则 1（PEM / OpenSSH / PGP 私钥块，`strong_rule`）**：
  - 正则：`/-----BEGIN\s+(?:RSA\s+|EC\s+|DSA\s+|OPENSSH\s+|PGP\s+|ENCRYPTED\s+)?PRIVATE\s+KEY-----[\s\S]{16,4096}?-----END\s+(?:RSA\s+|EC\s+|DSA\s+|OPENSSH\s+|PGP\s+|ENCRYPTED\s+)?PRIVATE\s+KEY-----/g`
- **子规则 2（数据库连接串，`strong_rule`）**：
  - 正则：`/\b(?:jdbc:(?:mysql|postgresql|postgres|sqlserver|oracle:thin|mariadb|clickhouse):[^\s"'<>]+|(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|mssql):\/\/[^\s"'<>]+)\b/gi`
  - **校验器**：须包含 `@`（含凭据用户信息）或以 `jdbc:` 开头，避免误杀纯文档里的无密码示例链接。
- **子规则 3（云厂商与 AI 平台高熵 API Key / JWT，`strong_rule`）**：
  - 覆盖：OpenAI (`sk-(?:proj-|svcacct-|admin-|live-|test-)?[A-Za-z0-9_-]{20,}`)、Anthropic (`sk-ant-(?:api\d{2}-)?[A-Za-z0-9_-]{20,}`)、Google/Gemini (`AIza[0-9A-Za-z_-]{35}`)、Stripe (`(?:sk|pk|rk)_(?:live|test)_[0-9A-Za-z]{24,}`)、GitHub (`gh[pousr]_[A-Za-z0-9]{30,}` / `github_pat_[A-Za-z0-9_]{30,}`)、AWS (`(?:AKIA|ASIA)[0-9A-Z]{16}`)、阿里云 (`LTAI[A-Za-z0-9]{12,24}`)、腾讯云 (`AKID[A-Za-z0-9]{20,40}`)、Slack (`xox[baprs]-[0-9A-Za-z-]{10,}`)、HuggingFace (`hf_[A-Za-z0-9]{20,}`)、Groq (`gsk_[A-Za-z0-9]{20,}`)、JWT (`eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}`)。
- **子规则 4（HTTP Basic Auth Header，`rule`）**：
  - 正则：`/\bBasic\s+([A-Za-z0-9+/]{12,}={0,2})(?![A-Za-z0-9+/=])/g`（`captureGroup: 1`）
- **子规则 5（Bearer / 键值型凭证，`rule`）**：
  - 正则：`/(?:Bearer\s+|(?:api[_-]?key|access[_-]?key[_-]?secret|secret[_-]?key|client[_-]?secret|secret|token|password|passwd)\s*[:=]\s*["']?)([A-Za-z0-9._\-!@#$%^&*]{12,})/gi`（`captureGroup: 1`）
- **子规则 6（规则包扩展规则）**：中文包注入中文关键词前置规则（`密钥/密码/口令/令牌` + 8 位以上值）。

### A7. `vin`（P0 新增）
- **子规则 1（ISO 3779 强校验，`strong_rule`）**：
  - 正则：`/(?<![0-9A-Za-z])[A-HJ-NPR-Z0-9]{17}(?![0-9A-Za-z])/gi`
  - **校验器 `isValidVin`**：
    1. 转大写后必须满足 `/^[A-HJ-NPR-Z0-9]{17}$/`（排除 `I`/`O`/`Q`），且同时包含至少 1 个字母和至少 4 个数字（排除 17 位纯数字与纯英文单词）；
    2. 按 ISO 3779 映射表（`A=1..H=8, J=1..N=5, P=7, R=9, S=2..Z=9`）与权重 `[8,7,6,5,4,3,2,10,0,9,8,7,6,5,4,3,2]` 加权求和；
    3. `rem = sum % 11`，第 9 位（索引 8）必须等于 `rem === 10 ? 'X' : String(rem)`。
- **子规则 2（无校验位欧洲/非北美 VIN 兜底，`rule`）**：
  - 同正则，要求满足至少 1 字母 + 4 数字，且在上下文关键词（中文 `/车架号|车辆识别代?码|VIN/i`，英文 `/\b(?:VIN|Vehicle\s+ID(?:entification)?)\b/i`）`±24` 窗口内。
- **归一化**：`vin:${original.trim().toUpperCase()}`

### A8. `swift_bic`（P0 新增）
- **正则**：`/\b[A-Z]{4}[A-Z]{2}[A-Z2-9][A-NP-Z0-9](?:[A-Z0-9]{3})?\b/g`
- **上下文守卫**：中文 `/SWIFT|BIC|银行代码|电汇/i`，英文 `/\b(?:SWIFT|BIC|Bank\s+Code)\b/i`（窗口 `28`）
- **校验器 `isValidSwiftBic`**：8 位或 11 位全大写，第 5–6 位国家码必须存在于完整的 `ISO_3166_ALPHA2` 官方国家码集合中。
- **归一化**：`swift_bic:${original.trim().toUpperCase()}`

### A9. `dob`（P1 新增，默认开启）
- **级别**：`strong_rule`（确保与通用 `date` 重叠时优先归类为 `[生日N]` / `[DOB_N]`）
- **匹配机制**：使用各规则包传入的语言敏感前缀捕获正则（`captureGroup: 1`），配合 `isPlausibleDate` 校验日期合法性（年份 `1900..2099`、合法月份 `1..12`、真实日历天数含闰年校验）。
- **中文模式**：`/(?:出生日期|出生年月|生日|生于|DOB)\s*[:：]?\s*(\d{4}[-/.年]\d{1,2}(?:[-/.月]\d{1,2}日?|月)?|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})/gi`
- **英文模式**：`/\b(?:DOB|Date\s+of\s+Birth|Birth\s*date|Born(?:\s+on)?)\s*[:：]?\s*((?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[\/-]\d{1,2}[\/-]\d{4}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4}))/gi`

### A10. `date`（P1 新增，默认关闭）
- **级别**：`rule`
- **校验器 `isPlausibleDate`**：同上，拒绝 `2025-13-45` 或 `1850-01-01` 等非法/越界日期。
- **中文模式**：`/(?<!\d)(?:\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?|\d{4}年\d{1,2}月)(?!\d)/g`
- **英文模式**：`/\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4})\b/g`

### A11. `crypto`（P1 新增，默认关闭）
- **子规则 1（BTC Bech32 / Taproot，`strong_rule`）**：
  - 正则：`/\bbc1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{11,87}\b/g`
  - **校验器 `isValidBech32Btc`**：完整实现 BIP-173（Witness v0，polymod 常数 `1`，程序长度 20 或 32 字节）与 BIP-350（Witness v1..16，polymod 常数 `0x2bc830a3`，程序长度 2..40 字节）校验和验证。
- **子规则 2（BTC Base58 / ETH `0x...` / TRON `T...`，`rule`）**：
  - 正则：`/\b(?:[13][a-km-zA-HJ-NP-Z1-9]{25,34}|0x[a-fA-F0-9]{40}|T[A-Za-z1-9]{33})\b/g`
  - **上下文守卫**：中文 `/比特币|以太坊|钱包|区块链|USDT|BTC|ETH|TRC20|ERC20|crypto|wallet/i`，英文 `/\b(?:bitcoin|btc|ethereum|eth|usdt|trc20|erc20|wallet|crypto|address)\b/i`（窗口 `32`），避免误杀 Git commit/Hex 哈希。

### A12. `amount`
- **默认关闭**；中文正则覆盖 `¥/￥/$€£` 及 `元/万元/亿元/人民币元/美元/欧元/英镑`（无尾 `\b`，兼容中文标点紧邻）及 `CNY/RMB/USD/EUR/GBP\b`；英文正则覆盖 `$/€/£` 及 `USD/EUR/GBP/CAD/AUD/CHF`。

---

## 4. Part B：中文发行版「隐墨」(`@docveil/pack-zh`) 完整规则规范（共 37 项）

`pack-zh` 划分为 4 个分组，总计 **37** 个内置类别：
- **分组 A（`semantic`）**：语义实体（3 项）
- **分组 B（`universal`）**：通用与网络/凭证标识（12 项，即 Part A）
- **分组 C（`china`）**：中国大陆及港澳台基础规则（12 项）
- **分组 D（`china_business`）**：司法、票据、企业金融与知产编号（10 项）

### 4.1 分组 A & B 补充说明（中文专属部分）
- **`organization`**：除 CLUENER2020 NER 外，保留英文企业后缀正则兜底 `/\b[A-Z][A-Za-z0-9&.,' -]{1,40}[ \t]+(?:Inc\.|LLC|Ltd\.|Corp\.|Limited|Co\.,?[ \t]*Ltd\.)(?=\s|$|[，。；：！？、,.)\]）])/g`。
- **`network`**：中文停用标点 `urlStopChars` 包含 `，。；：！？、（）【】`。
- **`address`**：中文街道/门牌/楼栋正则（长度 `>= 7`）+ NER，后置过滤孤立省市简称。
- **`secret`**：注入中文 `extraRules`：`/(?:密钥|密码|口令|令牌|AccessKeySecret)\s*[:：=]\s*["']?([A-Za-z0-9._\-!@#$%^&*]{8,})/g`（`captureGroup: 1`）。

### 4.2 分组 C：中国大陆及港澳台基础规则（12 项）

| # | 规则 ID | 中文名 | 代号前缀 | 默认开 | 来源 | 匹配方式与校验规则 |
| :-: | :--- | :--- | :--- | :-: | :--- | :--- |
| C1 | `cn_mobile` | 大陆手机号 | `手机` | 是 | `rule` | `/(?<!\d)(?:\+?86[\s-]?)?1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g`；`strongSampling: true`，`textOnlyInSpreadsheet: true` |
| C2 | `cn_id_card` | 中国身份证号 | `身份证` | 是 | `strong_rule` + `rule` | 18 位严格执行 **GB 11643-1999** 权重 `[7,9,10,5,8,4,2,1,6,3,7,9,10,5,8,4,2]` 模 11 校验位与出生日期校验（同时涵盖 18 位港澳台居民居住证 `81/82/83` 及 18 位驾驶证号）；15 位需上下文 `身份证\|证件号\|ID\s*card`（窗口 20） |
| C3 | `cn_hk_tw_id` | 港澳台身份证件 | `港澳台证` | 是 | `strong_rule` + `rule` | **P0 新增**，详见下文 4.2.1 |
| C4 | `cn_special_id` | 军官证与驾驶证档案号 | `特殊证件` | 是 | `rule` | **P0 新增**，详见下文 4.2.2 |
| C5 | `cn_uscc` | 统一社会信用代码 | `信用代码` | 是 | `strong_rule` | `/(?<![0-9A-Za-z])[0-9A-HJ-NPQRTUWXY]{18}(?![0-9A-Za-z])/g`，**GB 32100-2015** 31 进制模 31 校验位；`strongSampling: true` |
| C6 | `wechat` | 微信号 | `微信` | 是 | `rule` | `/(?:微信(?:号)?\|VX\|WeChat\|wx)\s*[:：]?\s*([A-Za-z][A-Za-z0-9_-]{5,19})/gi`（`captureGroup: 1`） |
| C7 | `qq` | QQ 号 | `QQ` | 是 | `rule` | `/(?:QQ(?:号)?\|企鹅号)\s*[:：]?\s*([1-9]\d{4,10})(?!\d)/gi`（`captureGroup: 1`） |
| C8 | `cn_social_pay` | 支付宝与新媒体账号 | `社交账号` | 是 | `rule` | **P1 新增**，详见下文 4.2.3 |
| C9 | `cn_plate` | 中国车牌号 | `车牌` | 是 | `rule` | 31 省简称 + `[A-Z][·•\s]?[A-HJ-NP-Z0-9]{4,5}[A-HJ-NP-Z0-9挂学警港澳]` |
| C10 | `cn_landline` | 中国固定电话 | `固话` | 否 | `rule` | `/(?<!\d)0\d{2,3}[-\s]\d{7,8}(?:-\d{1,5})?(?!\d)/g` |
| C11 | `cn_postcode` | 中国邮政编码 | `邮编` | 否 | `rule` | `/(?<!\d)\d{6}(?!\d)/g` + 上下文 `/邮编\|邮政编码\|postcode\|zip/i`（窗口 20） |
| C12 | `cn_ethnicity` | 民族 | `民族` | 否 | `rule` (AC) | 56 个法定民族全称词典 `AhoCorasick` |

#### 4.2.1 `cn_hk_tw_id`（P0 新增）
- **子规则 1（香港居民身份证 HKID，`strong_rule`）**：
  - 正则：`/(?<![0-9A-Za-z])[A-Z]{1,2}\d{6}(?:\([0-9A]\)|[0-9A])(?![0-9A-Za-z])/g`
  - **上下文守卫**：`/香港身份证|HKID|Hong\s*Kong\s*ID/i`（窗口 24）
  - **校验器 `isValidHkId`**：剥离括号，1 位字母前补空格（计为 `36`），`A..Z` 计 `10..35`，权重 `[9,8,7,6,5,4,3,2]`，求和模 11 取补（`0->'0'`, `1->'A'`, 其余 `11-rem`）与末位校验码比对。
- **子规则 2（港澳居民来往内地通行证 / 回乡证，`rule`）**：
  - 正则：`/(?<![0-9A-Za-z])[HM]\d{8}(?:\d{2})?(?![0-9A-Za-z])/g`
  - **上下文守卫**：`/回乡证|港澳居民来往内地通行证|港澳通行证|通行证/i`（窗口 24）
- **子规则 3（内地往来港澳通行证，`rule`）**：
  - 正则：`/(?<![0-9A-Za-z])[CW]\d{8}(?![0-9A-Za-z])/g`
  - **上下文守卫**：`/往来港澳通行证|港澳通行证|通行证/i`（窗口 24）
- **子规则 4（台湾居民来往大陆通行证 / 台胞证，`rule`）**：
  - 正则：`/(?<![0-9A-Za-z])(?:\d{8}(?:\d{2})?|L\d{8})(?![0-9A-Za-z])/g`
  - **上下文守卫**：`/台胞证|台湾居民来往大陆通行证|台湾通行证|大陆通行证/i`（窗口 24）
- **归一化**：`cn_hk_tw_id:${original.replace(/[\s()-]/g, '').toUpperCase()}`

#### 4.2.2 `cn_special_id`（P0 新增）
- **子规则 1（军官证 / 士兵证 / 武警警官证，带“字第…号”，`rule`）**：
  - 正则：`/(?:[\u4e00-\u9fff]{1,6}字第\s*\d{6,10}\s*号)/g`
- **子规则 2（军官证/士兵证上下文纯数字或字母编号，`rule`）**：
  - 正则：`/(?:军官证|士兵证|文职干部证|警官证)(?:号|号码)?\s*[:：]?\s*([A-Za-z0-9\u4e00-\u9fff-]{6,18})/g`（`captureGroup: 1`）
- **子规则 3（机动车驾驶证档案编号，`rule`）**：
  - 正则：`/(?:驾驶证档案编号|档案编号|驾驶证号)\s*[:：]?\s*(\d{12})(?!\d)/g`（`captureGroup: 1`；注：18 位驾驶证号与身份证号同码，由更高优先级的 `cn_id_card` `strong_rule` 捕获）

#### 4.2.3 `cn_social_pay`（P1 新增）
- **子规则 1（支付宝账号）**：`/(?:支付宝|Alipay)(?:\s*(?:账号|账户|ID))?\s*[:：]?\s*([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|1[3-9]\d{9}|2088\d{12})/gi`（`captureGroup: 1`）
- **子规则 2（新媒体/内容平台账号）**：`/(?:微博|抖音|小红书|B站|哔哩哔哩|快手)(?:号|账号|昵称|ID)?\s*[:：]?\s*([A-Za-z0-9_.\u4e00-\u9fff-]{2,24})/gi`（`captureGroup: 1`）

### 4.3 分组 D：司法、票据、企业金融与知产编号（10 项）

| # | 规则 ID | 中文名 | 代号前缀 | 默认开 | 来源 | `strongSampling` | 正例与防误报说明 |
| :-: | :--- | :--- | :--- | :-: | :--- | :-: | :--- |
| D1 | `cn_case_no` | 司法案号 | `案号` | 是 | `strong_rule` | 是 | `（2025）京0105民初1234号`；不匹配普通文件编号 |
| D2 | `cn_doc_no` | 公文发文字号 | `文号` | 是 | `rule` | 否 | `国发〔2025〕1号`、`沪人社规〔2024〕12号`；排除司法案号 |
| D3 | `cn_invoice` | 发票代码与号码 | `发票` | 是 | `rule` | 否 | 20 位数电票、`10/12` 位发票代码、`8` 位发票号码（需发票上下文） |
| D4 | `cn_contract_no` | 合同与业务编号 | `编号` | 是 | `rule` | 否 | `合同编号：HT-2026-001`；要求标签上下文且值至少含 3 位数字 |
| D5 | `cn_property_cert` | 不动产权证书号 | `产权证` | 是 | `strong_rule` + `rule` | 否 | `粤（2024）深圳市不动产权第0012345号`、房产证号上下文 |
| D6 | `cn_biz_reg` | 工商与组织机构代码 | `企编` | 否 | `strong_rule` | 否 | 9 位组织机构代码（GB 11714）、15 位工商注册号（Mod 11,10） |
| D7 | `cn_bank_license` | 银行联行号与开户许可 | `银编` | 否 | `rule` | 否 | 12 位 CNAPS 联行号、`J\d{13}` 开户许可证核准号（需上下文） |
| D8 | `cn_social_fund` | 社保与公积金账号 | `社公号` | 否 | `rule` | 否 | 社保卡/登记号、住房公积金账号（需上下文） |
| D9 | `cn_medical_no` | 病历与就诊号 | `病历号` | 否 | `rule` | 否 | 病历/住院/门诊/就诊/医保卡号（需上下文） |
| D10 | `cn_ip_no` | 知识产权编号 | `知产号` | 否 | `strong_rule` + `rule` | 否 | 中国专利号（CNIPA 校验位）、`YYYYSR` 软著、`国作登字`、商标号 |

#### 关键规则精确定义（D1–D10）：
- **D1 `cn_case_no`**：
  - 正则：`/[（(]\d{4}[）)][\u4e00-\u9fff]{1,6}(?:\d{0,4}|[\u4e00-\u9fff]{0,4})[民刑行执赔知破委仲调管认财督保诉再终初核抗申监特恢异]{1,3}\d{1,8}号/g`
  - 由于来源为 `strong_rule`（优先级 3），与 `cn_doc_no`（优先级 2）重叠时必然优先判定为 `cn_case_no`。
- **D2 `cn_doc_no`**：
  - 正则：`/[\u4e00-\u9fffA-Za-z]{2,12}[〔\[（(](?:19|20)\d{2}[〕\]）)]\d{1,6}号/g`，配合 `trimMatch`（`trimCnDocNoLeadingPrefix`）自动剥离句首介词/连词（`根据/按照/依据/参照/及/与` 等，确保括号前保留至少 2 个机构代字）。
  - **校验器**：排除内部含典型法院案由双字组合（`民初/民终/民再/刑初/行初/执恢/知民初/财保` 等，避免误杀 `发改办财金`、`银保监复`、`京市监罚字`、`粤财税函`）的司法案号；排除纯描述性字样（要求含中括号/六角括号 `〔〕`/`[]`，或含常见公文机关代字 `发/办/字/函/规/财/税/银/保/监/批/复/通/告/令/呈/报/请` 之一，避免误杀 `"公司(2025)第1号"` 等非文号）。
- **D3 `cn_invoice`**：
  - 子规则 1（20 位数电发票号码）：`/(?:数电票号|全电发票号|发票号码|电子发票号)\s*[:：]?\s*(\d{20})(?!\d)/g`（`captureGroup: 1`）
  - 子规则 2（10/12 位发票代码或 8 位发票号码）：`/(?:发票代码|发票号码|发票号)\s*[:：]?\s*(\d{8}|\d{10}|\d{12})(?!\d)/g`（`captureGroup: 1`）
- **D4 `cn_contract_no`**：
  - 正则：`/(?:合同编号|合同号|协议编号|协议号|订单编号|订单号|客户编号|客户号|保单号|保单编号|项目编号)\s*[:：]?\s*([A-Za-z0-9][A-Za-z0-9_-]{3,31})(?![A-Za-z0-9_-])/g`（`captureGroup: 1`）
  - **校验器**：匹配值必须包含至少 3 个数字字符（`/\d/g` 数量 `>= 3`），防止将“合同编号：待定/另行约定/详见附件”误识为编号。
- **D5 `cn_property_cert`**：
  - 子规则 1（全国统一不动产权证书号，`strong_rule`）：`/[\u4e00-\u9fff]{1,2}[（(]\d{4}[）)][\u4e00-\u9fff]{2,12}不动产(?:权|证明)第\s*\d{6,10}\s*号/g`
  - 子规则 2（旧版房产证/不动产权证上下文，`rule`）：`/(?:不动产权证号|产权证号|房产证号|房屋所有权证号)\s*[:：]?\s*([A-Za-z0-9\u4e00-\u9fff（）()-]{6,32})/g`（`captureGroup: 1`，要求至少含 4 个数字）。
- **D6 `cn_biz_reg`**：
  - 子规则 1（9 位组织机构代码，`strong_rule`）：`/(?<![0-9A-Za-z])[0-9A-HJ-NP-RT-UW-Y]{8}-[0-9X](?![0-9A-Za-z])/g` + 上下文 `/组织机构代码|机构代码/i`（窗口 24）+ `isValidCnOrgCode`（**GB 11714-1997**，权重 `[3,7,9,10,5,8,4,2]`，`C9 = 11 - (sum % 11)`，`10->'X'`, `11->'0'`）。
  - 子规则 2（15 位工商注册号，`strong_rule`）：`/(?<!\d)\d{15}(?!\d)/g` + 上下文 `/工商注册号|营业执照(?:注册)?号|注册号/i`（窗口 24）+ `isValidCnBizRegNo`（**ISO 7064 Mod 11, 10** 递推校验）。
- **D7 `cn_bank_license`**：
  - 子规则 1（12 位 CNAPS 联行号）：`/(?:联行号|清算行号|银联号|CNAPS)\s*[:：]?\s*(\d{12})(?!\d)/gi`（`captureGroup: 1`）
  - 子规则 2（开户许可证核准号）：`/(?:开户许可证(?:核准)?号|核准号)\s*[:：]?\s*(J\d{13})(?!\d)/gi`（`captureGroup: 1`）
- **D8 `cn_social_fund`**：
  - 正则：`/(?:社保卡号|社会保障卡号|社保登记号|社保号|住房公积金账号|公积金账号|公积金账户)\s*[:：]?\s*([A-Za-z0-9]{6,22})(?![A-Za-z0-9])/g`（`captureGroup: 1`，要求至少含 6 位数字）。
- **D9 `cn_medical_no`**：
  - 正则：`/(?:病历号|病例号|住院号|门诊号|就诊号|体检号|医保卡号|医疗保险号)\s*[:：]?\s*([A-Za-z0-9_-]{4,24})(?![A-Za-z0-9_-])/g`（`captureGroup: 1`，要求至少含 3 位数字）。
- **D10 `cn_ip_no`**：
  - 子规则 1（中国专利号/申请号，`strong_rule`）：`/(?<![0-9A-Za-z])(?:ZL)?(?:20\d{2}|19\d{2}|[89]\d)[12389]\d{7}(?:\.[\dX])(?![0-9A-Za-z])/gi` + `isValidCnPatentNo`（13 位新式专利号前 12 位加权 `[2,3,4,5,6,7,8,9,2,3,4,5]` 模 11 取余，`10->'X'`；9 位旧式专利号加权 `[2..9]` 模 11）。
  - 子规则 2（软件著作权登记号，`strong_rule`）：`/\b(?:19|20)\d{2}SR\d{5,8}\b/g`
  - 子规则 3（作品著作权登记号，`strong_rule`）：`/国作登字[-—]\d{4}[-—][A-Z][-—]\d{5,10}/g`
  - 子规则 4（商标注册号，`rule`）：`/(?:商标注册号|商标号|软著证书号)\s*[:：]?\s*([A-Za-z0-9-]{6,20})/g`（`captureGroup: 1`，要求至少含 5 位数字）。

---

## 5. Part C：英文发行版「DocVeil」(`@docveil/pack-en`) 完整规则规范（共 29 项）

`pack-en` 划分为 4 个分组，总计 **29** 个内置类别（全程纯英文元数据）：
- **Group A (`semantic`)**：Semantic Entities (3 项)
- **Group B (`universal`)**：Universal & Secrets (12 项，即 Part A)
- **Group C (`international`)**：Regional IDs & Banking — US, UK, EU, CA, AU, SG (12 项)
- **Group D (`healthcare`)**：Healthcare & Clinical — HIPAA / PHI (2 项，默认关闭，支持医疗场景整组一键开启)

### 5.1 Group A 增强：`organization`（P0 增强）
- 在 `Wismut/nym-pii-multilingual-small` NER 基础上，补充高精度的英文法人实体后缀正则兜底：
  - 后缀覆盖：`Inc\.?`, `LLC`, `L\.L\.C\.`, `Ltd\.?`, `Limited`, `Corp\.?`, `Corporation`, `Co\.,?\s*Ltd\.?`, `LLP`, `PLC`, `GmbH`, `Pty\s+Ltd\.?`, `S\.A\.S\.?`, `B\.V\.`, `N\.V\.`
  - 词首严格要求以大写字母开头，最多允许 5 个 Title-Case（词内禁止逗号，防止吞并逗号分隔的公司列表） / `&` / 常见机构连接词（`of`, `for`, `and`, `the`, `&`, `in`, `on`, `at`），防止跨长句吞并。
  - **前缀修剪 `trimMatch`**：剥离句首冠词或介词前缀（`The `, `At `, `In `, `By `, `From `, `With `, `For `, `To `, `On `, `As `, `Of `，且仅当后方仍保留至少 2 个词时才修剪）。
  - **正例**：`Acme Robotics Inc.`、`Acme Global LLC`、`Northwind Trading Co., Ltd.`
  - **反例**：`We joined the team yesterday.`、`incorporated into the agreement`

### 5.2 Group C：Regional IDs & Banking（12 项）

| # | 规则 ID | 英文名 | 代号前缀 | 默认开 | 来源 | `strongSampling` | 覆盖范围与校验摘要 |
| :-: | :--- | :--- | :--- | :-: | :--- | :-: | :--- |
| E1 | `intl_phone` | Phone Number | `PHONE_` | 是 | `rule` | 否 | **P0 增强**：E.164 (`+...` 8–15 位含 `+1 (415) 555-0199` / `+33 1 42 68 55 00`) + 带括号 `(xxx) xxx-xxxx` + **无括号 NANP `xxx-xxx-xxxx`/`xxx.xxx.xxxx`** (`isValidNanpPhone`) + **UK 本地 `07xxx`/`01xxx`/`02x`**（需上下文） |
| E2 | `us_ssn` | US SSN / ITIN | `SSN_` | 是 | `rule` | 是 | `XXX-XX-XXXX`（区号/组号/序号校验，ITIN `9xx` 组段校验）+ 9 位无连字符上下文 |
| E3 | `uk_id` | UK NINO & NHS | `UK_ID_` | 是 | `strong_rule` | 是 | **P0 新增**：UK National Insurance Number (HMRC 禁字校验) + UK NHS 10 位（Mod-11 校验，需上下文） |
| E4 | `ca_sin` | Canada SIN | `CA_SIN_` | 是 | `strong_rule` | 是 | **P0 新增**：9 位加拿大社保号（Luhn 校验 + 首位非 `0`/`8`，需上下文） |
| E5 | `au_id` | Australia TFN / ABN / ACN | `AU_ID_` | 是 | `strong_rule` | 否 | **P0 新增**：AU TFN (8/9 位 Mod-11)、AU ABN (11 位 Mod-89)、AU ACN (9 位 Mod-10)，均需上下文 |
| E6 | `eu_national_id` | EU National IDs (DE/ES/IT/PL) | `EU_ID_` | 是 | `strong_rule` | 是 | **P0 新增**：DE Steuer-IdNr (ISO 7064 Mod 11,10)、ES NIF/NIE (Mod-23)、IT Codice Fiscale (Mod-26 奇偶表)、PL PESEL (出生日期+加权校验) |
| E7 | `sg_nric` | Singapore NRIC / FIN | `SG_ID_` | 是 | `strong_rule` | 是 | **P0 新增**：`[STFGM]\d{7}[A-Z]`，Mod-11 查表校验，需上下文 |
| E8 | `driver_license` | Driver's License | `DL_` | 是 | `rule` | 否 | **P0 新增**：US/CA/国际驾照上下文捕获 + UK DVLA 16 位字母数字驾照格式 |
| E9 | `iban` | IBAN | `IBAN_` | 是 | `strong_rule` | 是 | 38 国长度表 + **ISO 7064 MOD-97** 校验 |
| E10 | `bank_routing` | Bank Routing & Account | `BANK_ACCT_` | 是 | `strong_rule` + `rule` | 否 | **P0 新增**：US ABA Routing 9 位（Fed 3-7-1 校验，需上下文）、UK Sort Code `XX-XX-XX`（上下文）、本地银行账号（上下文） |
| E11 | `tax_id` | US EIN & EU/UK/CH/NO VAT | `TAX_ID_` | 否 | `rule` | 否 | **P1 增强**：US EIN（校验 IRS 合法 2 位前缀）+ 扩展至 EU-27 + `GB` + `CHE` + `NO` 严格 VAT 格式与校验 |
| E12 | `postal_code` | Postal / ZIP Code | `POSTAL_` | 否 | `rule` | 否 | **P1 新增**：US ZIP+4 (`\d{5}-\d{4}` 上下文)、US 5 位 ZIP（强上下文）、UK Postcode（Royal Mail 上下文）、CA Postal Code（严格排除 `DFIOQUWZ` 字符集+上下文） |

#### 各欧美证件校验数学规范：
- **UK NINO (`isValidUkNino`)**：`^[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z]\d{6}[A-D]?$`，且前两位禁止为 `BG`、`GB`、`NK`、`KN`、`TN`、`NT`、`ZZ`（默认无后缀或有 `A-D` 后缀均可；无上下文时要求至少含分隔符或后缀，如 `JY 12 34 56 C`）。
- **UK NHS (`isValidUkNhs`)**：10 位数字，权重 `[10,9,8,7,6,5,4,3,2]`，`r = sum % 11`，`check = 11 - r`（`11 -> 0`，`10 -> 非法`），`check === d[9]`，拒绝全同数字。
- **CA SIN (`isValidCaSin`)**：9 位数字，首位不为 `0` 或 `8`，通过 Luhn 校验；需 `SIN | Social Insurance` 上下文。
- **AU TFN / ABN / ACN**：
  - TFN：8 位权重 `[10,7,8,4,6,3,5,1]` 或 9 位权重 `[1,4,3,7,5,8,6,9,10]`，求和 `% 11 === 0`。
  - ABN：11 位，`(d[0] - 1) * 10 + Σ(d[i] * w[i])`（`w = [10,1,3,5,7,9,11,13,15,17,19]`）`% 89 === 0`。
  - ACN：9 位，权重 `[8,7,6,5,4,3,2,1]`，`(10 - (sum % 10)) % 10 === d[8]`。
- **DE Steuer-IdNr (`isValidDeTaxId`)**：11 位，首位 `!= 0`，前 10 位满足德国税号频次规则（1 个数字重复 2 次或 3 次，其余不同），后按 ISO 7064 Mod 11, 10 计算第 11 位校验码。
- **ES NIF / NIE (`isValidEsNifNie`)**：8 位数字+校验字母，或 `[XYZ]`（映射 `0/1/2`）+7 位数字+校验字母；整体数值 `% 23` 查表 `'TRWAGMYFPDXBNJZSQVHLCKE'`。
- **IT Codice Fiscale (`isValidItFiscalCode`)**：`^[A-Z]{6}\d{2}[ABCDEHLMPRST]\d{2}[A-Z]\d{3}[A-Z]$`，第 16 位按意大利官方奇偶位查表和 `% 26` 转 `A..Z` 校验（可直接无上下文识别）。
- **PL PESEL (`isValidPlPesel`)**：11 位，校验前 6 位编码的出生年月日（含 1800–2299 年份月份偏移），权重 `[1,3,7,9,1,3,7,9,1,3]`，`(10 - (sum % 10)) % 10 === d[10]`。
- **SG NRIC / FIN (`isValidSgNricFin`)**：`^[STFGM]\d{7}[A-Z]$`，权重 `[2,7,6,5,4,3,2]`，偏移量（`T/G: +4`，`M: +3`），模 11 分别查表 `ST: JZIHGFEDCBA`、`FG: XWUTRQPNMLK`、`M: XWUTRQPNJLK`。
- **US ABA Routing (`isValidUsAbaRouting`)**：9 位数字，前两位必须在合法 Fed 范围（`00..12`、`21..32`、`61..72`、`80`），且 `(3*(d0+d3+d6) + 7*(d1+d4+d7) + (d2+d5+d8)) % 10 === 0`。
- **US EIN (`isValidUsEin`)**：`^\d{2}-\d{7}$`，前 2 位必须属于 IRS 合法分配前缀集。

### 5.3 Group D：Healthcare & Clinical / HIPAA PHI（2 项，默认关闭）

| # | 规则 ID | 英文名 | 代号前缀 | 默认开 | 来源 | 匹配方式与校验规则 |
| :-: | :--- | :--- | :--- | :-: | :--- | :--- |
| H1 | `medical_id` | Medical & Health ID | `MED_ID_` | 否 | `strong_rule` + `rule` | **P1 新增**：US NPI (10 位 `80840`+Luhn)、US DEA (9 位校验)、US MBI (`[1-9][AC-HJKMNP-RT-Y]...` 11 位)、MRN / Patient ID / Health Plan Member ID（上下文捕获） |
| H2 | `icd10_code` | ICD-10 Diagnosis Code | `ICD10_` | 否 | `rule` | **P1 新增**：`/\b([A-TV-Z]\d{2}(?:\.[0-9A-Za-z]{1,4})?)\b/g` + 上下文 `/\b(?:ICD-?10(?:-CM)?|diagnosis(?:\s+code)?|dx)\b/i`（无小数点的 3 位码仅当上下文显式含 `ICD` 或 `diagnosis` 时命中） |

---

## 6. Part D：表格表头区（Header Region）语义推断词库

- **中文版（`ZH_HEADER_KEYWORD_RULES`）**：新增规则按**具体优先于泛化**原则排列（例如 `社保/公积金 -> cn_social_fund` 与 `病历/医保卡号 -> cn_medical_no` 优先于泛化的 `卡号 -> bank_card`；`钱包地址 -> crypto` 优先于泛化的 `地址 -> address`），覆盖 `cvv/安全码 -> card_security`、`车架号/vin -> vin`、`swift/bic -> swift_bic`、`出生日期/生日 -> dob`（保留 `入职日期/离职日期/签订日期/日期 -> custom + date_shift` 不变）、`案号 -> cn_case_no`、`文号 -> cn_doc_no`、`发票 -> cn_invoice`、`合同号/订单号/客户编号 -> cn_contract_no`、`不动产/房产证 -> cn_property_cert`、`港澳/台胞/回乡证 -> cn_hk_tw_id`、`军官证/驾驶证 -> cn_special_id`、`组织机构代码/工商注册号 -> cn_biz_reg`、`联行号/开户许可 -> cn_bank_license`、`社保/公积金 -> cn_social_fund`、`病历/住院/医保 -> cn_medical_no`、`专利/软著/著作权/商标 -> cn_ip_no`。
- **英文版（`EN_HEADER_KEYWORD_RULES`）**：同样按具体优先于泛化排列（`wallet address -> crypto` 优先于 `address`；`bank_card` 覆盖 `payment card`），涵盖 `cvv/expiry -> card_security`、`vin -> vin`、`swift/bic -> swift_bic`、`dob/date of birth/birthday -> dob`（保留 `hire_date/start_date/end_date/\bdate\b -> custom + date_shift` 不变）、`nino/nhs -> uk_id`、`sin/social insurance -> ca_sin`、`tfn/abn/acn -> au_id`、`pesel/codice fiscale/steuer -> eu_national_id`、`nric/fin -> sg_nric`、`driver license -> driver_license`、`routing/aba/sort code/bank account -> bank_routing`、`zip/postcode/postal code -> postal_code`、`mrn/npi/dea/mbi/medical record/patient id -> medical_id`、`icd-10/diagnosis code -> icd10_code`、`crypto/wallet -> crypto`。

---

## 7. Part E：本地 NER 标签互补映射与过滤边界

### 7.1 中文 NER (`uer/roberta-base-finetuned-cluener2020-chinese` 及扩展模型)
- **基础语义映射**：`NAME/PER/PERSON/SURNAME/GIVENNAME -> person`、`COMPANY/GOVERNMENT/ORG/ORGANIZATION/INSTITUTION -> organization`、`ADDRESS/STREET/STREET_ADDRESS/BUILDING/LOC -> address`。
- **互补 PII 标签映射**（兼容通过 `modelSource` 加载多语 PII 模型时保留对应标签）：`EMAIL/EMAIL_ADDRESS -> email`、`PHONE/PHONE_NUMBER/MOBILE -> cn_mobile`、`ID_CARD/CN_ID_CARD/GOVERNMENT_ID -> cn_id_card`、`CREDIT_CARD/CREDIT_DEBIT_CARD/BANK_CARD -> bank_card`、`CVV -> card_security`、`PASSPORT -> passport`、`URL/IP/IP_ADDRESS/IPV4/IPV6/MAC/MAC_ADDRESS -> network`、`API_KEY/PASSWORD/PIN/JWT/SECRET -> secret`、`SWIFT_BIC -> swift_bic`、`VIN -> vin`、`DATE_OF_BIRTH/DOB -> dob`、`DATE -> date`、`ZIP_CODE/POSTAL_CODE/POSTCODE -> cn_postcode`、`LICENSE_PLATE -> cn_plate`、`MEDICAL_RECORD_NUMBER/MRN -> cn_medical_no`、`WECHAT -> wechat`、`QQ -> qq`。
- **忽略标签**：`BOOK`、`GAME`、`MOVIE`、`POSITION`、`SCENE`、`SCENIC`、`O`、`[PAD]`。
- **后置守卫 (`filterChineseNerDetections`)**：`address` 过滤孤立省/市/区/县名（`isStandaloneCnAdminRegion`）；结构化类别执行轻量合法性守卫（`email` 含 `@`、`card_security` 为 3–4 位数字或 `MM/YY`、`bank_card >= 8` 位数字、`cn_mobile >= 7` 位数字、`cn_id_card >= 6` 位数字、`dob/date/cn_postcode/qq >= 1` 位数字、`network` 含 `.` 或 `:`、`swift_bic` 8/11 位字母数字、`passport/vin/cn_plate/cn_medical_no` 长度 `>= 4` 且含数字、`wechat >= 5` 字符、`secret >= 4` 字符）。

### 7.2 英文 NER (`Wismut/nym-pii-multilingual-small`)
`mapEnglishNerLabel` 将模型支持的 PII 标签全部互补映射至 `pack-en` 已有类别，并严格受 `enabledRules[category]` 控制：

| NER 模型标签 | 映射目标 `CategoryId` | 后置结构守卫 (`filterEnglishNerDetections`) |
| :--- | :--- | :--- |
| `PERSON`, `PER`, `NAME`, `FULL_NAME`, `FIRST_NAME`, `LAST_NAME`, `GIVEN_NAME`, `SURNAME` | `person` | 长度 `>= 2`（由 `SlidingWindowNerRunner` 保证） |
| `ORG`, `ORGANIZATION`, `ORGANISATION`, `COMPANY`, `COMPANY_NAME`, `INSTITUTION`, `EMPLOYER` | `organization` | 长度 `>= 2` |
| `ADDRESS`, `STREET`, `STREET_ADDRESS`, `STREET_NAME`, `SECONDARY_ADDRESS`, `BUILDING`, `BUILDING_NUMBER`, `MAILING_ADDRESS` | `address` | 过滤孤立纯数字与无门牌数字的纯城市/国家名词 |
| `EMAIL`, `EMAIL_ADDRESS` | `email` | 须包含 `@` |
| `PHONE`, `PHONE_NUMBER`, `MOBILE`, `FAX_NUMBER` | `intl_phone` | 至少包含 7 位数字 |
| `CREDIT_CARD`, `CREDIT_DEBIT_CARD`, `BANK_CARD` | `bank_card` | 至少包含 8 位数字 |
| `CVV` | `card_security` | 须为 3–4 位数字或 `MM/YY(YY)` |
| `IBAN` | `iban` | 长度 `>= 4` 且含至少 1 位数字 |
| `ACCOUNT_NUMBER`, `ROUTING_NUMBER` | `bank_routing` | 至少包含 4 位数字 |
| `SWIFT_BIC` | `swift_bic` | 8 或 11 位字母数字 |
| `SSN`, `US_SSN` | `us_ssn` | 至少包含 4 位数字 |
| `PASSPORT` | `passport` | 长度 `>= 4` 且含至少 1 位数字 |
| `DRIVERS_LICENSE` | `driver_license` | 长度 `>= 4` 且含至少 1 位数字 |
| `TAX_ID` | `tax_id` | 长度 `>= 4` 且含至少 1 位数字 |
| `GOVERNMENT_ID` | `eu_national_id` | 长度 `>= 4` 且含至少 1 位数字 |
| `MEDICAL_RECORD_NUMBER`, `MRN` | `medical_id` | 长度 `>= 4` 且含至少 1 位数字 |
| `DATE_OF_BIRTH`, `DOB` | `dob` | 含至少 1 位数字 |
| `DATE` | `date` | 含至少 1 位数字 |
| `ZIP`, `ZIPCODE`, `ZIP_CODE`, `POSTAL_CODE`, `POSTCODE` | `postal_code` | 含至少 1 位数字 |
| `URL`, `IP`, `IP_ADDRESS`, `IPV4`, `IPV6`, `MAC`, `MAC_ADDRESS` | `network` | 须包含 `.` 或 `:` |
| `API_KEY`, `PASSWORD`, `PIN`, `JWT`, `SECRET` | `secret` | 长度 `>= 4` |

- **仍显式忽略标签**：`O`、`[PAD]`、粗粒度地理名（`CITY`、`COUNTRY`、`STATE`、`PROVINCE`）及当前规则包未设独立类别开关的标签（`AGE`、`GENDER`、`TIME`、`USERNAME`、`CUSTOMER_ID`、`EMPLOYEE_ID`、`LICENSE_PLATE`）。

### 7.3 NER 词边界与子词对齐守卫 (`SlidingWindowNerRunner`)
- **拒绝孤立 WordPiece 续写子词**：当模型输出以 `##` 开头的子词（如 `##me`）且未与前序词元合并时，直接丢弃而不作为独立实体匹配，且不推进 `searchCursor`。
- **ASCII 词边界对齐**：当 NER 片段的首/尾字符为 ASCII 字母或数字 `[A-Za-z0-9]` 时，必须校验其在原文段落中不紧邻前后 `[A-Za-z0-9]` 字符；回退偏移定位（`resolveWordOffsets`）与显式 `start/end` 片段均须满足边界对齐，防止子词（如 `ac`）误匹配到英文单词内部导致半词截断（如 `"Contact"` → `"Cont[机构3]t"`）。
