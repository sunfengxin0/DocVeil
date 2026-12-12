中文 | [English](./README.en.md)

# 隐墨 (DocVeil)

**100% 纯浏览器本地运行的可逆 AI 文档脱敏与还原工作台**——在将文本、Word、Excel 或 Markdown 发送给外部大模型之前本地完成隐私脱敏，收到 AI 回复后一键选择性无损还原。

- **在线体验（默认中文版 · 隐墨）**：<https://sunfengxin0.github.io/DocVeil/>
- **Live Demo (English Edition · DocVeil)**：<https://sunfengxin0.github.io/DocVeil/en/>
- **规则规范单一事实源**：[docs/rules/RULE_CATALOG.md](./docs/rules/RULE_CATALOG.md) · **文档中心**：[docs/README.md](./docs/README.md)

---

## 核心特性

- **零后端隐私边界**：文档解析、正则与强校验匹配、本地 INT8 ONNX 语义识别（Web Worker + WASM）、OOXML 无损回写与还原全部在浏览器端完成，原始文档永不离开本机。所有持久化状态仅存于本机 `IndexedDB`（映射本）与 `localStorage`（规则配置）。
- **可逆闭环与精确还原**：
  - **脱敏工作台**：预分配可还原代号（如 `[人名1]`、`[手机1]` / `[PERSON_1]`），支持单击切换保留/脱敏、悬停改代号、全文同词联动、划选手动标记及一键加入白名单。
  - **结果还原**：支持粘贴 AI 回复文本或导入 AI 修改后的文档/表格，兼容全角括号变体（`【人名1】`），提供两级勾选、半选联动、未匹配项行内补填以及 **导出词表 v2（Export Glossary v2）** 跨版本兼容。
- **多格式无损往返**：
  - **文档批次**：支持 `.docx`、`.md`、`.txt` 混合批次导入与统一导出。`.docx` 基于原生 OOXML 节点级回写，覆盖正文、表格、页眉/页脚、批注、脚注/尾注、修订新增与文本框，保留原有字体样式，并自动清空 `docProps/core.xml` 中的作者/修改人元数据。
  - **表格批次**：支持 `.xlsx` 与 `.csv`（自动识别 UTF-8 / BOM / GBK），支持多行合并**表头区**语义推断、全量处理（10 万行级基准测试通过），以及四类**列策略**：整列代号替换、**格式保留变换**（数值仿射 $y = ax + b$ 与日期平移，脱敏后仍可用于趋势/统计分析）、自由文本扫描、不脱敏，并跳过公式定义 `<f>` 防破坏。
- **双市场隔离发行版**：
  - **中文发行版「隐墨」（`apps/zh`，默认）**：**37 类**内置实体规则（语义实体 3 + 通用/密钥 12 + 大陆及港澳台证件社交 12 + 司法/公文/发票/企业/社保/医疗/知产 10），搭配简体中文 INT8 NER 模型（`uer/roberta-base-finetuned-cluener2020-chinese`）与独立省市行政区划防误报守卫。
  - **英文发行版「DocVeil」（`apps/en`）**：**29 类**内置实体规则（语义实体 3 + 通用/密钥 12 + 美/英/加/澳/欧/新区域证件与银行 12 + HIPAA/PHI 医疗临床 2），搭配多语种 INT8 NER 模型（`Wismut/nym-pii-multilingual-small`）。

---

## Monorepo 架构

```text
DocVeil/
├── packages/
│   ├── core/       # @docveil/core — 共享核心引擎 (./engine)、Worker 工厂 (./worker)、工作台 UI (./ui)
│   ├── pack-zh/    # @docveil/pack-zh — 「隐墨」中文规则包（37 类）、校验器、表头词库与中文 NER 适配器
│   └── pack-en/    # @docveil/pack-en — 「DocVeil」英文规则包（29 类）、校验器、表头词库与英文 NER 适配器
├── apps/
│   ├── zh/         # @docveil/app-zh — 「隐墨」纯中文独立前端（GitHub Pages 默认根路径 /）
│   └── en/         # @docveil/app-en — 「DocVeil」纯英文独立前端（GitHub Pages 子路径 /en/）
├── scripts/        # 中文 INT8 模型导出、英文 INT8 模型下载与 NER 评测脚本
├── docs/           # 技术方案、规则规范基线 (RULE_CATALOG.md)、Specs 与 ADR
└── tests/          # 规则全覆盖、防误报边界、冲突裁决与跨发行版还原测试
```

