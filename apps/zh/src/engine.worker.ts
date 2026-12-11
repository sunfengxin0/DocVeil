import * as Comlink from 'comlink';
import { createEngineWorkerApi } from '@docveil/core/worker';
import { packZh } from '@docveil/pack-zh';

Comlink.expose(createEngineWorkerApi(packZh));
