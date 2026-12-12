[中文](./README.md) | English

# DocVeil (隐墨)

**A 100% browser-local, reversible AI document redaction and restoration workbench.** Mask sensitive data in plain text, Word, Excel, CSV, and Markdown locally before sending content to external LLMs, then selectively restore real values without losing document formatting.

- **Live Demo (English Edition · DocVeil)**: <https://sunfengxin0.github.io/DocVeil/en/>
- **Live Demo (Chinese Edition · 隐墨, default root)**: <https://sunfengxin0.github.io/DocVeil/>
- **Rule Catalog (Single Source of Truth)**: [docs/rules/RULE_CATALOG.md](./docs/rules/RULE_CATALOG.md) · **Docs Index**: [docs/README.md](./docs/README.md)

---

## Key Features

- **Zero-Backend Privacy Boundary**: Parsing, regex/checksum validation, local INT8 ONNX NER inference (Web Worker + WASM), lossless OOXML writeback, and restoration all execute locally inside your browser. Original documents never leave your device. Persistent state is kept exclusively in local `IndexedDB` (Mapping Vault) and `localStorage` (rule settings).
- **Reversible Workflow & Selective Restore**:
  - **Redaction Workbench**: Pre-allocates deterministic placeholders (e.g., `[PERSON_1]`, `[EMAIL_1]` / `[人名1]`) with one-click keep/mask toggles, inline placeholder editing, document-wide term linking, manual selection tagging, and instant allowlisting.
  - **Restore View**: Paste AI responses or upload AI-edited `.docx`/`.xlsx`/`.csv`/`.md`/`.txt` files. Supports two-level selection (per-token and per-occurrence with tri-state checkboxes), inline fill-in for unmatched tokens, and cross-edition compatibility via **Export Glossary v2**.
- **Lossless Multi-Format Round-Trip**:
  - **Document Batch**: Mix `.docx`, `.md`, and `.txt` in a single batch with shared placeholder numbering. `.docx` writeback operates at the OOXML node level across body, tables, headers/footers, comments, footnotes/endnotes, tracked insertions, and text boxes, while stripping author/editor metadata from `docProps/core.xml`.
  - **Spreadsheet Batch**: Handles `.xlsx` and `.csv` (UTF-8 / BOM / GBK auto-detection) with multi-row header region inference, full-sheet scanning (benchmarked at 100,000 rows), formula `<f>` preservation, and four **Column Policies**: column redaction, **Format-Preserving Transforms** (affine numeric scaling $y = ax + b$ and date shifting so spreadsheets stay analyzable), free-text scanning, or leave unredacted.
- **Isolated Regional Editions**:
  - **DocVeil English Edition (`apps/en`)**: **29** built-in entity categories (3 semantic + 12 universal/secrets + 12 regional IDs & banking across US/UK/CA/AU/EU/SG + 2 HIPAA/PHI clinical rules), paired with multilingual INT8 ONNX NER (`Wismut/nym-pii-multilingual-small`).
  - **隐墨 Chinese Edition (`apps/zh`, default)**: **37** built-in entity categories (3 semantic + 12 universal/secrets + 12 Mainland China / HK / TW IDs & social + 10 judicial / official doc / invoice / corporate / social-fund / medical / IP identifiers), paired with a simplified-Chinese INT8 NER model (`uer/roberta-base-finetuned-cluener2020-chinese`) and standalone province/city false-positive guards.

---

## Monorepo Architecture

```text
DocVeil/
├── packages/
│   ├── core/       # @docveil/core — shared engine (./engine), Worker factory (./worker), UI (./ui)
│   ├── pack-en/    # @docveil/pack-en — DocVeil English rule pack (29 categories), validators & NER
│   └── pack-zh/    # @docveil/pack-zh — 隐墨 Chinese rule pack (37 categories), validators & NER
├── apps/
│   ├── en/         # @docveil/app-en — standalone English Vite app (GitHub Pages /en/)
│   └── zh/         # @docveil/app-zh — standalone Chinese Vite app (GitHub Pages root /)
├── scripts/        # ZH INT8 ONNX export, EN INT8 download, and NER evaluation scripts
├── docs/           # Technical design, RULE_CATALOG.md, specs, and ADRs
└── tests/          # Rule coverage, false-positive guards, conflict resolution & cross-edition restore tests
```

---

## Local Development

### Prerequisites

- **Node.js** `>= 22` (`24.x` recommended)
- **pnpm** `12.x` (`12.26.0` in lockfile)
- **Python 3.11+** (only required if exporting the Chinese INT8 ONNX model from scratch)

### 1. Install Dependencies

```bash
pnpm install
```

### 2. Prepare Local NER Models (Optional)

Deterministic rules and custom dictionaries work immediately without waiting for any model download. To host local INT8 ONNX models under `/models/*`:

```bash
# Download official edge-int8 model for the English edition (apps/en/public/models/en-ner/)
node scripts/prepare-en-ner.mjs

# Export & INT8-quantize the Chinese NER model (apps/zh/public/models/zh-ner/)
pip install "optimum[onnxruntime]" "transformers>=4.44,<5" torch onnx onnxruntime
python3 scripts/export-zh-ner.py --output ./apps/zh/public/models/zh-ner
```

You can also set `VITE_MODEL_BASE_URL` (e.g., `https://huggingface.co` or a mirror) at build time to load models remotely instead of bundling them into `public/models/`.

### 3. Run Dev Servers

```bash
# Run English edition (DocVeil)
pnpm dev:en

# Run Chinese edition (隐墨)
pnpm dev:zh
```

### 4. Test, Typecheck & Build

```bash
# Run full test suite (612 tests across 25 test files)
pnpm test

# Run core redaction rules test suite only
pnpm test:rules

# Run workspace-wide TypeScript check
pnpm typecheck

# Build production bundles
pnpm build:en
pnpm build:zh
pnpm build
```

---

## Deployment

[`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml) deploys both editions to GitHub Pages automatically on push to `main`:

- `/` — Chinese edition (`apps/zh`, default) with bundled INT8 ONNX model
- `/en/` — English edition (`apps/en`) loading `Wismut/nym-pii-multilingual-small` (`edge-int8`) from HuggingFace Hub
- Navigation includes an `EN` / `中文` cross-edition switch link injected at build time via `VITE_EDITION_SWITCH_URL` and `VITE_EDITION_SWITCH_LABEL`.

For standalone static hosting (Cloudflare Pages, Nginx, Vercel), deploy `apps/en/dist` or `apps/zh/dist` directly and keep the `COOP`, `COEP`, and `CSP` headers defined in each app's `public/_headers`.

---

## Documentation

- [Documentation Index](./docs/README.md)
- [Redaction Rule Catalog (SSOT)](./docs/rules/RULE_CATALOG.md)
- [Technical Design](./docs/TECHNICAL_DESIGN.md)
- [Domain Glossary](./GLOSSARY.md)
- [Design System](./DESIGN.md)

---

## License

Licensed under the **[PolyForm Noncommercial License 1.0.0](./LICENSE)**:

- **Unrestricted Noncommercial Use**: Free to use, copy, modify, and distribute for any noncommercial purpose—including personal use, research, education, charities, and public/government organizations.
- **No Commercial Use**: Commercial use is not permitted under this license. Please contact the author for a separate commercial license if needed.

> `Required Notice: Copyright (c) 2026 sunfengxin0 (https://github.com/sunfengxin0/DocVeil)`
