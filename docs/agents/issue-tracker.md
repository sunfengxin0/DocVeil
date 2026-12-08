# Issue Tracker：GitHub

本仓库的 Issue 和规格文档（specs）均以 GitHub Issues 形式维护，所有操作统一使用 `gh` CLI 完成。

## 操作规范

- **创建 Issue**：`gh issue create --title "..." --body "..."`。多行正文使用 heredoc。
- **读取 Issue**：`gh issue view <number> --json number,title,body,labels,comments`。
- **列出 Issue**：`gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'`，按需配合 `--label` 和 `--state` 过滤。
- **关联父子 Issue（sub-issue）**：使用 `gh issue create --parent <parent> ...`，或事后执行 `gh issue edit <parent> --add-sub-issue <child>`（需 `gh` 2.94+）。旧版 `gh` 可调用 `gh api --method POST repos/<owner>/<repo>/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>`（这里的 `<child-db-id>` 为数据库 ID，详见下方**阻塞依赖**）。若仓库未启用 sub-issues，则在子 Issue 正文顶部添加 `Part of #<parent>`。
- **阻塞依赖（Blocking）**：使用 GitHub **原生 Issue 依赖关系**作为标准且在 UI 中可见的表示方式。通过 `gh issue create --blocked-by <n>,<n> ...` 或 `gh issue edit <child> --add-blocked-by <blocker>` 添加依赖（需 `gh` 2.94+）。旧版 `gh` 可调用 `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`，其中 `<blocker-db-id>` 是阻塞项的数字**数据库 ID**（通过 `gh api repos/<owner>/<repo>/issues/<n> --jq .id` 获取，*不是* `#number` 或 `node_id`）。若无法使用原生依赖，则降级为在子 Issue 正文顶部写一行 `Blocked by: #<n>, #<n>`。当所有阻塞项均关闭时，该任务即解除阻塞。
- **统计未关闭的阻塞项数量**：`gh api repos/<owner>/<repo>/issues/<n> --jq .issue_dependencies_summary.blocked_by`（仅统计未关闭的阻塞项；为 `0` 表示可以开始执行）。`gh issue view <n> --json blockedBy` 会包含已关闭的阻塞项，因此需配合过滤：`--jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`。
- **评论 Issue**：`gh issue comment <number> --body "..."`。
- **添加 / 移除标签**：`gh issue edit <number> --add-label "..."` / `--remove-label "..."`。
- **关闭 Issue**：先用 `gh issue comment <number> --body "..."` 发表关闭说明，再执行 `gh issue close <number>`（对已关闭的 Issue 执行 `gh issue close --comment` 会静默丢弃评论并返回退出码 0）。

仓库地址通过 `git remote -v` 自动推断；在本地克隆目录内运行 `gh` 时会自动识别。

只向用户自己的仓库提交 Issue，切勿提交到 `mattpocock/skills`（技能来源仓库），除非用户拥有该仓库。在 Fork 仓库中，`gh` 可能默认指向上游父仓库，因此在每次会话首次执行 `gh issue create` 之前，应先用 `gh repo view --json nameWithOwner` 检查目标仓库；若不是用户自己的仓库，需先与用户确认。

## 将 Pull Requests 作为分诊入口

**PRs as a request surface: no.** *（若本仓库将外部 PR 视作需求/功能请求，请将其改为 `yes`；`/triage` 会读取此标记。）*

设为 `yes` 时，PR 将与 Issue 共用同一套标签和状态机，并使用对应的 `gh pr` 命令：

- **读取 PR**：先执行 `gh pr view <number>`，再执行 `gh pr view <number> --comments`（非 TTY 环境下 `--comments` 仅输出评论而不含正文），并执行 `gh pr diff <number>` 查看改动。
- **列出待分诊的外部 PR**：`gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`。
- **评论 / 打标签 / 关闭**：`gh pr comment`、`gh pr edit --add-label`/`--remove-label`、`gh pr close`。

GitHub 的 Issue 与 PR 共用编号空间，因此单独出现的 `#42` 可能是其中任意一种：优先尝试 `gh pr view 42`，失败后再回退到 `gh issue view 42`。

## 当技能要求“发布到 Issue Tracker”时

创建一个 GitHub Issue。

## 当技能要求“获取相关 Ticket”时

按上文**读取 Issue**的方式读取。

## Wayfinding 导航操作

供 `/wayfinder` 技能使用。**地图（map）**是一个主 Issue，各个任务（tickets）作为它的**子 Issue（child）**挂载其下。

- **地图（Map）**：带有 `wayfinder:map` 标签的单个 Issue，正文包含 Notes / Decisions-so-far / Fog。创建命令：`gh issue create --label wayfinder:map`。
- **子任务（Child ticket）**：作为 GitHub sub-issue 关联到地图的 Issue（参见**关联父子 Issue**）。若未启用 sub-issues，则在地图正文的任务列表中添加该子项，并在子 Issue 正文顶部写明 `Part of #<map>`。标签格式为 `wayfinder:<type>`（`research` / `prototype` / `grilling` / `task`）。认领后将该任务指派给推进开发的成员。
- **阻塞依赖（Blocking）**：参见上文“操作规范”中的**阻塞依赖**。
- **前沿任务查询（Frontier query）**：按地图顺序列出所有未关闭、无人认领且无未关闭阻塞项的子 Issue，取第一条执行：`gh api --paginate repos/{owner}/{repo}/issues/<map>/sub_issues --jq '.[] | select(.state == "open" and (.assignees | length) == 0 and .issue_dependencies_summary.blocked_by == 0) | "#\(.number) \(.title)"'`。若未启用 sub-issues，则改为读取地图正文的任务列表，并排除已有人认领或 `Blocked by` 行中仍有未关闭项的任务。
- **认领（Claim）**：`gh issue edit <n> --add-assignee @me`（作为会话中的首次写操作）。
- **解决（Resolve）**：先执行 `gh issue comment <n> --body "<answer>"`，再执行 `gh issue close <n>`，最后将上下文指针（摘要 + 链接）追加到地图的 Decisions-so-far 部分。
