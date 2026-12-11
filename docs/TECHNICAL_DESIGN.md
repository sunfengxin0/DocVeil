# DocVeil 技术方案设计（首版 MVP · 中英双语 / 海外优先部署）

本文对应 `docs/PRD.md` 首版 MVP（P0）需求，聚焦**纯浏览器本地运行**的中英双语文本、`.docx`、`.xlsx` 只读预览、脱敏导出与选择性还原实现，默认采用**海外 Cloudflare Pages + R2** 零后端部署架构。

---

## 一、技术栈选型与整体架构

### 1.1 前端与工程技术栈
| 层次 | 选型 | 说明 |
| :--- | :--- | :--- |
| **框架与构建** | **React 19 + TypeScript + Vite 8** | Vite 8 基于 Rolldown + Oxc 统一开发/构建管线，配合 `@vitejs/plugin-react` v6、原生 `?worker` 与 WASM 支持 |
| **UI 与样式** | **Tailwind CSS v4 + shadcn/ui** | 提供无障碍 Drawer（映射本）、Popover（原地改代号）、三态 Checkbox（半选态）与中英双语 i18n 文案切换 |
| **状态与 Worker 通信** | **Zustand + Comlink** | Zustand 管理文档态、审核态、映射本（`IndexedDB`）与规则配置（`localStorage`）持久化；Comlink 将 Worker RPC 封装为强类型 `async/await` |
| **本地 NER 推理** | **`onnxruntime-web` (WASM + SIMD)** | 配合 COOP/COEP 自动开启多线程；单套中英多语言 INT8 ONNX 模型 |
| **词典与匹配** | **Aho-Corasick + 强校验纯函数** | 覆盖白名单、自定义敏感词、56 民族名录与中英文分组正则/校验位算法 |
| **文档读写** | **`jszip` + 原生 `DOMParser` / `XMLSerializer`** | 零重型 Office 依赖，`.docx` / `.xlsx` 解析与无损 XML 回写共用底层 |
| **只读带格式预览** | **`docx-preview` + `@tanstack/react-virtual` + `papaparse` + `markdown-it`/`DOMPurify`** | 全 DOM 渲染，支持左栏划选手动标记与右栏点击联动定位 |
| **单元测试** | **Vitest** | 重点覆盖中英文校验算法、冲突消解、`.docx` 跨 Run 回写、`.xlsx` `sharedStrings` 拆分 |

### 1.2 架构总览
零后端 API，所有计算在浏览器端完成，核心耗时任务放进 **Web Worker** 避免阻塞 UI：

```text
┌────────────────────────────────────────────────────────────────────┐
│               UI 层 (React 19 + TypeScript + Vite 8)               │
│   脱敏工作台 (textarea / 只读预览 + 高亮审核) | 结果还原 | 规则配置 | 映射本 │
│   文档读写：JSZip + 原生 DOMParser/XMLSerializer (.docx 主线程异步处理) │
└──────────────────────────────────┬─────────────────────────────────┘
                                   │ Comlink (Web Worker RPC)
┌──────────────────────────────────▼─────────────────────────────────┐
│                         计算层 (Web Worker)                         │
│   1. 中英文规则引擎：通用 + 中国大陆 + 国际规则组 + AC 自动机         │
│   2. 本地多语言模型：onnxruntime-web (WASM) + INT8 中英日韩 NER 模型  │
│   3. 冲突消解与还原引擎：Span 合并 + 方案A预分配 + 选择性还原         │
│   4. 表格/纯文本处理：JSZip (.xlsx sharedStrings / CSV / 规则预检)   │
└──────────────────────────────────┬─────────────────────────────────┘
                                   │
┌──────────────────────────────────▼─────────────────────────────────┐
│                         本地存储层 (Browser)                        │
│   IndexedDB：映射本（含只增不减计数器，BroadcastChannel 跨标签同步）  │
│   localStorage：规则配置、白名单 / 自定义敏感词                        │
│   Cache Storage：版本化 INT8 ONNX 模型持久化缓存                     │
└────────────────────────────────────────────────────────────────────┘
```

---

## 二、中英双语敏感信息识别与代号分配引擎

