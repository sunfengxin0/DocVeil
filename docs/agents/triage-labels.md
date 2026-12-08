# Triage 标签映射（Triage Labels）

各工程技能内部统一使用 5 个标准分诊角色（canonical triage roles）。本文件用于将这些角色映射到本仓库 Issue Tracker 中实际使用的标签名。

| mattpocock/skills 标准标签 | 本仓库实际标签      | 含义                             |
| -------------------------- | ------------------- | -------------------------------- |
| `needs-triage`             | `needs-triage`      | 维护者需要评估该 Issue           |
| `needs-info`               | `needs-info`        | 等待提交者补充更多信息           |
| `ready-for-agent`          | `ready-for-agent`   | 规格已完全明确，可交由 AFK Agent 执行 |
| `ready-for-human`          | `ready-for-human`   | 需要人类开发者介入实现           |
| `wontfix`                  | `wontfix`           | 不予处理                         |

当技能提及某个分诊角色（例如“打上可交由 AFK Agent 执行的分诊标签”）时，使用上表中对应的实际标签字符串。

若仓库后续调整了标签命名规范，直接修改“本仓库实际标签”一列即可。