---

## 本地开发与模型准备

### 环境要求

- **Node.js** `>= 22`（推荐 `24.x`）
- **pnpm** `12.x`（当前锁文件使用 `pnpm 12.26.0`）
- **Python 3.11+**（仅当需要从零导出中文 INT8 ONNX 模型时需要）

### 1. 安装依赖

```bash
pnpm install
```

### 2. 准备本地语义模型（可选，无模型亦可纯规则运行）

两个发行版在浏览器中均会优先尝试加载同源 `/models/*` 下的量化 ONNX 模型；若未放置本地模型，规则与词典引擎依然立即可用（英文版还可自动回退至 HuggingFace Hub）。

```bash
# 方式 A：准备英文版 INT8 NER 模型到 apps/en/public/models/en-ner/
node scripts/prepare-en-ner.mjs

# 方式 B：导出并动态量化中文版 INT8 NER 模型到 apps/zh/public/models/zh-ner/
pip install "optimum[onnxruntime]" "transformers>=4.44,<5" torch onnx onnxruntime
python3 scripts/export-zh-ner.py --output ./apps/zh/public/models/zh-ner
```

也可以在构建或开发时通过环境变量 `VITE_MODEL_BASE_URL` 指定自定义模型托管地址（例如 `https://hf-mirror.com` 或 `https://huggingface.co`）。

### 3. 启动开发服务器

```bash
# 启动中文版「隐墨」（默认）
pnpm dev:zh

# 启动英文版「DocVeil」
pnpm dev:en
```

### 4. 测试、类型检查与构建

```bash
# 运行全量单元测试（含 612 项规则、引擎、文档/表格往返与隔离校验）
pnpm test

# 仅运行核心规则测试集
pnpm test:rules

# 全局 TypeScript 类型检查
pnpm typecheck

# 分别或同时构建双发行版生产产物
pnpm build:zh
pnpm build:en
pnpm build
```

---

## 部署指南

### GitHub Pages（默认中文 + `/en/` 英文）

仓库内置 [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml)：

1. 中文版「隐墨」以 `VITE_BASE_PATH="/DocVeil/"` 构建并部署至根路径 `/`（内置导出的中文 INT8 模型，国内访问无需直连 HuggingFace）。
2. 英文版「DocVeil」以 `VITE_BASE_PATH="/DocVeil/en/"` 和 `VITE_MODEL_BASE_URL="https://huggingface.co"` 构建并部署至 `/en/`。
3. 顶部导航栏自动注入 `EN` / `中文` 跨版本切换入口。

如需在自己的静态托管服务（Cloudflare Pages、Nginx、Vercel 等）分别独立部署，只需直接构建 `apps/zh/dist` 或 `apps/en/dist`，并保留各自 `public/_headers` 中的 `COOP` / `COEP` / `CSP` 响应头以开启多线程 WASM 与严格外发限制。

---

## 相关文档

- [文档中心索引](./docs/README.md)
- [脱敏规则规范基线（Rule Catalog）](./docs/rules/RULE_CATALOG.md)
- [技术方案设计](./docs/TECHNICAL_DESIGN.md)
- [领域术语表（GLOSSARY）](./GLOSSARY.md)
- [设计系统（DESIGN）](./DESIGN.md)

---

## 开源协议（License）

本项目采用 **[PolyForm Noncommercial License 1.0.0](./LICENSE)** 授权：

- **非商业用途完全自由**：个人学习、研究测试、学术教育、公益组织、公共科研与非商业项目均可免费、无限制地使用、修改和分发本软件及源代码。
- **禁止未经授权的商业用途**：任何商业用途（包括但不限于商业 SaaS 服务、企业内部商业部署、商业集成或收费产品）均不在本开源协议授权范围内；如需商业授权，请联系作者另行获取许可。

> `Required Notice: Copyright (c) 2026 sunfengxin0 (https://github.com/sunfengxin0/DocVeil)`