### 2.1 三路混合识别
1. **即时规则层（< 10ms，模型未加载完即可用，按 3 个规则包可独立开关）**：
   - **通用规则包**：邮箱、银行卡（Luhn 校验）、国际护照（上下文）、网址/IP（排除版本号）、API Key / JWT / Secret、金额（支持 `¥`/`￥`/`$`/`€`/`£` 及中英文量词）。
   - **中国大陆规则包**：大陆手机号、18 位身份证（GB 11643 校验位 + 出生日期）、统一社会信用代码（GB 32100 校验位）、微信号（上下文）、QQ 号（上下文）、31 省车牌、固话、邮编、56 民族名录。
   - **国际 / 欧美规则包**：国际电话（E.164 / 北美格式）、美国 SSN / ITIN（区号合法性 + 上下文）、IBAN（国家长度 + ISO 7064 MOD-97 校验）、EIN / 欧盟 VAT（上下文）。
   - **词典层（Aho-Corasick 自动机）**：白名单、自定义敏感词库、民族名录一次扫描 $O(n)$ 完成。
2. **单套多语言本地语义模型层（ONNX Runtime Web）**：
   - **默认选型**：`CheezOne/pii-detector-chinese-japanese-korean-english-small`（Apache-2.0，基于 `mmBERT-small`，约 140M 参数，官方提供 INT8 ONNX）。
   - 单套模型同时覆盖**中文、英文（及日韩）混排**文本中的 `person`、`organization`、`address` 语义实体，无需做语种切分或维护两套模型。
   - **长文本与性能**：按段落做滑窗分块（每块 ≤ 500 token，带重叠区防截断），维护**块级结果缓存**——用户修改单段文字时仅对变更块重跑推理。
3. **冲突消解与同词归一化**：
   - 优先级：`手动标记 > 自定义敏感词 > 带校验码的强规则（身份证/银行卡/信用代码/IBAN） > 普通/上下文规则/名录 > 多语言 NER 模型`；同优先级保留更长区间；白名单剔除（手动标记除外）。
   - 全文同词联动时对邮箱、网址、微信号、IBAN 忽略大小写，对电话/银行卡/身份证/SSN 忽略空格与短横线做归一化比对。
4. **代号预分配与延迟落盘（方案 A）**：
   - 识别阶段读取当前 `IndexedDB` 映射本与计数器，在内存中为已存在原文复用旧代号、为新原文顺延生成草稿代号（前缀跟随当前 UI 语言，如 `[人名1]` 或 `[PERSON_1]`），确保审核区所见即所得；
   - 仅在用户点击「复制脱敏文本」或「导出脱敏文件」时，将本次生效中的新增映射批量落盘并推进计数器（示范文本不落盘）；
   - 通过 `BroadcastChannel` 同步多标签页变更，计数器遵循「删单条不回收、仅清空映射本重置」原则。

---

## 三、文档只读预览与无损回写方案

### 3.1 只读带格式预览（文件导入态）
文件导入后不再回填 `<textarea>`，而是渲染为**只读 DOM 预览**，以保证底层 XML/单元格坐标映射不失效，同时支持原生 DOM 划选手动标记与右栏点击联动滚动：
- **`.docx`**：采用 **`docx-preview`**（复用 `jszip`），在浏览器直接渲染段落、表格、字体、页眉/页脚与分页；为渲染段落绑定与底层 `<w:p>` 对应的锚点索引用于左右联动。
- **`.xlsx` / `.csv`**：复用 Worker 解析出的 Sheet 数据、`mergeCells`（`rowSpan`/`colSpan`）与表头信息（`.csv` 使用 `papaparse` 处理单元格内换行与引号转义），基于 `@tanstack/react-virtual` + 原生 `<table>` 渲染只读网格与 Sheet Tab；每个单元格绑定 `(sheet, row, col)` 坐标以支持精准滚动高亮。
- **`.md` / `.txt`**：`.md` 使用 `markdown-it` + `DOMPurify` 只读渲染，`.txt` 使用分段 `<pre>` 只读渲染。

### 3.2 `.docx` 解析与无损回写（脱敏导出 & 还原导出）
统一基于 **`jszip` + 浏览器原生 `DOMParser` / `XMLSerializer`** 直接操作 OOXML（由于 Web Worker 环境不提供原生 `DOMParser`，`.docx` 解析与回写直接在主线程异步执行，避免引入额外第三方 JS XML 解析库体积，而语义 NER 推理仍留在 Web Worker 中执行）：
- **扫描范围**：`word/document.xml`（正文与表格）、`word/header*.xml`、`word/footer*.xml`、`word/comments.xml`。
- **核心算法（解决 Run 碎片化）**：
  1. 以段落 `<w:p>` 为单位，拼接内部所有 `<w:t>` 得到完整段落文本，同时记录每个字符对应的 `{ tNode, offsetInNode }` 映射表；
  2. 在完整段落上执行脱敏或还原，得到需要替换的区间 `[start, end)`；
  3. **逆序回写**：将替换文本写入 `start` 所在 `<w:t>`，清空被跨越的后续 `<w:t>` 中对应字符（保留 `<w:r>` 节点结构与样式）。
