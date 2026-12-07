interface AcNode {
  children: Map<string, number>;
  fail: number;
  outputs: string[];
}

export interface AcMatch {
  start: number;
  end: number;
  term: string;
}

/**
 * Lightweight O(n + m) Aho-Corasick multi-pattern automaton
 * for custom sensitive terms and official 56 Chinese ethnic group names.
 */
export class AhoCorasick {
  private nodes: AcNode[] = [{ children: new Map(), fail: 0, outputs: [] }];

  constructor(patterns: string[]) {
    for (const raw of patterns) {
      const term = raw.trim();
      if (!term) continue;
      this.insert(term);
    }
    this.buildFailureLinks();
  }

  private insert(term: string): void {
    let state = 0;
    for (const ch of term) {
      let next = this.nodes[state].children.get(ch);
      if (next === undefined) {
        next = this.nodes.length;
        this.nodes.push({ children: new Map(), fail: 0, outputs: [] });
        this.nodes[state].children.set(ch, next);
      }
      state = next;
    }
    if (!this.nodes[state].outputs.includes(term)) {
      this.nodes[state].outputs.push(term);
    }
  }

  private buildFailureLinks(): void {
    const queue: number[] = [];
    for (const next of this.nodes[0].children.values()) {
      this.nodes[next].fail = 0;
      queue.push(next);
    }

    let head = 0;
    while (head < queue.length) {
      const current = queue[head++];
      for (const [ch, next] of this.nodes[current].children.entries()) {
        queue.push(next);
        let fallback = this.nodes[current].fail;
        while (fallback !== 0 && !this.nodes[fallback].children.has(ch)) {
          fallback = this.nodes[fallback].fail;
        }
        const failTarget = this.nodes[fallback].children.get(ch) ?? 0;
        this.nodes[next].fail = failTarget;
        if (this.nodes[failTarget].outputs.length > 0) {
          this.nodes[next].outputs.push(...this.nodes[failTarget].outputs);
        }
      }
    }
  }

  search(text: string): AcMatch[] {
    if (this.nodes.length <= 1 || !text) return [];
    const matches: AcMatch[] = [];
    let state = 0;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      while (state !== 0 && !this.nodes[state].children.has(ch)) {
        state = this.nodes[state].fail;
      }
      state = this.nodes[state].children.get(ch) ?? 0;

      const outputs = this.nodes[state].outputs;
      if (outputs.length > 0) {
        for (const term of outputs) {
          matches.push({
            start: i - term.length + 1,
            end: i + 1,
            term,
          });
        }
      }
    }
    return matches;
  }
}
