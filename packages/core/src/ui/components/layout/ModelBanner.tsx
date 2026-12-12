import * as Comlink from 'comlink';
import { useAppStore } from '../../store/useAppStore';
import { getActiveEdition, useMessages } from '../../edition/context';
import { getEngineWorker } from '../../worker/workerClient';
import { Button } from '../ui/button';

let activeLoadPromise: Promise<void> | null = null;

export async function loadLocalNerModel(): Promise<void> {
  if (useAppStore.getState().modelStatus.state === 'ready') return;
  if (activeLoadPromise) return activeLoadPromise;

  const { setModelStatus, bumpNerRevision } = useAppStore.getState();
  const edition = getActiveEdition();
  const metaEnv = (
    import.meta as unknown as {
      env?: { VITE_MODEL_BASE_URL?: string; BASE_URL?: string };
    }
  ).env;
  const envUrl = metaEnv?.VITE_MODEL_BASE_URL?.trim();
  const rawBaseUrl = envUrl || edition.rulePack.defaultModelBaseUrl;
  const appBase = metaEnv?.BASE_URL || '/';
  const baseUrl =
    !envUrl && rawBaseUrl.startsWith('/') && appBase !== '/'
      ? `${appBase.replace(/\/+$/, '')}${rawBaseUrl}`
      : rawBaseUrl;

  setModelStatus({ state: 'downloading', progress: 0, loadedMB: 0, totalMB: 0 });
  activeLoadPromise = (async () => {
    try {
      const worker = getEngineWorker();
      const ok = await worker.initNerModel(
        baseUrl,
        Comlink.proxy((progress: number, loadedMB: number, totalMB: number) => {
          setModelStatus({ state: 'downloading', progress, loadedMB, totalMB });
        }),
      );
      if (ok) {
        setModelStatus({ state: 'ready' });
        bumpNerRevision();
      } else {
        setModelStatus({ state: 'error', message: '' });
      }
    } catch (err) {
      setModelStatus({
        state: 'error',
        message: err instanceof Error ? err.message : '',
      });
    }
  })().finally(() => {
    activeLoadPromise = null;
  });

  return activeLoadPromise;
}

export function ModelBanner() {
  const { modelStatus } = useAppStore();
  const t = useMessages();

  if (modelStatus.state === 'idle' || modelStatus.state === 'ready') {
    return null;
  }

  const isDownloading = modelStatus.state === 'downloading';
  const progress = isDownloading
    ? Math.min(100, Math.max(0, Math.round(modelStatus.progress)))
    : 0;
  const hasTotal = isDownloading && modelStatus.totalMB > 0;
  const totalMBText = hasTotal ? modelStatus.totalMB.toFixed(1) : '';
  const loadedMBText = hasTotal ? modelStatus.loadedMB.toFixed(1) : '';
  const mbDigitsWidth = Math.max(loadedMBText.length, totalMBText.length);

  return (
    <div
      className="relative overflow-hidden border-b border-warning-border bg-warning-subtle px-4 py-1.5 text-[13px] text-warning"
      role={isDownloading ? 'progressbar' : 'status'}
      aria-valuenow={isDownloading ? progress : undefined}
      aria-valuemin={isDownloading ? 0 : undefined}
      aria-valuemax={isDownloading ? 100 : undefined}
    >
      {isDownloading && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-full origin-left bg-warning-border/70 transition-transform duration-200 ease-out"
          style={{ transform: `scaleX(${progress / 100})` }}
        />
      )}

      {isDownloading ? (
        <div className="relative z-10 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
          <span className="font-medium">
            {t.modelLoading}
            {hasTotal ? (
              <span className="ml-1.5 font-mono tabular-nums">
                <span className="inline-block w-[3ch] text-right">{progress}</span>% (
                <span
                  className="inline-block text-right"
                  style={{ width: `${mbDigitsWidth}ch` }}
                >
                  {loadedMBText}
                </span>
                {' / '}
                {totalMBText} MB)
              </span>
            ) : (
              '...'
            )}
          </span>
          <span className="text-warning/90">{t.modelRulesActiveHint}</span>
        </div>
      ) : (
        <div className="relative z-10 flex flex-wrap items-center justify-center gap-3 text-center">
          <span>{t.modelFallback}</span>
          <span className="font-mono text-[13px] text-warning/80">
            ({modelStatus.message || t.modelInitFailedFallback})
          </span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => void loadLocalNerModel()}
            className="border-warning-border bg-card text-warning hover:bg-warning-border/25"
          >
            {t.retry}
          </Button>
        </div>
      )}
    </div>
  );
}
