import { useMemo, useState } from 'react';
import { Copy, Check, Eraser } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { useMappingStore } from '@/store/useMappingStore';
import { scanRestoreTokens } from '@/engine/restore';
import { UI_TEXT } from '@/i18n/messages';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

export function RestorePage() {
  const locale = useAppStore((s) => s.locale);
  const entries = useMappingStore((s) => s.entries);
  const [inputText, setInputText] = useState('');
  const [fullwidthCompat, setFullwidthCompat] = useState(true);
  const [disabledPlaceholders, setDisabledPlaceholders] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);
  const t = UI_TEXT[locale];

  const matches = useMemo(
    () => scanRestoreTokens(inputText, entries, fullwidthCompat),
    [inputText, entries, fullwidthCompat],
  );

  const grouped = useMemo(() => {
    const map = new Map<
      string,
      { placeholder: string; original: string | null; matched: boolean; count: number }
    >();
    for (const m of matches) {
      const cur = map.get(m.canonicalPlaceholder);
      if (cur) {
        cur.count += 1;
      } else {
        map.set(m.canonicalPlaceholder, {
          placeholder: m.canonicalPlaceholder,
          original: m.original,
          matched: m.matched,
          count: 1,
        });
      }
    }
    return [...map.values()];
  }, [matches]);

  const restoredText = useMemo(() => {
    let cursor = 0;
    let out = '';
    for (const m of matches) {
      if (m.start < cursor) continue;
      out += inputText.slice(cursor, m.start);
      const shouldRestore =
        m.matched && m.original !== null && !disabledPlaceholders.has(m.canonicalPlaceholder);
      out += shouldRestore ? m.original : m.rawToken;
      cursor = m.end;
    }
    return out + inputText.slice(cursor);
  }, [inputText, matches, disabledPlaceholders]);

  const togglePlaceholder = (placeholder: string) => {
    setDisabledPlaceholders((prev) => {
      const next = new Set(prev);
      if (next.has(placeholder)) next.delete(placeholder);
      else next.add(placeholder);
      return next;
    });
  };

  return (
    <div className="grid h-full grid-cols-1 lg:grid-cols-2">
      <section className="flex min-h-0 flex-col border-b border-border bg-card lg:border-r lg:border-b-0">
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-border px-4 text-[13px]">
          <label className="flex cursor-pointer items-center gap-2 text-foreground select-none">
            <Switch
              checked={fullwidthCompat}
              onCheckedChange={(checked) => setFullwidthCompat(checked)}
            />
            <span>{t.fullwidthCompat}</span>
          </label>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={!inputText}
            onClick={() => setInputText('')}
          >
            <Eraser className="h-3.5 w-3.5" />
            {t.clear}
          </Button>
        </div>

        <div className="min-h-0 flex-1 border-b border-border p-4">
          <textarea
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={t.restorePlaceholder}
            className="h-full w-full resize-none bg-transparent text-sm leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
          />
        </div>

        <div className="max-h-56 overflow-y-auto bg-muted/40 px-4 py-3">
          {grouped.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">
              {locale === 'zh' ? '尚未检测到可还原代号' : 'No placeholders detected yet'}
            </p>
          ) : (
            <ul className="divide-y divide-border text-[13px]">
              {grouped.map((item) => {
                const isChecked = item.matched && !disabledPlaceholders.has(item.placeholder);
                return (
                  <li key={item.placeholder} className="flex items-center justify-between py-2">
                    <label
                      className={cn(
                        'flex items-center gap-2.5',
                        item.matched ? 'cursor-pointer' : 'cursor-not-allowed opacity-75',
                      )}
                    >
                      <Checkbox
                        disabled={!item.matched}
                        checked={isChecked}
                        onCheckedChange={() => togglePlaceholder(item.placeholder)}
                      />
                      <span className="font-mono font-medium text-primary">{item.placeholder}</span>
                      <span className="text-muted-foreground">→</span>
                      <span className={item.matched ? 'text-foreground' : 'font-medium text-warning'}>
                        {item.matched ? item.original : locale === 'zh' ? '未匹配' : 'Unmatched'}
                      </span>
                    </label>
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[13px] text-muted-foreground tabular-nums">
                      ×{item.count}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <section className="flex min-h-0 flex-col bg-background">
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-border bg-card px-4 text-[13px] text-muted-foreground">
          <span className="font-medium text-foreground">
            {locale === 'zh' ? '还原预览' : 'Restored preview'}
          </span>
          <span className="tabular-nums">
            {matches.filter((m) => m.matched).length} / {matches.length}
          </span>
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-4">
          {restoredText ? (
            <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-foreground">
              {restoredText}
            </pre>
          ) : (
            <p className="text-sm text-muted-foreground">
              {locale === 'zh'
                ? '还原后的完整内容将在此实时预览...'
                : 'Restored text preview will appear here...'}
            </p>
          )}
        </div>

        <div className="flex justify-end border-t border-border bg-card px-4 py-2.5">
          <Button
            type="button"
            size="sm"
            disabled={!restoredText}
            onClick={async () => {
              await navigator.clipboard.writeText(restoredText);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {t.copyRestored}
          </Button>
        </div>
      </section>
    </div>
  );
}
