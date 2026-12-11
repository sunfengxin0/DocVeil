#!/usr/bin/env node
/**
 * Evaluation harness for Chinese & English NER models used across DocVeil / 隐墨.
 *
 * Compares:
 *   1. uer/roberta-base-finetuned-cluener2020-chinese (or ./models/zh-ner)
 *   2. CheezOne/pii-detector-chinese-japanese-korean-english-small (baseline)
 *   3. Wismut/nym-pii-multilingual-small (edge-int8/model.onnx)
 *
 * Reports per-paragraph average inference latency, detected entity counts, and
 * recall / false-positive rate against labeled smoke expectations.
 *
 * Usage:
 *   node scripts/eval-ner.mjs [--models zh-cluener,zh-cheezone,en-nym]
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const requirePackZh = createRequire(new URL('../packages/pack-zh/package.json', import.meta.url));
const requireCore = createRequire(new URL('../packages/core/package.json', import.meta.url));
const { pipeline, env } = requirePackZh('@huggingface/transformers');
const JSZip = requireCore('jszip');

const EN_SAMPLES = [
  'Johnathan Miller signed the Master Services Agreement on behalf of Acme Robotics Inc. at 742 Evergreen Terrace, Springfield, IL 62704.',
  'Please forward all wire confirmations to Clara Vance (Northbridge Capital Partners LLP, 100 Bishopsgate, London EC2N 4AG).',
  'Dr. Mateo Alvarez leads Clinical Operations at BioVanguard Therapeutics Ltd. in Cambridge, Massachusetts.',
];

const EN_GOLD = {
  expected: ['Johnathan Miller', 'Acme Robotics Inc.', 'Clara Vance', 'Northbridge Capital Partners LLP', 'Mateo Alvarez', 'BioVanguard Therapeutics Ltd.'],
  forbiddenStandaloneGeo: ['London', 'Cambridge', 'Massachusetts', 'Springfield'],
};

const ZH_FALLBACK_PARAGRAPHS = [
  '张伟在北京市海淀区中关村南大街27号华为技术有限公司研发中心签署合同。',
  '联系人李娜将于本周前往上海市浦东新区张江科学城博云路88号对接项目，北京市代表处同步备案。',
];

const ZH_GOLD_FORBIDDEN_STANDALONE = new Set(['北京', '北京市', '上海', '上海市', '中国', '广东省']);

async function extractDocxParagraphs(filePath) {
  const buf = await fs.readFile(filePath);
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) return [];
  const paragraphs = [];
  for (const pMatch of xml.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)) {
    const text = [...pMatch[0].matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)]
      .map((m) => m[1])
      .join('')
      .trim();
    if (text) paragraphs.push(text);
  }
  return paragraphs;
}

function splitParagraphSlices(paragraph, maxLen = 400, stride = 40) {
  if (paragraph.length <= maxLen) return [paragraph];
  const slices = [];
  for (let start = 0; start < paragraph.length; ) {
    const end = Math.min(start + maxLen, paragraph.length);
    slices.push(paragraph.slice(start, end));
    if (end >= paragraph.length) break;
    start = Math.max(start + 1, end - stride);
  }
  return slices;
}

function summarizeEntities(entities) {
  const byGroup = {};
  for (const e of entities) {
    const label = e.entity_group ?? e.entity ?? 'UNKNOWN';
    if (!byGroup[label]) byGroup[label] = [];
    byGroup[label].push(String(e.word ?? '').replace(/^##|^▁/, '').trim());
  }
  return byGroup;
}

async function runModel(name, modelId, options, paragraphs, goldCheck) {
  console.log(`\n=== Running ${name} (${modelId}) ===`);
  const t0 = performance.now();
  const extractor = await pipeline('token-classification', modelId, options);
  const loadMs = Math.round(performance.now() - t0);

  const inferStart = performance.now();
  const allEntities = [];
  for (const para of paragraphs) {
    for (const slice of splitParagraphSlices(para)) {
      const out = await extractor(slice, { ignore_labels: ['O'], aggregation_strategy: 'simple' });
      allEntities.push(...out);
    }
  }
  const totalInferMs = Math.round(performance.now() - inferStart);
  const avgParaMs = paragraphs.length > 0 ? Math.round(totalInferMs / paragraphs.length) : 0;

  console.log(
    `Load: ${loadMs} ms | Paragraphs: ${paragraphs.length} | Total Infer: ${totalInferMs} ms | Avg/Para: ${avgParaMs} ms | Spans: ${allEntities.length}`,
  );
  const summary = summarizeEntities(allEntities);
  for (const [label, words] of Object.entries(summary)) {
    const uniq = [...new Set(words.filter(Boolean))].slice(0, 8);
    console.log(`  [${label}] (${words.length} hits): ${uniq.join(', ')}`);
  }

  if (goldCheck) {
    const foundWords = allEntities.map((e) => String(e.word ?? '').replace(/^##|^▁/, '').trim());
    if (goldCheck.expected) {
      const matched = goldCheck.expected.filter((term) => foundWords.some((w) => w.includes(term) || term.includes(w)));
      const recall = ((matched.length / goldCheck.expected.length) * 100).toFixed(1);
      console.log(`  Gold recall: ${matched.length}/${goldCheck.expected.length} (${recall}%)`);
    }
    if (goldCheck.forbidden) {
      const fps = foundWords.filter((w) => goldCheck.forbidden.has(w));
      const fpRate = allEntities.length > 0 ? ((fps.length / allEntities.length) * 100).toFixed(1) : '0.0';
      console.log(`  Standalone geo FPs: ${fps.length}/${allEntities.length} (${fpRate}%)`);
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const modelsFlagIdx = args.indexOf('--models');
  const selected =
    modelsFlagIdx !== -1 && args[modelsFlagIdx + 1]
      ? new Set(args[modelsFlagIdx + 1].split(',').map((s) => s.trim()))
      : new Set(['zh-cluener', 'en-nym']);

  env.allowLocalModels = true;
  env.allowRemoteModels = true;

  const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const zhDocxPath = path.join(repoRoot, 'test', '综合脱敏测试长文档.docx');
  let zhParagraphs = ZH_FALLBACK_PARAGRAPHS;
  try {
    const extracted = await extractDocxParagraphs(zhDocxPath);
    if (extracted.length > 0) zhParagraphs = extracted;
  } catch {
    console.warn(`[eval-ner] ${zhDocxPath} not found; using built-in Chinese sample paragraphs.`);
  }

  if (selected.has('zh-cluener')) {
    const localModelDir = path.join(repoRoot, 'apps', 'zh', 'public', 'models', 'zh-ner');
    let hasLocal = false;
    try {
      await fs.access(path.join(localModelDir, 'onnx', 'model_quantized.onnx'));
      hasLocal = true;
    } catch {
      hasLocal = false;
    }
    const target = hasLocal ? localModelDir : 'uer/roberta-base-finetuned-cluener2020-chinese';
    await runModel(
      'zh-cluener',
      target,
      hasLocal ? { dtype: 'q8' } : { dtype: 'fp32' },
      zhParagraphs,
      { forbidden: ZH_GOLD_FORBIDDEN_STANDALONE },
    );
  }

  if (selected.has('zh-cheezone')) {
    await runModel(
      'zh-cheezone',
      'CheezOne/pii-detector-chinese-japanese-korean-english-small',
      { dtype: 'q8' },
      zhParagraphs,
      { forbidden: ZH_GOLD_FORBIDDEN_STANDALONE },
    );
  }

  if (selected.has('en-nym')) {
    const localModelDir = path.join(repoRoot, 'apps', 'en', 'public', 'models', 'en-ner');
    let hasLocal = false;
    try {
      await fs.access(path.join(localModelDir, 'onnx', 'model_int8.onnx'));
      hasLocal = true;
    } catch {
      hasLocal = false;
    }
    const target = hasLocal ? localModelDir : 'Wismut/nym-pii-multilingual-small';
    await runModel(
      'en-nym',
      target,
      hasLocal ? { dtype: 'int8' } : { subfolder: 'edge-int8', dtype: 'int8' },
      EN_SAMPLES,
      { expected: EN_GOLD.expected, forbidden: new Set(EN_GOLD.forbiddenStandaloneGeo) },
    );
  }
}

main().catch((err) => {
  console.error('[eval-ner] Evaluation failed:', err);
  process.exitCode = 1;
});
