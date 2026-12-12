import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { Trash2, Download, Upload, AlertTriangle, Search, CheckCircle2, X } from 'lucide-react';
import type { CategoryId } from '../../../types';
import { parseImportedGlossaryJson } from '../../../engine/restore';
import { useAppStore } from '../../store/useAppStore';
import { useMappingStore } from '../../store/useMappingStore';
import { formatMessage, useEdition, useMessages } from '../../edition/context';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '../ui/sheet';
import { Button } from '../ui/button';
import { Input } from '../ui/input';

interface ImportNotice {
  tone: 'success' | 'warning' | 'error';
  message: string;
}

export function MappingDrawer() {
  const { mappingDrawerOpen, setMappingDrawerOpen } = useAppStore();
  const { entries, commitEntries, deleteEntry, clearAll } = useMappingStore();
  const { rulePack } = useEdition();
  const [query, setQuery] = useState('');
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [importNotice, setImportNotice] = useState<ImportNotice | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const t = useMessages();

  useEffect(() => {
    if (!mappingDrawerOpen || entries.length === 0) {
      setConfirmingClear(false);
    }
  }, [mappingDrawerOpen, entries.length]);

  useEffect(() => {
    if (!importNotice || importNotice.tone !== 'success') return;
    const timer = setTimeout(() => {
      setImportNotice((cur) => (cur === importNotice ? null : cur));
    }, 5000);
    return () => clearTimeout(timer);
  }, [importNotice]);

  const filtered = entries.filter(
    (e) =>
      e.placeholder.toLowerCase().includes(query.toLowerCase()) ||
      e.original.toLowerCase().includes(query.toLowerCase()),
  );

  const handleExport = () => {
    const payload = { version: 2, entries, columnTransforms: [] };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${t.mappingExportFilenamePrefix}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const raw = await file.text();
      const parsed = parseImportedGlossaryJson(raw, file.name, rulePack);
      if (parsed.entries.length === 0) {
        setImportNotice({ tone: 'warning', message: t.mappingImportNoEntries });
        return;
      }

      const nextCounters: Partial<Record<CategoryId, number>> = {};
      for (const entry of parsed.entries) {
        const numMatch = entry.placeholder.match(/(\d+)\]$/);
        if (numMatch) {
          const val = Number(numMatch[1]);
          nextCounters[entry.category] = Math.max(nextCounters[entry.category] ?? 0, val);
        }
      }

      commitEntries(
        parsed.entries.map((entry) => ({
          original: entry.original,
          normalizedKey: entry.normalizedKey,
          placeholder: entry.placeholder,
          category: entry.category,
        })),
        nextCounters,
      );

      setImportNotice({
        tone: 'success',
        message: formatMessage(t.mappingImportSuccess, { count: parsed.entries.length }),
      });
    } catch {
      setImportNotice({ tone: 'error', message: t.mappingImportInvalid });
    }
  };

  const noticeClassName =
    importNotice?.tone === 'success'
      ? 'border-success-border bg-success-subtle text-success'
      : importNotice?.tone === 'warning'
        ? 'border-warning-border bg-warning-subtle text-warning'
        : 'border-destructive-border bg-destructive-subtle text-destructive';

  return (
    <Sheet
      open={mappingDrawerOpen}
      onOpenChange={(open) => {
        if (!open) {
          setConfirmingClear(false);
          setImportNotice(null);
        }
        setMappingDrawerOpen(open);
      }}
    >
      <SheetContent className="gap-0 p-0">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <span>{t.mappingBook}</span>
            <span className="rounded bg-muted px-1.5 py-0.5 text-[13px] font-medium text-muted-foreground tabular-nums">
              {entries.length}
            </span>
          </SheetTitle>
          <SheetDescription className="sr-only">{t.mappingDrawerDesc}</SheetDescription>
        </SheetHeader>

        <div className="border-b border-warning-border bg-warning-subtle px-4 py-2 text-[13px] leading-relaxed text-warning">
          {t.mappingNotice}
        </div>

        <div className="border-b border-border px-4 py-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.mappingSearchPlaceholder}
              className="pl-8"
            />
          </div>
        </div>

        {importNotice && (
          <div
            role="status"
            className={`flex items-center justify-between gap-2 border-b px-4 py-2 text-[13px] ${noticeClassName}`}
          >
            <div className="flex min-w-0 items-center gap-2">
              {importNotice.tone === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span className="truncate">{importNotice.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setImportNotice(null)}
              aria-label={t.dismissAria}
              className="shrink-0 rounded p-0.5 opacity-80 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <input
          ref={importInputRef}
          type="file"
          accept=".json"
          className="hidden"
          onChange={handleImportFile}
        />

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-1">
          {filtered.length === 0 ? (
            <p className="py-12 text-center text-[13px] text-muted-foreground">
              {t.mappingEmpty}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {filtered.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-2 py-2.5 text-[13px]"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-mono font-medium text-primary">
                      {entry.placeholder}
                    </span>
                    <span className="mx-1.5 text-muted-foreground">→</span>
                    <span className="break-all text-foreground">{entry.original}</span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => deleteEntry(entry.id)}
                    className="text-muted-foreground hover:bg-destructive-subtle hover:text-destructive"
                    title={t.delete}
                    aria-label={t.mappingDeleteAria}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {confirmingClear ? (
          <div className="border-t border-destructive-border bg-destructive-subtle px-4 py-3">
            <div className="flex items-start gap-2 text-[13px] text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formatMessage(t.mappingClearConfirmDesc, { count: entries.length })}</span>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setConfirmingClear(false)}
              >
                {t.cancel}
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="xs"
                onClick={() => {
                  clearAll();
                  setConfirmingClear(false);
                }}
              >
                {t.mappingConfirmClear}
              </Button>
            </div>
          </div>
        ) : (
          <SheetFooter>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="xs" onClick={handleExport}>
                <Download className="h-3.5 w-3.5" />
                {t.exportJson}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => importInputRef.current?.click()}
              >
                <Upload className="h-3.5 w-3.5" />
                {t.importJson}
              </Button>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={entries.length === 0}
              onClick={() => setConfirmingClear(true)}
              className="text-destructive hover:bg-destructive-subtle hover:text-destructive"
            >
              {t.clearMapping}
            </Button>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}
