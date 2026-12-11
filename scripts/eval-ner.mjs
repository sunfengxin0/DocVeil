#!/usr/bin/env node
/**
 * Evaluation harness for Chinese & English NER models used across DocVeil / 隐墨.
 *
 * Compares:
 *   1. uer/roberta-base-finetuned-cluener2020-chinese (or ./models/zh-ner-int8)
 *   2. CheezOne/bert-base-chinese-ner (baseline)
 *   3. Wismut/nym-pii-multilingual-small (edge-int8/model.onnx)
 *
 * Usage:
 *   node scripts/eval-ner.mjs [--models zh-cluener,zh-cheezone,en-nym]
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import JSZip from 'jszip';

const require = createRequire(new URL('../packages/pack-zh/package.json', import.meta.url));
const { pipeline, env } = require('@huggingface/transformers');

const EN_SAMPLES = [
  'Johnathan Miller signed the Master Services Agreement on behalf of Acme Robotics Inc. at 742 Evergreen Terrace, Springfield, IL 62704.',
  'Please forward all wire confirmations to Clara Vance (Northbridge Capital Partners LLP, 100 Bishopsgate, London EC2N 4AG).',
  'Dr. Mateo Alvarez leads Clinical Operations at BioVanguard Therapeutics Ltd. in Cambridge, Massachusetts.',
];

async function extractDocxText(filePath) {
  const buf = await fs.readFile(filePath);
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) return '';
  return [...xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)]
    .map((m) => m[1])
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function summarizeEntities(entities) {
  const byGroup = {};
  for (const e of entities) {
    const label = e.entity_group ?? e.entity ?? 'UNKNOWN';
    if (!byGroup[label]) byGroup[label] = [];
    byGroup[label].push(String(e.word ?? '').replace(/^##/, ''));
  }
  return byGroup;
}

async function runModel(name, modelId, options, texts) {
  console.log(`\n=== Running ${name} (${modelId}) ===`);
  const t0 = performance.now();
  const extractor = await pipeline('token-classification', modelId, options);
  const loadMs = Math.round(performance.now() - t0);

  const t1 = performance.now();
  const allEntities = [];
  for (const text of texts) {
    const chunk = text.slice(0, 1200);
    const out = await extractor(chunk, { ignore_labels: ['O'], aggregation_strategy: 'simple' });
    allEntities.push(...out);
  }
  const inferMs = Math.round(performance.now() - t1);

  console.log(`Load: ${loadMs} ms | Infer: ${inferMs} ms | Total spans: ${allEntities.length}`);
  const summary = summarizeEntities(allEntities);
  for (const [label, words] of Object.entries(summary)) {
    const uniq = [...new Set(words)].slice(0, 8);
    console.log(`  [${label}] (${words.length} hits): ${uniq.join(', ')}`);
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
  let zhTexts = [
    '张伟在北京市海淀区中关村南大街27号华为技术有限公司研发中心签署合同，联系人李娜位于上海市浦东新区张江科学城。',
  ];
  try {
    const extracted = await extractDocxText(zhDocxPath);
    if (extracted.length > 0) zhTexts = [extracted];
  } catch {
    console.warn(`[eval-ner] ${zhDocxPath} not found; using built-in Chinese sample.`);
  }

  if (selected.has('zh-cluener')) {
    const localModelDir = path.join(repoRoot, 'models', 'zh-ner-int8');
    let hasLocal = false;
    try {
      await fs.access(path.join(localModelDir, 'onnx', 'model_quantized.onnx'));
      hasLocal = true;
    } catch {
      hasLocal = false;
    }
    const target = hasLocal ? localModelDir : 'uer/roberta-base-finetuned-cluener2020-chinese';
    await runModel('zh-cluener', target, hasLocal ? { dtype: 'q8' } : { dtype: 'fp32' }, zhTexts);
  }

  if (selected.has('zh-cheezone')) {
    await runModel(
      'zh-cheezone',
      'CheezOne/bert-base-chinese-ner',
      { dtype: 'q8' },
      zhTexts,
    );
  }

  if (selected.has('en-nym')) {
    await runModel(
      'en-nym',
      'Wismut/nym-pii-multilingual-small',
      { subfolder: 'edge-int8', model_file_name: 'model', dtype: 'fp32' },
      EN_SAMPLES,
    );
  }
}

main().catch((err) => {
  console.error('[eval-ner] Evaluation failed:', err);
  process.exitCode = 1;
});
