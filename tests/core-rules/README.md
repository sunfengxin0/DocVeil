# DocVeil / 隐墨 核心脱敏规则测试集（Core Rules Test Suite）

本目录作为 `@docveil/core`、`@docveil/pack-zh`（37 条规则）与 `@docveil/pack-en`（29 条规则）的**核心规则回归测试基线**，严格对照 [`docs/rules/RULE_CATALOG.md`](../../docs/rules/RULE_CATALOG.md) 组织。

## 目录结构

```text
tests/core-rules/
├── README.md                    # 本说明文档
├── schema.ts                    # 统一测试契约（RuleTestSuite）与执行器（registerRuleSuites）
├── coverage.test.ts             # 元覆盖率守卫：校验 packZh 37/37 与 packEn 29/29 全覆盖
├── universal.test.ts            # Part A：12 条跨区域通用规则（双版本并行测试）
├── zh-semantic-china.test.ts    # Part B 分组 A & C：中文语义实体（3）+ 大陆及港澳台规则（12）
├── zh-business.test.ts          # Part B 分组 D：司法、票据、企业金融、社保、病历与知产规则（10）
├── en-semantic-intl.test.ts     # Part C Group A & C：英文语义实体（3）+ 欧美澳加新身份与金融规则（12）
├── en-healthcare.test.ts        # Part C Group D：HIPAA / PHI 医疗健康规则（2）
├── conflicts.test.ts            # 多规则真实长文档端到端冲突裁决与发行版物理隔离测试
└── fixtures/
    ├── universal/               # 12 个通用规则用例文件 + index.ts
    ├── zh/                      # 25 个中文版专属规则用例文件 + index.ts
    └── en/                      # 17 个英文版专属规则用例文件 + index.ts
```

## 语料来源与脱敏/合规原则

所有正例与防误报反例均基于公开真实文本样式与官方标准测试向量构建，绝不使用真实个人隐私数据：

- **中文公开文本样式**：国务院公报及发改委通知（如 `国发〔2015〕33号`、`发改价格〔2011〕534号`）、公开招标/中标公告、人民法院裁判文书（如 `(2021)沪73知民初614号`）、国家税务总局数电票公告规范、GB 32100 / GB 11643 / CNIPA 官方示例编码、银行清算联行号及不动产拍卖/医院出院记录规范文本。
- **英文公开文本样式**：SEC EDGAR Form 10-K 申报摘录、Bank of America / Barclays / JPMorgan 公开国际电汇指引（Wire Transfer Instructions）、CMS / HIPAA 住院出院小结模板（ICD-10-CM、NPI、MBI、MRN）、IETF RFC 5737 / RFC 3849 / RFC 7042 文档专用地址段、AWS 文档示例密钥 `AKIAIOSFODNN7EXAMPLE`、Bitcoin BIP-173 / BIP-350 官方有效与无效测试向量、ATO / HMRC / DVLA / VIES / BZSt / NHTSA 公开合规文档示例编码。
- **每条规则独立要求**：至少包含 4 组贴近真实语境的正向测试（覆盖所有子规则及格式变体）与至少 3 组防误报反向测试（覆盖校验码错误、缺省上下文、禁用字符与现实文本干扰项）。

## 运行方式

仅运行核心规则测试集：

```bash
pnpm test:rules
```

运行全量测试与类型检查：

```bash
pnpm test
pnpm typecheck
```
