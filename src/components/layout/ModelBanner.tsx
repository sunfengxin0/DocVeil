import * as Comlink from 'comlink';
import { useAppStore } from '@/store/useAppStore';
import { UI_TEXT } from '@/i18n/messages';
import { getEngineWorker } from '@/workers/workerClient';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';

const DEFAULT_HF_MODEL_BASE_URL =
  'https://huggingface.co/CheezOne/pii-detector-chinese-japanese-korean-english-small/resolve/main';

let activeLoadPromise: Promise<void> | null = null;

export async function loadLocalNerModel(): Promise<void> {
  if (useAppStore.getState().modelStatus.state === 'ready') return;
  if (activeLoadPromise) return activeLoadPromise;

  const { setModelStatus, bumpNerRevision } = useAppStore.getState();
  const baseUrl = import.meta.env.VITE_MODEL_BASE_URL?.trim() || DEFAULT_HF_MODEL_BASE_URL;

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
        setModelStatus({ state: 'error', message: 'NER model initialization returned false' });
      }
    } catch (err) {
      setModelStatus({
        state: 'error',
        message: err instanceof Error ? err.message : 'Failed to load model',
      });
    }
  })().finally(() => {
    activeLoadPromise = null;
  });

  return activeLoadPromise;
}

export function ModelBanner() {
  const { modelStatus, locale } = useAppStore();
  const t = UI_TEXT[locale];

  if (modelStatus.state === 'idle' || modelStatus.state === 'ready') {
    return null;
  }

  return (
    <div className="flex items-center justify-between border-b border-warning-border bg-warning-subtle px-4 py-1.5 text-[13px] text-warning">
      {modelStatus.state === 'downloading' ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-medium tabular-nums">
            {modelStatus.totalMB > 0
              ? `${t.modelLoading} ${modelStatus.progress}% (${modelStatus.loadedMB} / ${modelStatus.totalMB} MB)`
              : `${t.modelLoading}...`}
          </span>
          <Progress
            value={modelStatus.progress}
            className="w-36 bg-warning-border/60"
            indicatorClassName="bg-warning"
          />
          <span className="text-warning/90">
            {locale === 'zh'
              ? '下载完成前已可直接使用规则与词库识别'
              : 'Rules & dictionary active while loading'}
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <span>{t.modelFallback}</span>
          {modelStatus.message && (
            <span className="font-mono text-[13px] text-warning/80">({modelStatus.message})</span>
          )}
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
