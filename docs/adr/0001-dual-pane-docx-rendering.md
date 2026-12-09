# 0001. 双栏 .docx 渲染架构与 Shadow DOM 样式隔离

> **Superseded by [ADR-0003](./0003-single-pane-docx-review-and-on-demand-preview.md)**：Word 批次模式已演进为「左侧窄文件栏 + 单栏审阅 / 按需脱敏成稿排版预览」，仅沿用本文的 Shadow DOM 样式隔离方案（代码重构完成后可删除本文件）。

在脱敏工作台同时支持高保真只读原文预览与高交互脱敏审阅时，左侧采用 `docx-preview` 挂载于 `open` 模式 Shadow DOM 内进行只读渲染，右侧采用基于 OOXML 提取的语义结构化富文本（React 原生组件）承载脱敏标签与双侧块锚点居中同步滚动，而非双侧均使用 `docx-preview` 或移除 Tailwind CSS。

## Considered Options

- **双侧均使用 `docx-preview` 并向生成 DOM 注入交互标签**：视觉接近 1:1，但面对跨 `<w:t>` Run 拆分的文字以及频繁的脱敏状态切换、改代号重绘，DOM 注入极易错位且性能较差。
- **移除项目中的 Tailwind CSS**：虽可避免全局 Preflight 重置污染 `docx-preview` 排版，但全站 UI 组件（shadcn/ui、抽屉、弹窗与设计令牌）均强依赖 Tailwind v4，改造成本过高。

## Consequences

- Tailwind v4 与 `docx-preview` 注入的文档样式双向零干扰，且右侧无需追求 1:1 分页即可提供零延迟的交互与结构化排版（标题、列表、合并单元格表格、页眉/页脚/批注/脚注分区卡片）。
- 左侧划选手动标记的悬浮工具栏渲染在 Shadow DOM 外部，事件监听需通过 `shadowRoot.getSelection?.() ?? window.getSelection()` 兼容跨边界选区坐标读取。
- 左侧（分页排版）与右侧（流式语义排版）天然高度不等，双侧同步滚动依赖统一 `blockIndex` 块锚点做视口居中对齐，而非滚动百分比映射。
- OOXML 解析与无损回写依赖浏览器原生 `DOMParser` / `XMLSerializer`（Web Worker 不提供原生 `DOMParser`），因此 `.docx` 解析与导出打包在主线程异步执行以保持零额外 XML 解析器依赖，而计算密集的本地 ONNX NER 推理仍在 Web Worker 中运行。
