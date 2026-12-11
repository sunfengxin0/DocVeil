import * as Comlink from 'comlink';
import { createEngineWorkerApi } from '@docveil/core/worker';
import { packEn } from '@docveil/pack-en';

Comlink.expose(createEngineWorkerApi(packEn));
