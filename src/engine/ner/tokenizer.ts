export interface TokenChunk {
  inputIds: number[];
  attentionMask: number[];
  tokenTypeIds: number[];
  /** Character [start, end) in the original paragraph for each token; null for special tokens */
  offsets: Array<[number, number] | null>;
}

interface HfTokenizerJson {
  model?: {
    type?: string;
    vocab?: Record<string, number> | Array<[string, number]>;
    unk_token?: string;
    continuing_subword_prefix?: string;
  };
  added_tokens?: Array<{ id: number; content: string; special?: boolean }>;
}

/**
 * Lightweight browser-native tokenizer reading HuggingFace `tokenizer.json`
 * (supports WordPiece and Unigram/SentencePiece vocabs) with exact character offsets
 * and <=500 token sliding-window chunking for long paragraphs.
 */
export class SimpleHfTokenizer {
  private vocab = new Map<string, number>();
  private clsId = 101;
  private sepId = 102;
  private unkId = 100;
  private subwordPrefix = '##';
  private isSentencePiece = false;

  constructor(raw: HfTokenizerJson) {
    const model = raw.model;
    if (model?.vocab) {
      if (Array.isArray(model.vocab)) {
        // Unigram / SentencePiece format: [[token, score], ...]
        this.isSentencePiece = true;
        this.subwordPrefix = '';
        model.vocab.forEach(([tok], idx) => this.vocab.set(tok, idx));
      } else {
        for (const [tok, id] of Object.entries(model.vocab)) {
          this.vocab.set(tok, id);
        }
      }
    }

    if (model?.continuing_subword_prefix) {
      this.subwordPrefix = model.continuing_subword_prefix;
    }

    if (raw.added_tokens) {
      for (const tok of raw.added_tokens) {
        this.vocab.set(tok.content, tok.id);
      }
    }

    // Detect SentencePiece / Gemma-style BPE using '▁' word-start prefix
    if (!this.isSentencePiece) {
      let spCount = 0;
      for (const tok of this.vocab.keys()) {
        if (tok.startsWith('▁')) {
          spCount += 1;
          if (spCount >= 5) {
            this.isSentencePiece = true;
            this.subwordPrefix = '';
            break;
          }
        }
      }
    }

    this.clsId =
      this.vocab.get('[CLS]') ??
      this.vocab.get('<s>') ??
      this.vocab.get('<bos>') ??
      this.vocab.get('<cls>') ??
      101;
    this.sepId =
      this.vocab.get('[SEP]') ??
      this.vocab.get('</s>') ??
      this.vocab.get('<eos>') ??
      this.vocab.get('<sep>') ??
      102;
    this.unkId =
      this.vocab.get(model?.unk_token ?? '[UNK]') ??
      this.vocab.get('<unk>') ??
      100;
  }

  /**
   * Tokenizes text into overlapping chunks of at most `maxTokens` (default 500).
   */
  encodeChunks(text: string, maxTokens = 500, stride = 64): TokenChunk[] {
    const { ids, offsets } = this.tokenizeWithOffsets(text);
    const maxBody = maxTokens - 2; // reserve [CLS] and [SEP]
    if (ids.length === 0) return [];

    const chunks: TokenChunk[] = [];
    let start = 0;

    while (start < ids.length) {
      const end = Math.min(start + maxBody, ids.length);
      const sliceIds = ids.slice(start, end);
      const sliceOffsets = offsets.slice(start, end);

      const inputIds = [this.clsId, ...sliceIds, this.sepId];
      const attentionMask = new Array<number>(inputIds.length).fill(1);
      const tokenTypeIds = new Array<number>(inputIds.length).fill(0);

      chunks.push({
        inputIds,
        attentionMask,
        tokenTypeIds,
        offsets: [null, ...sliceOffsets, null],
      });

      if (end >= ids.length) break;
      start = Math.max(start + 1, end - stride);
    }

    return chunks;
  }

  private tokenizeWithOffsets(text: string): {
    ids: number[];
    offsets: Array<[number, number]>;
  } {
    const ids: number[] = [];
    const offsets: Array<[number, number]> = [];
    // Split into CJK chars, Latin/digit words, or punctuation while keeping exact char offsets
    const segmentRegex = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|[A-Za-z0-9]+|[^\s]/g;
    let match: RegExpExecArray | null;

    while ((match = segmentRegex.exec(text)) !== null) {
      const tokenStr = match[0];
      const segStart = match.index;
      const segEnd = segStart + tokenStr.length;

      if (this.isSentencePiece) {
        const spDirect = this.vocab.get(`▁${tokenStr}`) ?? this.vocab.get(tokenStr);
        if (spDirect !== undefined) {
          ids.push(spDirect);
          offsets.push([segStart, segEnd]);
          continue;
        }
      } else {
        const direct = this.vocab.get(tokenStr) ?? this.vocab.get(tokenStr.toLowerCase());
        if (direct !== undefined) {
          ids.push(direct);
          offsets.push([segStart, segEnd]);
          continue;
        }
      }

      // Greedy longest-match subword fallback
      let pos = 0;
      while (pos < tokenStr.length) {
        let end = tokenStr.length;
        let foundId: number | undefined;

        while (end > pos) {
          const piece = tokenStr.slice(pos, end);
          const candidates =
            pos === 0
              ? this.isSentencePiece
                ? [`▁${piece}`, piece, piece.toLowerCase()]
                : [piece, piece.toLowerCase()]
              : [`${this.subwordPrefix}${piece}`, `${this.subwordPrefix}${piece.toLowerCase()}`, piece];

          for (const cand of candidates) {
            const id = this.vocab.get(cand);
            if (id !== undefined) {
              foundId = id;
              break;
            }
          }
          if (foundId !== undefined) break;
          end -= 1;
        }

        if (foundId === undefined) {
          ids.push(this.unkId);
          offsets.push([segStart + pos, segStart + pos + 1]);
          pos += 1;
        } else {
          ids.push(foundId);
          offsets.push([segStart + pos, segStart + end]);
          pos = end;
        }
      }
    }

    return { ids, offsets };
  }
}
