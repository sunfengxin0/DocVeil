import { useEffect, useState } from 'react';
import { Trash2, Download, Upload, AlertTriangle, Search } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { useMappingStore } from '@/store/useMappingStore';
import { UI_TEXT } from '@/i18n/messages';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function MappingDrawer() {
  const { mappingDrawerOpen, setMappingDrawerOpen, locale } = useAppStore();
  const { entries, deleteEntry, clearAll } = useMappingStore();
  const [query, setQuery] = useState('');
  const [confirmingClear, setConfirmingClear] = useState(false);
  const t = UI_TEXT[locale];

  useEffect(() => {
    if (!mappingDrawerOpen || entries.length === 0) {
      setConfirmingClear(false);
    }
  }, [mappingDrawerOpen, entries.length]);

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
    a.download = `docveil-mapping-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Sheet
      open={mappingDrawerOpen}
      onOpenChange={(open) => {
        if (!open) setConfirmingClear(false);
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
          <SheetDescription className="sr-only">
            {locale === 'zh'
              ? '管理本地保存的敏感词与代号映射记录'
              : 'Manage locally stored redaction placeholder mappings'}
          </SheetDescription>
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
              placeholder={
                locale === 'zh' ? '搜索代号或原文...' : 'Search placeholder or original...'
              }
              className="pl-8"
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-1">
          {filtered.length === 0 ? (
            <p className="py-12 text-center text-[13px] text-muted-foreground">
              {locale === 'zh' ? '暂无映射记录' : 'No mapping entries yet'}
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
                    title={locale === 'zh' ? '删除' : 'Delete'}
                    aria-label={locale === 'zh' ? '删除映射' : 'Delete entry'}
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
              <span>
                {locale === 'zh'
                  ? `确认清空全部 ${entries.length} 条映射？清空后已脱敏文本将无法还原。`
                  : `Clear all ${entries.length} entries? Redacted text can no longer be restored.`}
              </span>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setConfirmingClear(false)}
              >
                {locale === 'zh' ? '取消' : 'Cancel'}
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
                {locale === 'zh' ? '确认清空' : 'Confirm Clear'}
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
              <Button type="button" variant="outline" size="xs">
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
