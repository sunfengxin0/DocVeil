# 领域文档规范（Domain Docs）

定义工程技能在探索本代码库时应如何读取与遵循领域文档。

## 探索代码库之前先阅读

- 仓库根目录下的 **`GLOSSARY.md`**，或
- 若仓库根目录存在 **`GLOSSARY-MAP.md`**：它指向各个上下文对应的 `GLOSSARY.md`，阅读与当前主题相关的每一份术语表。
- **`docs/adr/`**：阅读与即将修改的区域相关的架构决策记录（ADR）。在多上下文仓库中，还应检查 `src/<context>/docs/adr/` 中的上下文级决策。

如果上述文件尚不存在，**静默继续即可**。不要提醒用户它们缺失，也不要建议提前创建。当术语或架构决策真正被敲定时，`/domain-modeling` 技能（通过 `/grill-with-docs` 和 `/improve-codebase-architecture` 触发）会按需延迟创建它们。

## 目录结构

单上下文仓库（绝大多数仓库，包括本仓库）：

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-event-sourced-orders.md
│   └── 0002-postgres-for-write-model.md
└── src/
```

多上下文仓库（根目录存在 `GLOSSARY-MAP.md` 时）：

```
/
├── GLOSSARY-MAP.md
├── docs/adr/                          ← 系统级架构决策
└── src/
    ├── ordering/
    │   ├── GLOSSARY.md
    │   └── docs/adr/                  ← 上下文级架构决策
    └── billing/
        ├── GLOSSARY.md
        └── docs/adr/
```

## 遵循术语表词汇

当输出内容涉及领域概念（如 Issue 标题、重构提案、排查假设、测试名称等）时，统一使用 `GLOSSARY.md` 中定义的术语，不要漂移到术语表明确规避的同义词。

如果所需概念尚未出现在术语表中，这就是一个信号：要么你在发明项目并不使用的词汇（需要重新斟酌），要么术语表确实存在空白（记录下来留待 `/domain-modeling` 补充）。

## 显式标注 ADR 冲突

如果输出方案与现有 ADR 相冲突，必须显式指出，切勿静默覆盖：

> *与 ADR-0007（事件溯源订单）存在冲突，但值得重新讨论，因为……*
