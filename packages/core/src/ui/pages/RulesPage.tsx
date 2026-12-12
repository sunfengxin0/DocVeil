import { useMemo, useState } from 'react';
import { RotateCcw, Search, X } from 'lucide-react';
import { buildDefaultEnabledRules, compileRulePack } from '../../engine/rules/pack';
import { useRulesStore } from '../store/useRulesStore';
import { formatMessage, useEdition, useMessages } from '../edition/context';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Input } from '../components/ui/input';
import { Switch } from '../components/ui/switch';
import { Textarea } from '../components/ui/textarea';
import { cn } from '../lib/utils';
import type { CategoryId, RulePack } from '../../types';

interface RulePreset {
  id: string;
  label: string;
  categoryIds: CategoryId[] | null;
}

const ZH_PRESETS: RulePreset[] = [
  { id: 'recommended', label: '默认推荐', categoryIds: null },
  {
    id: 'legal',
    label: '合同法务',
    categoryIds: [
      'person',
      'organization',
      'address',
      'email',
      'bank_card',
      'network',
      'secret',
      'amount',
      'cn_mobile',
      'cn_id_card',
      'cn_uscc',
      'cn_case_no',
      'cn_doc_no',
      'cn_contract_no',
      'cn_property_cert',
    ],
  },
  {
    id: 'finance',
    label: '财务票据',
    categoryIds: [
      'person',
      'organization',
      'email',
      'bank_card',
      'card_security',
      'swift_bic',
      'amount',
      'cn_mobile',
      'cn_id_card',
      'cn_uscc',
      'cn_invoice',
      'cn_bank_license',
      'cn_contract_no',
    ],
  },
  {
    id: 'medical',
    label: '医疗病历',
    categoryIds: [
      'person',
      'organization',
      'address',
      'dob',
      'cn_mobile',
      'cn_id_card',
      'cn_medical_no',
      'cn_social_fund',
    ],
  },
];

const EN_PRESETS: RulePreset[] = [
  { id: 'recommended', label: 'Recommended', categoryIds: null },
  {
    id: 'legal',
    label: 'Legal & corporate',
    categoryIds: [
      'person',
      'organization',
      'address',
      'email',
      'intl_phone',
      'bank_routing',
      'iban',
      'tax_id',
      'swift_bic',
      'secret',
      'amount',
      'network',
    ],
  },
  {
    id: 'gdpr',
    label: 'EU GDPR',
    categoryIds: [
      'person',
      'organization',
      'address',
      'email',
      'intl_phone',
      'eu_national_id',
      'uk_id',
      'iban',
      'passport',
      'dob',
      'postal_code',
      'network',
    ],
  },
  {
    id: 'hipaa',
    label: 'HIPAA clinical',
    categoryIds: [
      'person',
      'organization',
      'address',
      'dob',
      'date',
      'intl_phone',
      'email',
      'us_ssn',
      'medical_id',
      'icd10_code',
      'postal_code',
    ],
  },
];

function getPresetTargetMap(preset: RulePreset, rulePack: RulePack): Record<string, boolean> {
  if (preset.categoryIds === null) {
    return buildDefaultEnabledRules(rulePack);
  }
  const activeSet = new Set<string>(preset.categoryIds);
  const map: Record<string, boolean> = {};
  for (const cat of rulePack.categories) {
    map[cat.id] = activeSet.has(cat.id);
  }
  return map;
}

function getRuleGridColsClass(count: number): string {
  if (count <= 1) return 'sm:grid-cols-1';
  if (count % 3 === 0 && count % 2 !== 0) return 'sm:grid-cols-3';
  return 'sm:grid-cols-2';
}

function countActiveTerms(raw: string): number {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#')).length;
}

