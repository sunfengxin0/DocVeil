import * as Comlink from 'comlink';
import { runRuleEngine, type RawDetection, type RuleEngineOptions } from '@/engine/rules';
import { LocalNerClient, type NerProgressCallback } from '@/engine/ner/nerClient';
import { resolveConflicts } from '@/engine/merger';

const nerClient = new LocalNerClient();

const workerApi = {
  async initNerModel(modelBaseUrl: string, onProgress?: NerProgressCallback): Promise<boolean> {
    await nerClient.init(modelBaseUrl, onProgress);
    return nerClient.isReady();
  },

  isNerReady(): boolean {
    return nerClient.isReady();
  },

  async analyzeText(
    text: string,
    options: RuleEngineOptions,
    includeNer = true,
  ): Promise<RawDetection[]> {
    const ruleHits = runRuleEngine(text, options);
    const nerHits =
      includeNer && nerClient.isReady()
        ? await nerClient.detect(text, {
            person: options.enabledRules.person,
            organization: options.enabledRules.organization,
            address: options.enabledRules.address,
          })
        : [];

    const whitelistSet = new Set(
      options.whitelist.map((w) => w.trim()).filter((w) => w.length > 0 && !w.startsWith('#')),
    );
    return resolveConflicts([...ruleHits, ...nerHits], whitelistSet);
  },
};

export type EngineWorkerApi = typeof workerApi;

Comlink.expose(workerApi);
