import { ShieldCheck, BookKey, Globe } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { useMappingStore } from '@/store/useMappingStore';
import { UI_TEXT } from '@/i18n/messages';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { ActiveView } from '@/types';

export function TopNav() {
  const { activeView, locale, setActiveView, toggleLocale, setMappingDrawerOpen, setPrivacyModalOpen } =
    useAppStore();
  const mappingCount = useMappingStore((s) => s.entries.length);
  const t = UI_TEXT[locale];

  const navItems: Array<{ id: ActiveView; label: string; mobileLabel: string }> = [
    { id: 'workbench', label: t.navWorkbench, mobileLabel: locale === 'zh' ? '工作台' : t.navWorkbench },
    { id: 'restore', label: t.navRestore, mobileLabel: locale === 'zh' ? '还原' : t.navRestore },
    { id: 'rules', label: t.navRules, mobileLabel: locale === 'zh' ? '规则' : t.navRules },
  ];

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-2 sm:gap-5">
        <button
          type="button"
          onClick={() => setActiveView('workbench')}
          aria-label="DocVeil"
          className="flex shrink-0 items-center gap-2 rounded-md py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 cursor-pointer"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <span className="hidden text-base font-semibold tracking-tight text-foreground sm:inline">
            DocVeil
          </span>
          {locale === 'zh' && (
            <span className="hidden text-[13px] font-medium text-muted-foreground sm:inline">
              隐墨
            </span>
          )}
        </button>

        <nav
          className="flex min-w-0 items-center gap-0.5 overflow-x-auto sm:gap-1"
          aria-label="Primary navigation"
        >
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'shrink-0 whitespace-nowrap rounded-md px-2 py-1.5 text-[13px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 sm:px-3 sm:text-sm cursor-pointer',
                  active
                    ? 'bg-accent font-medium text-accent-foreground'
                    : 'font-medium text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <span className="sm:hidden">{item.mobileLabel}</span>
                <span className="hidden sm:inline">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={toggleLocale}
              className="h-8 px-2 text-foreground sm:px-2.5"
              aria-label={locale === 'zh' ? 'Switch to English' : '切换为中文'}
            >
              <Globe className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="hidden sm:inline">{locale === 'zh' ? '中 / EN' : 'EN / 中'}</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {locale === 'zh' ? '切换界面语言 (中 / EN)' : 'Switch language (EN / 中)'}
          </TooltipContent>
        </Tooltip>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setMappingDrawerOpen(true)}
          className="h-8 gap-1.5 px-2 sm:px-2.5"
          aria-label={t.mappingBook}
        >
          <BookKey className="h-3.5 w-3.5 text-primary" />
          <span className="hidden sm:inline">{t.mappingBook}</span>
          <span className="rounded bg-muted px-1.5 py-0.5 text-[13px] leading-none font-medium text-foreground tabular-nums">
            {mappingCount}
          </span>
        </Button>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPrivacyModalOpen(true)}
              className="h-8 gap-1.5 rounded-full border-success-border bg-success-subtle px-2.5 text-success hover:bg-success-subtle/80 hover:text-success"
              aria-label={t.localRunning}
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-success" />
              <span className="hidden md:inline">{t.localRunning}</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {locale === 'zh' ? '查看 100% 本地运行验证方式' : 'How to verify 100% local execution'}
          </TooltipContent>
        </Tooltip>
      </div>
    </header>
  );
}
