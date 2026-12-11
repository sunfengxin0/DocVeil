#!/usr/bin/env node
/**
 * Download the quantized English/Multilingual PII NER model for @docveil/pack-en
 * into `apps/en/public/models/en-ner/` formatted for Transformers.js local loading.
 *
 * Usage:
 *   node scripts/prepare-en-ner.mjs [--output ./apps/en/public/models/en-ner] [--force]
 */

import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const BASE_URL = 'https://huggingface.co/Wismut/nym-pii-multilingual-small/resolve/main';

const FILES = [
  { remote: 'edge-int8/config.json', local: 'config.json' },
  { remote: 'edge-int8/tokenizer.json', local: 'tokenizer.json' },
  { remote: 'tokenizer_config.json', local: 'tokenizer_config.json' },
  { remote: 'edge-int8/model_int8.onnx', local: 'onnx/model_int8.onnx' },
];

async function downloadFile(url, destPath, force) {
  await fs.mkdir(path.dirname(destPath), { recursive: true });

  const headRes = await fetch(url, { method: 'HEAD', redirect: 'follow' });
  const expectedSize = Number(headRes.headers.get('content-length') ?? '0');

  if (!force) {
    try {
      const st = await fs.stat(destPath);
      if (st.size > 0 && (expectedSize === 0 || st.size === expectedSize)) {
        console.log(`[prepare-en-ner] Skip existing ${destPath} (${(st.size / 1024 / 1024).toFixed(2)} MB)`);
        return;
      }
    } catch {
      // File missing; proceed with download
    }
  }

  console.log(`[prepare-en-ner] Downloading ${url} -> ${destPath}...`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok || !res.body) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }

  const tmpPath = `${destPath}.tmp`;
  await pipeline(Readable.fromWeb(res.body), createWriteStream(tmpPath));
  await fs.rename(tmpPath, destPath);
  const st = await fs.stat(destPath);
  if (st.size === 0 || (expectedSize > 0 && st.size !== expectedSize)) {
    throw new Error(`Size mismatch for ${destPath}: got ${st.size}, expected ${expectedSize}`);
  }
  console.log(`[prepare-en-ner] Saved ${destPath} (${(st.size / 1024 / 1024).toFixed(2)} MB)`);
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const outIdx = args.indexOf('--output');
  const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const outDir =
    outIdx !== -1 && args[outIdx + 1]
      ? path.resolve(args[outIdx + 1])
      : path.join(repoRoot, 'apps', 'en', 'public', 'models', 'en-ner');

  for (const entry of FILES) {
    await downloadFile(`${BASE_URL}/${entry.remote}`, path.join(outDir, entry.local), force);
  }
  console.log(`[prepare-en-ner] All files ready in ${outDir}`);
}

main().catch((err) => {
  console.error('[prepare-en-ner] Failed:', err);
  process.exitCode = 1;
});