- 脱敏导出时顺手清空 `docProps/core.xml` 中的作者/修改人元数据。

### 3.3 `.xlsx` 解析与无损回写（脱敏导出 & 还原导出）
- **扫描范围**：`xl/workbook.xml`、`xl/sharedStrings.xml`、`xl/worksheets/sheet*.xml`、`xl/comments*.xml`；单 Sheet 默认上限 `5,000` 行（超限时明确警示后续行不会被扫描脱敏）。
- **表头启发式拼接（P0 尽力推断）**：读取每个 Sheet 前若干行及 `mergeCells` 信息，启发式合并单行或多级表头路径，按行拼接上下文（如 `表头: 值 | 表头: 值`）送入 NER 引擎提升姓名/机构识别率。
- **无损回写要点**：
  - 完整保留列宽、字体、边框、合并单元格与公式（含 `<f>` 的公式单元格跳过公式定义）；
  - 脱敏替换纯数值单元格（如手机号/银行卡 `t="n"`）时，将其类型转为 `t="inlineStr"` 防止 Excel 打开报错；
  - **共享字符串拆分保护**：当 `sharedStrings.xml` 中同一字符串被多个单元格引用、而用户在脱敏微调或选择性还原中仅勾选了其中部分单元格时，不直接原地修改共享条目，而是拆分独立字符串节点或转为 `inlineStr` 回写，避免误改被跳过的单元格。

---

## 四、结果还原与本地持久化

- **持久化（`IndexedDB` + `localStorage`）**：映射本（`original <-> placeholder` + 各类别单调递增计数器）自动落盘至 `IndexedDB`，规则配置自动落盘至 `localStorage`，捕获 `QuotaExceededError` 提示导出清理；导入 JSON 时显式处理「同代号不同原文」与「同原文不同代号」双向冲突。
- **选择性还原与防误报**：
  - 精确匹配映射本中的所有代号（默认兼容全角括号如 `【人名1】` / `【PERSON_1】`）；仅当片段符合内置中/英文代号格式且映射本查无记录时标黄为「未匹配」，避免正文 `[1]`、`[注]`、`[Note]` 或 Markdown 链接误报；
  - 维护两级状态：**按代号勾选（支持半选态 indeterminate）** + **按出现位置跳过（单处跳过）**，右侧预览与最终导出文件严格按勾选集合执行回写；
  - 未匹配代号支持行内临时补填（可选同步写入映射本）或导入历史映射 JSON 后实时重算。

---

## 五、部署与离线架构（默认海外：Cloudflare Pages + R2）

### 5.1 托管与分发架构
- **前端静态站点**：部署至 **Cloudflare Pages**（无限静态请求与带宽，免费 HTTPS，推送 `main` 分支自动构建发布）。
- **本地模型文件（> 25 MiB）**：因 Cloudflare Pages 单文件上限为 `25 MiB`，将版本化 INT8 ONNX 模型与分词器文件托管于 **Cloudflare R2**（免费额度 10 GB 存储 + 1,000 万次读取/月，**出站流量永久免费**），绑定自定义子域名如 `https://models.<domain>`。
- **模型缓存**：浏览器端通过 Cache Storage 按模型版本号缓存模型文件，首次下载后完全离线可用，升级模型版本时自动清理旧缓存。

### 5.2 关键安全与性能响应头
- **Cloudflare Pages（`public/_headers`）**：
  ```text
  /*
    Cross-Origin-Opener-Policy: same-origin
    Cross-Origin-Embedder-Policy: require-corp
    Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://models.<domain>; worker-src 'self' blob:; img-src 'self' data: blob:;
  ```
  - `COOP` + `COEP`：启用 `SharedArrayBuffer`，使 `onnxruntime-web` 自动开启 `ort-wasm-simd-threaded` 多线程加速；未开启环境自动降级单线程。
  - `CSP`：从浏览器层面硬性限制仅允许连接站点自身与模型子域，用户打开 DevTools Network 可直观验证「零数据外发」。
- **Cloudflare R2（`models.<domain>`）**：
  - 配置 CORS 允许前端域名 `GET`/`HEAD`；
  - 响应头必须附带 `Cross-Origin-Resource-Policy: cross-origin`（否则会被前端 `COEP: require-corp` 拦截）以及 `Cache-Control: public, max-age=31536000, immutable`。

### 5.3 后续扩展预留（国内加速）
若后续有中国内地高频访问需求，模型加载器支持配置多源（如增加阿里云 OSS / ESA 国内源），按环境或测速就近拉取模型，无需改动核心业务代码。
