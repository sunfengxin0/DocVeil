import { BookKey, Globe } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useMappingStore } from '../../store/useMappingStore';
import { useEdition, useMessages } from '../../edition/context';
import { Button } from '../ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { cn } from '../../lib/utils';
import type { ActiveView } from '../../../types';

export function TopNav() {
  const { activeView, setActiveView, toggleLocale, setMappingDrawerOpen, setPrivacyModalOpen } =
    useAppStore();
  const mappingCount = useMappingStore((s) => s.entries.length);
  const edition = useEdition();
  const t = useMessages();
  const hasMultipleLocales =
    Boolean(edition.locales) && Object.keys(edition.locales!).length > 1;
  const metaEnv = (
    import.meta as unknown as {
      env?: { VITE_EDITION_SWITCH_URL?: string; VITE_EDITION_SWITCH_LABEL?: string };
    }
  ).env;
  const editionSwitchUrl = metaEnv?.VITE_EDITION_SWITCH_URL?.trim();
  const editionSwitchLabel = metaEnv?.VITE_EDITION_SWITCH_LABEL?.trim();

  const navItems: Array<{ id: ActiveView; label: string; mobileLabel: string }> = [
    { id: 'workbench', label: t.navWorkbench, mobileLabel: t.navWorkbenchMobile },
    { id: 'restore', label: t.navRestore, mobileLabel: t.navRestoreMobile },
    { id: 'rules', label: t.navRules, mobileLabel: t.navRulesMobile },
  ];

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-2 sm:gap-5">
        <button
          type="button"
          onClick={() => setActiveView('workbench')}
          aria-label={t.brandAriaLabel}
          className="flex shrink-0 items-center gap-2 rounded-md py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 cursor-pointer"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <svg
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
              className="h-4 w-4"
            >
              <path
                d="M3.5 2h6l3 3v9a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Z"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
              <path
                d="M9.5 2v3h3"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <rect x="4.75" y="7.25" width="6.5" height="1.75" rx="0.5" fill="currentColor" />
              <rect
                x="4.75"
                y="10.5"
                width="4.5"
                height="1.75"
                rx="0.5"
                fill="currentColor"
                opacity="0.7"
              />
            </svg>
          </span>
          <span className="hidden text-base font-semibold tracking-tight text-foreground sm:inline">
            {t.brandName}
          </span>
        </button>

        <nav
          className="flex min-w-0 items-center gap-0.5 overflow-x-auto sm:gap-1"
          aria-label={t.primaryNavAria}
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
        {hasMultipleLocales && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={toggleLocale}
                className="h-8 px-2 text-foreground sm:px-2.5"
                aria-label={t.switchLanguageAria}
              >
                <Globe className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="hidden sm:inline">{t.switchLanguageShort}</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t.switchLanguageTooltip}</TooltipContent>
          </Tooltip>
        )}

        {!hasMultipleLocales && editionSwitchUrl && editionSwitchLabel && (
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-foreground sm:px-2.5"
          >
            <a href={editionSwitchUrl} aria-label={editionSwitchLabel}>
              <Globe className="h-3.5 w-3.5 text-muted-foreground" />
              <span>{editionSwitchLabel}</span>
            </a>
          </Button>
        )}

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
          <TooltipContent>{t.localRunningTooltip}</TooltipContent>
        </Tooltip>
      </div>
    </header>
  );
}