export function RulesPage() {
  const { rulePack } = useEdition();
  const t = useMessages();
  const { sortedGroups } = compileRulePack(rulePack);
  const {
    enabledRules,
    whitelistRaw,
    customTermsRaw,
    toggleRule,
    setGroupEnabled,
    setWhitelistRaw,
    setCustomTermsRaw,
    resetDefaults,
  } = useRulesStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [onlyEnabled, setOnlyEnabled] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const presets = rulePack.id === 'zh' ? ZH_PRESETS : EN_PRESETS;
  const totalRules = rulePack.categories.length;
  const totalEnabled = rulePack.categories.filter((c) => Boolean(enabledRules[c.id])).length;
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const presetTargets = useMemo(
    () =>
      presets.map((preset) => ({
        preset,
        target: getPresetTargetMap(preset, rulePack),
      })),
    [presets, rulePack],
  );

  const applyPreset = (target: Record<string, boolean>) => {
    for (const cat of rulePack.categories) {
      const shouldEnable = Boolean(target[cat.id]);
      if (Boolean(enabledRules[cat.id]) !== shouldEnable) {
        toggleRule(cat.id);
      }
    }
  };

  const visibleGroups = sortedGroups
    .map((group) => {
      const allRules = rulePack.categories.filter((c) => c.groupId === group.id);
      const filteredRules = allRules.filter((rule) => {
        if (onlyEnabled && !enabledRules[rule.id]) return false;
        if (!normalizedQuery) return true;
        return (
          rule.label.toLowerCase().includes(normalizedQuery) ||
          rule.description.toLowerCase().includes(normalizedQuery) ||
          rule.placeholderPrefix.toLowerCase().includes(normalizedQuery)
        );
      });
      return { group, allRules, filteredRules };
    })
    .filter((entry) => entry.filteredRules.length > 0);

  const whitelistCount = countActiveTerms(whitelistRaw);
  const customTermsCount = countActiveTerms(customTermsRaw);

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-[960px] space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-base font-semibold tracking-tight text-foreground">
                {t.rulesPageTitle}
              </h1>
              <span className="rounded bg-muted px-2 py-0.5 text-[12px] font-medium text-muted-foreground tabular-nums">
                {formatMessage(t.rulesEnabledSummary, {
                  enabled: totalEnabled,
                  total: totalRules,
                })}
              </span>
            </div>
            <p className="text-[13px] text-muted-foreground">{t.rulesPageDesc}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setConfirmResetOpen(true)}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t.resetDefaults}
          </Button>
        </div>

        <div className="space-y-3 rounded-lg border border-border bg-card p-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.rulesSearchPlaceholder}
                className="pr-8 pl-8"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t.dismissAria}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-[13px] font-medium text-foreground select-none">
              <Switch checked={onlyEnabled} onCheckedChange={setOnlyEnabled} />
              <span>{t.rulesOnlyEnabled}</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[12px] font-medium text-muted-foreground">
              {t.rulesPresetLabel}
            </span>
            {presetTargets.map(({ preset, target }) => {
              const isActive = rulePack.categories.every(
                (cat) => Boolean(enabledRules[cat.id]) === Boolean(target[cat.id]),
              );
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(target)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors duration-150 cursor-pointer',
                    isActive
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {visibleGroups.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-[13px] text-muted-foreground">
              {t.sheetRestoreNoSearchMatches}
            </CardContent>
          </Card>
        ) : (
          visibleGroups.map(({ group, allRules, filteredRules }) => {
            const enabledCount = allRules.filter((r) => Boolean(enabledRules[r.id])).length;
            const allOn = enabledCount === allRules.length;

            return (
              <Card key={group.id}>
                <CardHeader className="border-b border-border py-3">
                  <div className="flex items-center gap-2.5">
                    <CardTitle>{group.label}</CardTitle>
                    <span className="rounded bg-muted px-2 py-0.5 text-[13px] font-medium text-muted-foreground tabular-nums">
                      {enabledCount}/{allRules.length}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => setGroupEnabled(group.id, !allOn)}
                    className="text-primary hover:bg-accent hover:text-accent-foreground"
                  >
                    {allOn ? t.disableAll : t.enableAll}
                  </Button>
                </CardHeader>

                <CardContent className="pt-3">
                  <div
                    className={cn(
                      'grid grid-cols-1 gap-x-6 divide-y divide-border sm:divide-y-0',
                      getRuleGridColsClass(filteredRules.length),
                    )}
                  >
                    {filteredRules.map((rule) => (
                      <label
                        key={rule.id}
                        className="flex cursor-pointer items-start justify-between gap-3 rounded-md px-2 py-2.5 transition-colors duration-150 hover:bg-muted/50"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-sm font-medium text-foreground">{rule.label}</div>
                          <div className="text-[13px] leading-relaxed text-muted-foreground">
                            {rule.description}
                          </div>
                        </div>
                        <Switch
                          checked={Boolean(enabledRules[rule.id])}
                          onCheckedChange={() => toggleRule(rule.id)}
                          className="mt-0.5"
                        />
                      </label>
                    ))}
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader className="border-b border-border py-3">
              <CardTitle>{t.whitelistTitle}</CardTitle>
              <span className="rounded bg-muted px-2 py-0.5 text-[12px] font-medium text-muted-foreground tabular-nums">
                {formatMessage(t.rulesTermCount, { count: whitelistCount })}
              </span>
            </CardHeader>
            <CardContent className="pt-3">
              <Textarea
                rows={6}
                value={whitelistRaw}
                onChange={(e) => setWhitelistRaw(e.target.value)}
                className="font-mono text-[13px]"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-border py-3">
              <CardTitle>{t.customTermsTitle}</CardTitle>
              <span className="rounded bg-muted px-2 py-0.5 text-[12px] font-medium text-muted-foreground tabular-nums">
                {formatMessage(t.rulesTermCount, { count: customTermsCount })}
              </span>
            </CardHeader>
            <CardContent className="pt-3">
              <Textarea
                rows={6}
                value={customTermsRaw}
                onChange={(e) => setCustomTermsRaw(e.target.value)}
                className="font-mono text-[13px]"
              />
            </CardContent>
          </Card>
        </section>
      </div>

      <ConfirmDialog
        open={confirmResetOpen}
        variant="warning"
        title={t.rulesResetConfirmTitle}
        description={t.rulesResetConfirmDesc}
        confirmLabel={t.rulesResetConfirmAction}
        cancelLabel={t.cancel}
        onConfirm={() => {
          resetDefaults();
          setConfirmResetOpen(false);
        }}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
}
