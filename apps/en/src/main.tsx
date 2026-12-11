import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  App,
  EditionProvider,
  configureEdition,
  registerEngineWorkerFactory,
} from '@docveil/core/ui';
import { enEditionConfig } from '@docveil/pack-en';
import './index.css';

configureEdition(enEditionConfig);
registerEngineWorkerFactory(
  () => new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' }),
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <EditionProvider config={enEditionConfig}>
      <App />
    </EditionProvider>
  </StrictMode>,
);
