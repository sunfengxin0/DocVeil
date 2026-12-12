import { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Eraser,
  FileText,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  X,
} from 'lucide-react';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { getDocumentFileKind, resolveItemKind } from '../../../engine/documents/textDocumentProcessor';
import { selectActiveDocx, useAppStore } from '../../store/useAppStore';
import { formatMessage, useMessages } from '../../edition/context';
import { cn } from '../../lib/utils';

const MAX_FILE_BYTES = 30 * 1024 * 1024;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface DocxBatchSidebarProps {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

/**
 * Narrow left file-batch sidebar for Word (.docx) batch mode (ADR-0003).
 * Replaces the permanent 50/50 split source pane so the structured review pane
 * gets full reading width while keeping batch navigation clear and consistent with RestorePage.
 */
export function DocxBatchSidebar({
  collapsed = false,
  onToggleCollapse,
}: DocxBatchSidebarProps) {
  const appendInputRef = useRef<HTMLInputElement>(null);
  const t = useMessages();
  const {
    inputMode,
    docxBatch,
    activeDocxId,
    addDocxFiles,
    setActiveDocxId,
    removeDocxFile,
    clearWorkbench,
  } = useAppStore();

  const activeDocx = selectActiveDocx({ inputMode, docxBatch, activeDocxId });

  const [isDragOver, setIsDragOver] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((cur) => (cur === msg ? null : cur));
    }, 5000);
  };

  const handleIncomingDocx = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const validDocx: File[] = [];
    const legacyDocNames: string[] = [];
    const oversizedNames: string[] = [];
    const unsupportedNames: string[] = [];

    for (const file of files) {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (file.size > MAX_FILE_BYTES) {
        oversizedNames.push(file.name);
        continue;
      }
      if (ext === 'doc') {
        legacyDocNames.push(file.name);
        continue;
      }
      if (!getDocumentFileKind(file.name)) {
        unsupportedNames.push(file.name);
        continue;
      }
      validDocx.push(file);
    }

    const warnings: string[] = [];
    if (legacyDocNames.length > 0) {
      warnings.push(
        formatMessage(t.warnLegacyDoc, { files: legacyDocNames.join(t.listSeparator) }),
      );
    }
    if (oversizedNames.length > 0) {
      warnings.push(
        formatMessage(t.warnOversized, { files: oversizedNames.join(t.listSeparator) }),
      );
    }
    if (unsupportedNames.length > 0) {
      warnings.push(
        formatMessage(t.warnOnlyDocBatchAppend, {
          files: unsupportedNames.join(t.listSeparator),
        }),
      );
    }

    if (warnings.length > 0) {
      showNotice(warnings.join('; '));
    }

    if (validDocx.length === 0) return;

    const loaded: Array<{ name: string; size: number; buffer: ArrayBuffer }> = [];
    for (const file of validDocx) {
      const buffer = await file.arrayBuffer();
      loaded.push({ name: file.name, size: file.size, buffer });
    }
    if (loaded.length > 0) {
      const addedIds = addDocxFiles(loaded);
      if (addedIds[0]) {
        setActiveDocxId(addedIds[0]);
      }
    }
  };

  const totalMasked = docxBatch.reduce(
    (sum, doc) => sum + doc.spans.filter((s) => s.enabled).length,
    0,
  );

  return (
    <aside
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setIsDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        if (e.dataTransfer.files?.length) {
          void handleIncomingDocx(e.dataTransfer.files);
        }
      }}
      className={cn(
        'flex min-h-0 flex-col border-b border-border bg-card lg:border-r lg:border-b-0',
        isDragOver && 'bg-accent/25 ring-2 ring-primary/40 ring-inset',
      )}
    >
      <input
        ref={appendInputRef}
        type="file"
        multiple
        accept=".docx,.md,.markdown,.txt"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleIncomingDocx(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Top toolbar */}
      {collapsed ? (
        <>
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-border px-3 lg:justify-center lg:px-0">
            <div className="flex items-center gap-1.5 lg:hidden">
              <span className="text-[13px] font-semibold text-foreground">
                {t.docxBatchSidebarTitle}
              </span>
              <span className="rounded bg-muted px-1.5 py-0 font-mono text-[13px] text-muted-foreground tabular-nums">
                {docxBatch.length}
              </span>
            </div>
            {onToggleCollapse && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={onToggleCollapse}
                title={t.docxSidebarExpandAria}
                aria-label={t.docxSidebarExpandAria}
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </Button>
            )}
          </div>

          <div className="hidden min-h-0 flex-1 flex-col items-center gap-2 overflow-y-auto py-2.5 lg:flex">
            <span
              className="rounded bg-muted px-1.5 py-0.5 font-mono text-[13px] leading-none font-medium text-muted-foreground tabular-nums"
              title={formatMessage(t.docxBatchFilesTitle, { count: docxBatch.length })}
            >
              {docxBatch.length}
            </span>
            <div className="flex flex-col items-center gap-1">
              {docxBatch.map((doc) => {
                const isActive = doc.id === activeDocx?.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setActiveDocxId(doc.id)}
                    title={doc.name}
                    aria-label={doc.name}
                    className={cn(
                      'flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border transition-colors duration-150',
                      isActive
                        ? 'border-primary/40 bg-accent/60 text-primary'
                        : 'border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                    )}
                  >
                    {doc.status === 'parsing' || doc.status === 'detecting' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                    ) : doc.status === 'error' ? (
                      <AlertCircle className="h-3.5 w-3.5 text-destructive" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="flex h-11 shrink-0 items-center justify-between gap-1.5 border-b border-border px-3">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-[13px] font-semibold text-foreground">
                {t.docxBatchSidebarTitle}
              </span>
              <span className="shrink-0 rounded bg-muted px-1.5 py-0 font-mono text-[13px] text-muted-foreground tabular-nums">
                {docxBatch.length}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => appendInputRef.current?.click()}
                className="text-primary hover:bg-accent hover:text-accent-foreground"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.docxAddShort}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setConfirmClearOpen(true)}
                title={t.docxClearButtonTitle}
                aria-label={t.docxClearButtonTitle}
                className="h-7 w-7 text-muted-foreground hover:text-destructive"
              >
                <Eraser className="h-3.5 w-3.5" />
              </Button>
              {onToggleCollapse && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={onToggleCollapse}
                  title={t.docxSidebarCollapseAria}
                  aria-label={t.docxSidebarCollapseAria}
                  className="h-7 w-7 text-muted-foreground hover:text-foreground"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          {/* Non-blocking import warning */}
          {notice && (
            <div className="flex items-start justify-between gap-2 border-b border-warning-border bg-warning-subtle px-3 py-2 text-[13px] text-warning">
              <span className="leading-snug">{notice}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="mt-0.5 shrink-0 cursor-pointer opacity-75 hover:opacity-100"
                aria-label={t.dismissAria}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Vertical file list */}
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            <ul className="space-y-1">
              {docxBatch.map((doc) => {
                const isActive = doc.id === activeDocx?.id;
                const enabledCount = doc.spans.filter((s) => s.enabled).length;
                const totalCount = doc.spans.length;

                return (
                  <li key={doc.id}>
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setActiveDocxId(doc.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setActiveDocxId(doc.id);
                        }
                      }}
                      className={cn(
                        'group flex cursor-pointer items-start gap-2 rounded-md border px-2.5 py-2 transition-colors duration-150',
                        isActive
                          ? 'border-primary/40 bg-accent/60 text-foreground'
                          : 'border-transparent bg-transparent text-foreground hover:bg-muted/60',
                      )}
                    >
                      <div className="mt-0.5 shrink-0">
                        {doc.status === 'parsing' || doc.status === 'detecting' ? (
                          <Loader2 className="h-4 w-4 animate-spin text-primary" />
                        ) : doc.status === 'error' ? (
                          <AlertCircle className="h-4 w-4 text-destructive" />
                        ) : (
                          <FileText
                            className={cn(
                              'h-4 w-4',
                              isActive ? 'text-primary' : 'text-muted-foreground',
                            )}
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div
                          className={cn(
                            'truncate text-[13px] leading-snug',
                            isActive ? 'font-semibold text-foreground' : 'font-medium text-foreground',
                          )}
                          title={doc.name}
                        >
                          {doc.name}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] text-muted-foreground tabular-nums">
                          <span className="rounded bg-muted px-1 py-0 font-mono text-[13px] font-medium uppercase text-muted-foreground">
                            {resolveItemKind(doc)}
                          </span>
                          <span>{formatFileSize(doc.size)}</span>
                          {doc.status === 'ready' && (
                            <span
                              className={cn(
                                'rounded px-1.5 py-0 font-mono text-[13px]',
                                isActive
                                  ? 'bg-primary/12 text-primary'
                                  : 'bg-muted text-muted-foreground',
                              )}
                            >
                              {enabledCount}/{totalCount}
                            </span>
                          )}
                          {doc.status === 'error' && (
                            <span className="text-destructive">{t.docxFailedShort}</span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeDocxFile(doc.id);
                        }}
                        title={t.docxRemoveDocAria}
                        aria-label={t.docxRemoveDocAria}
                        className="mt-0.5 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100 hover:bg-destructive-subtle hover:text-destructive focus-visible:opacity-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Footer summary & return to text mode */}
          <div className="space-y-2 border-t border-border bg-muted/40 px-3 py-2.5 text-[13px] text-muted-foreground">
            <div className="flex items-center justify-between tabular-nums">
              <span>{t.docxBatchTotalMasked}</span>
              <span className="font-mono font-medium text-foreground">{totalMasked}</span>
            </div>
            <p className="leading-relaxed">{t.docxBatchSidebarHint}</p>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setConfirmClearOpen(true)}
              className="w-full justify-start px-1.5 text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t.docxBackToText}
            </Button>
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirmClearOpen}
        title={t.docxClearBatchTitle}
        description={t.docxClearBatchDesc}
        cancelLabel={t.cancel}
        confirmLabel={t.docxClearBatchConfirm}
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={() => {
          setConfirmClearOpen(false);
          clearWorkbench();
        }}
      />
    </aside>
  );
}
