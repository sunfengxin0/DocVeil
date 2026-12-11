import * as Comlink from 'comlink';
import type { EngineWorkerApi } from '../../worker';

let workerFactory: (() => Worker) | null = null;
let proxyInstance: Comlink.Remote<EngineWorkerApi> | null = null;

export function registerEngineWorkerFactory(factory: () => Worker): void {
  workerFactory = factory;
  proxyInstance = null;
}

export function getEngineWorker(): Comlink.Remote<EngineWorkerApi> {
  if (!proxyInstance) {
    if (!workerFactory) {
      throw new Error(
        'Engine worker factory is not registered. Call registerEngineWorkerFactory() in app entrypoint.',
      );
    }
    const worker = workerFactory();
    proxyInstance = Comlink.wrap<EngineWorkerApi>(worker);
  }
  return proxyInstance;
}
