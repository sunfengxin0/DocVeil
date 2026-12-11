# 0007. pnpm Monorepo 拆分、规则包解耦与中英文独立 NER 及双品牌隔离

将现有单仓库中英混编架构重构为三层 `pnpm workspace` Monorepo（`packages/core`、`packages/pack-zh`、`packages/pack-en`、`apps/zh`、`apps/en`），以开放 `CategoryId` 与单一事实源的声明式**规则包**（`RulePack`）解耦规则引擎与 UI，下沉 `NerProvider` 依赖使中文与英文市场分别运行独立的本地 INT8 语义模型，并面向各自目标市场发布品牌、界面语言与本地存储彻底隔离的纯单语**发行版**（中文「隐墨 / `yinmo`」与英文「DocVeil / `docveil`」）。

## Considered Options

- **单仓库通过 Vite 环境变量条件编译（`VITE_EDITION=zh|en`）而不建 Monorepo**：虽改动最小，但无法在 `package.json` 依赖树层面物理隔离中英文各自的 NER 运行时、分词与区域词库，构建产物仍存在跨市场代码误打包风险，不利于长期独立演进，因此放弃。
- **保留封闭的 `EntityCategory` 联合类型并在 `packages/core` 内部按版本过滤**：每次任一市场新增地域性实体类别（如二期法语 NIR、英国 NINO 或港澳台证件）都必须修改核心包类型与色板/策略映射，耦合过重，因此不采用。
- **双端继续共用单一多语言 NER 模型（`CheezOne/pii-detector-cjk-en-small`）或一期直接切换异构推理库（GLiNER / `compromise`）**：单一 CJK+EN 模型对中文企业/政府机构及地址的细粒度切分弱于简体中文专用模型，对欧洲多语种覆盖亦不如专用多语 PII 模型；而 GLiNER 在浏览器端模型体积与 WASM 延迟偏大、`compromise` 等纯 JS 规则 NLP 对非常见人名/机构名召回率不足。因此一期两端通过统一的 `NerProvider` 抽象保留各自替换推理库的自由，底层均暂基于 `@huggingface/transformers` 运行各自专属 INT8 ONNX 模型。
- **保留单一品牌双语切换并兼容既有浏览器本地存储**：不利于中文市场与海外英文市场建立独立品牌心智，且项目尚未正式对外放量，无需背负旧版 `IndexedDB` / `localStorage` 数据迁移包袱，因此选择彻底隔离。

## Consequences

- **三层 Workspace 与 Worker 静态隔离**：`packages/core` 对外暴露 `@docveil/core/engine`（纯引擎与接口契约，零 React 与 Transformers.js 依赖）、`@docveil/core/worker`（导出 `createEngineWorkerApi(rulePack)` 工厂）与 `@docveil/core/ui`（共享工作台/还原/规则页/映射本组件及 `EditionProvider`）。`apps/zh` 与 `apps/en` 各自仅保留约 5 行的 `engine.worker.ts` 显式注入对应**规则包**，确保 Vite 打包的 Web Worker 与前端产物 100% 物理隔离。
- **单一事实源规则包与通用规则工厂**：`packages/core/engine` 仅保留 `person`、`organization`、`address`、`custom` 四个基础语义锚点并将 `CategoryId` 开放为可扩展字符串联合类型；邮箱、银行卡（Luhn）、护照、网址/IP、API Key/Secret 与金额等通用规则抽离为参数化工厂函数，由各**规则包**按需传入语言敏感的上下文正则与货币单位；原分散在正则定义、表格**表头区**启发式、**还原**内置前缀、色板映射、规则分组文案与持久化默认状态中的 6 处静态表统一收口至 `RulePack`。
- **独立 NER 选型与实测把关机制**：`NerProvider` 接口驻留于 `packages/core/engine`，具体推理库依赖下沉至各**规则包**。`pack-zh` 选用简体中文专用 `uer/roberta-base-finetuned-cluener2020-chinese`（经 `scripts/export-zh-ner.py` 导出并量化为约 100–110 MB INT8 ONNX），并配套孤立省市名过滤守卫与轻量英文企业后缀兜底；`pack-en` 选用官方已提供 `edge-int8`（约 104 MB）ONNX 的 `Wismut/nym-pii-multilingual-small`（覆盖 23 种语言 / 40 类 PII，原生兼容二期法语扩展），同时一期补齐英文街道地址辅助正则与纯英文**表头区**词库。最终默认模型锁定前通过 `scripts/eval-ner.*` 在测试文档上实测对比召回、误报与耗时，开发期通过 `VITE_MODEL_BASE_URL` 或本地模型目录平滑过渡。
- **双品牌彻底隔离与还原兼容边界**：
  - 中文**发行版**（`apps/zh`）为纯中文界面，移除顶栏语言切换按钮，品牌仅展示「**隐墨**」（不出现 `DocVeil`），存储与跨标签同步标识统一采用拼音前缀 `yinmo_`（如 `yinmo_vault`、`yinmo_rules_config_v1`、`yinmo_mapping_vault_sync`），不做老数据迁移兼容；
  - 英文**发行版**（`apps/en`）为纯英文界面，品牌展示「**DocVeil**」，存储前缀统一为 `docveil_`，一期不展示语言切换按钮但保留轻量 `i18n` 字典扩展位供二期接入法语等语言；
  - 两端**还原**页均支持导入另一**发行版**生成的**导出词表** v2 JSON（未知 `category` 自动降级为 `custom` 样式），但未匹配占位符黄标检测仅扫描当前**发行版**注册的内置前缀（全角括号 `【...】` 兼容由**发行版**开关控制，中文版开启、英文版默认关闭）。
- **与既有技术方案的演进关系**：本决策取代 `docs/TECHNICAL_DESIGN.md` 首版 MVP 中「单站点中英双语切换 + 单套多语言 CJK+EN 模型」架构假设，后续按 `docs/specs/monorepo-regional-edition-architecture.md` 实施重构时需同步修订 `docs/TECHNICAL_DESIGN.md`。
