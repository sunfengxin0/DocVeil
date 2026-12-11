import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  App,
  EditionProvider,
  configureEdition,
  registerEngineWorkerFactory,
} from '@docveil/core/ui';
import { zhEditionConfig } from '@docveil/pack-zh';
import './index.css';

configureEdition(zhEditionConfig);
registerEngineWorkerFactory(
  () => new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' }),
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <EditionProvider config={zhEditionConfig}>
      <App />
    </EditionProvider>
  </StrictMode>,
);
