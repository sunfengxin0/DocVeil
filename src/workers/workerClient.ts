import * as Comlink from 'comlink';
import type { EngineWorkerApi } from './engine.worker';

let proxyInstance: Comlink.Remote<EngineWorkerApi> | null = null;

export function getEngineWorker(): Comlink.Remote<EngineWorkerApi> {
  if (!proxyInstance) {
    const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), {
      type: 'module',
    });
    proxyInstance = Comlink.wrap<EngineWorkerApi>(worker);
  }
  return proxyInstance;
}
