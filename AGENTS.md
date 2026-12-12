## Agent skills

### Issue tracker

本仓库的 Issue 与规格文档统一通过 `gh` CLI 维护在 `sunfengxin0/DocVeil` 的 GitHub Issues 中。详见 `docs/agents/issue-tracker.md`。

### Triage labels

采用 5 个标准分诊标签（`needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`）。详见 `docs/agents/triage-labels.md`。

### Domain docs

采用单上下文（single-context）布局（仓库根目录下的 `GLOSSARY.md` 与 `docs/adr/`）。详见 `docs/agents/domain.md`。

### Redaction rules catalog

本仓库所有中英文脱敏规则的定义格式、正则表达式、校验算法、上下文约束、冲突优先级、表格**表头区**推断及防误报边界统一以 [`docs/rules/RULE_CATALOG.md`](docs/rules/RULE_CATALOG.md) 为单一事实源（本仓库最核心的规则规范基础）。任何新增、修改或调优脱敏规则（包括 `@docveil/core`、`@docveil/pack-zh`、`@docveil/pack-en` 中的规则、校验器、占位符前缀与表头词库）都必须先对照并同步更新 `docs/rules/RULE_CATALOG.md`，同时补齐正向命中与防误报单元测试。
