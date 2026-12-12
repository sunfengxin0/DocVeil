# DocVeil / 隐墨 文档中心

本目录维护 **隐墨（中文发行版）** 与 **DocVeil（英文发行版）** 的技术架构、脱敏规则单一事实源、功能规格、架构决策记录（ADR）与维护规范。

> 返回项目主页：[中文 README](../README.md) | [English README](../README.en.md)

## 1. 核心架构与设计

| 文档 | 说明 |
| :--- | :--- |
| [TECHNICAL_DESIGN.md](./TECHNICAL_DESIGN.md) | Monorepo 三层拓扑、双发行版物理隔离、本地 NER 选型与 GitHub Pages 部署说明 |
| [DESIGN.md](../DESIGN.md) | 界面设计系统（Warm Paper & Ink Veil 色板、字体层级、4 色系脱敏标签规范） |
| [GLOSSARY.md](../GLOSSARY.md) | 项目核心领域术语表（映射本、导出词表、表头区、列策略、规则包、发行版等） |

## 2. 脱敏规则与测试规范

| 文档 | 说明 |
| :--- | :--- |
| [rules/RULE_CATALOG.md](./rules/RULE_CATALOG.md) | **脱敏规则单一事实源（SSOT）**：全量 37 项中文规则 + 29 项英文规则的正则、校验算法、上下文守卫、表头词库与冲突优先级 |
| [tests/core-rules/README.md](../tests/core-rules/README.md) | 核心脱敏规则正向命中与防误报测试集结构说明 |

## 3. 架构与功能规格（Specs）

| 文档 | 说明 |
| :--- | :--- |
| [specs/monorepo-regional-edition-architecture.md](./specs/monorepo-regional-edition-architecture.md) | Monorepo 拆分、区域规则包解耦与中英文独立 NER 架构规格 |
| [specs/word-batch-redaction-spec.md](./specs/word-batch-redaction-spec.md) | 多文档（`.docx` / `.md` / `.txt`）批次导入、结构化审阅与无损回写导出规格 |
| [specs/word-batch-restore-spec.md](./specs/word-batch-restore-spec.md) | 文档批次与 AI 处理后 `.docx` 选择性还原、未匹配预警及导出规格 |
| [PRD.md](./PRD.md) | *（历史归档）* v0.1 首版 MVP 产品需求文档 |

## 4. 架构决策记录（ADR）

| ADR | 主题 | 状态 |
| :--- | :--- | :--- |
| [0001](./adr/0001-dual-pane-docx-rendering.md) | 双栏 `.docx` 渲染架构与 Shadow DOM 样式隔离 | 已被 0003 替代（保留 Shadow DOM 隔离） |
| [0002](./adr/0002-restore-docx-preview-and-writeback.md) | 还原页 `.docx` 高保真预览与只读映射本边界 | 生效中 |
| [0003](./adr/0003-single-pane-docx-review-and-on-demand-preview.md) | 单栏 `.docx` 审阅与按需脱敏成稿排版预览 | 生效中 |
| [0004](./adr/0004-spreadsheet-column-policy-and-formula-redaction.md) | 表格列策略与公式脱敏保护 | 生效中 |
| [0005](./adr/0005-indexeddb-mapping-vault-and-glossary-v2.md) | IndexedDB 映射本持久化与导出词表 v2 | 生效中 |
| [0006](./adr/0006-unified-document-batch-and-markdown-review-rendering.md) | 统一文档批次与 Markdown 审阅渲染 | 生效中 |
| [0007](./adr/0007-monorepo-regional-rule-packs-and-ner-decoupling.md) | pnpm Monorepo 拆分、规则包解耦与双品牌隔离 | 生效中 |

## 5. 协作者与 Agent 规范

- [AGENTS.md](../AGENTS.md) — 仓库规则修改前置约束与规范入口
- [agents/domain.md](./agents/domain.md) — 领域文档维护说明
- [agents/issue-tracker.md](./agents/issue-tracker.md) — GitHub Issues 维护与依赖规范
- [agents/triage-labels.md](./agents/triage-labels.md) — 标准 Issue 分诊标签映射
