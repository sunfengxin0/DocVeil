#!/usr/bin/env python3
"""
Export and dynamically INT8-quantize the Chinese NER model for @docveil/pack-zh
using HuggingFace Optimum + ONNX Runtime.

Example:
  pip install "optimum[onnxruntime]" transformers torch
  python3 scripts/export-zh-ner.py \
    --model uer/roberta-base-finetuned-cluener2020-chinese \
    --output ./models/zh-ner-int8
"""

import argparse
import shutil
import tempfile
from pathlib import Path

from onnxruntime.quantization import QuantType, quantize_dynamic
from optimum.onnxruntime import ORTModelForTokenClassification
from transformers import AutoTokenizer


def main() -> None:
    parser = argparse.ArgumentParser(description="Export and INT8-quantize Chinese NER model to ONNX.")
    parser.add_argument(
        "--model",
        default="uer/roberta-base-finetuned-cluener2020-chinese",
        help="HuggingFace model ID or local path",
    )
    parser.add_argument(
        "--output",
        default="./apps/zh/public/models/zh-ner",
        help="Output directory formatted for Transformers.js local loading (/models/zh-ner)",
    )
    args = parser.parse_args()

    out_dir = Path(args.output).resolve()
    onnx_dir = out_dir / "onnx"
    onnx_dir.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory() as tmp:
        fp32_dir = Path(tmp) / "fp32"
        print(f"[export-zh-ner] Exporting {args.model} to ONNX...")
        model = ORTModelForTokenClassification.from_pretrained(args.model, export=True)
        tokenizer = AutoTokenizer.from_pretrained(args.model, use_fast=True)
        model.save_pretrained(fp32_dir)
        tokenizer.save_pretrained(out_dir)

        # Copy model config files into output root alongside tokenizer files
        for fname in ("config.json", "special_tokens_map.json", "tokenizer.json", "tokenizer_config.json", "vocab.txt"):
            src = fp32_dir / fname
            if src.exists():
                shutil.copy2(src, out_dir / fname)

        fp32_onnx = fp32_dir / "model.onnx"
        int8_onnx = onnx_dir / "model_quantized.onnx"
        print(f"[export-zh-ner] Applying dynamic INT8 quantization -> {int8_onnx}...")
        quantize_dynamic(
            model_input=str(fp32_onnx),
            model_output=str(int8_onnx),
            weight_type=QuantType.QInt8,
        )

        if not (out_dir / "tokenizer.json").exists():
            raise RuntimeError(f"Missing required tokenizer.json in {out_dir}")
        if not int8_onnx.exists() or int8_onnx.stat().st_size == 0:
            raise RuntimeError(f"Missing quantized ONNX artifact at {int8_onnx}")

        size_mb = int8_onnx.stat().st_size / (1024 * 1024)
        print(f"[export-zh-ner] Done! {int8_onnx} ({size_mb:.1f} MB)")


if __name__ == "__main__":
    main()
