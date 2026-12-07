import { RotateCcw } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { useRulesStore } from '@/store/useRulesStore';
import { RULE_DEFINITIONS, RULE_GROUP_META, UI_TEXT } from '@/i18n/messages';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import type { RuleGroupId } from '@/types';

const GROUP_ORDER: RuleGroupId[] = ['semantic', 'universal', 'china', 'international'];

export function RulesPage() {
  const locale = useAppStore((s) => s.locale);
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
  const t = UI_TEXT[locale];

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-[960px] space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="space-y-1">
            <h1 className="text-base font-semibold tracking-tight text-foreground">
              {locale === 'zh' ? '脱敏规则与词库配置' : 'Redaction rules and wordlists'}
            </h1>
            <p className="text-[13px] text-muted-foreground">
              {locale === 'zh'
                ? '按文档场景启停本地语义识别、格式校验规则及黑白名单词库，修改后实时生效。'
                : 'Enable or disable local semantic detection, pattern validators, and custom wordlists in real time.'}
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={resetDefaults}>
            <RotateCcw className="h-3.5 w-3.5" />
            {locale === 'zh' ? '恢复默认配置' : 'Reset defaults'}
          </Button>
        </div>

        {GROUP_ORDER.map((groupId) => {
          const rules = RULE_DEFINITIONS.filter((r) => r.group === groupId);
          const enabledCount = rules.filter((r) => enabledRules[r.key]).length;
          const allOn = enabledCount === rules.length;

          return (
            <Card key={groupId}>
              <CardHeader className="border-b border-border py-3">
                <div className="flex items-center gap-2.5">
                  <CardTitle>{RULE_GROUP_META[groupId][locale]}</CardTitle>
                  <span className="rounded bg-muted px-2 py-0.5 text-[13px] font-medium text-muted-foreground tabular-nums">
                    {enabledCount}/{rules.length}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => setGroupEnabled(groupId, !allOn)}
                  className="text-primary hover:bg-accent hover:text-accent-foreground"
                >
                  {allOn
                    ? locale === 'zh'
                      ? '全部关闭'
                      : 'Disable all'
                    : locale === 'zh'
                      ? '全部开启'
                      : 'Enable all'}
                </Button>
              </CardHeader>

              <CardContent className="pt-3">
                <div className="grid grid-cols-1 gap-x-6 divide-y divide-border sm:grid-cols-2 sm:divide-y-0">
                  {rules.map((rule) => (
                    <label
                      key={rule.key}
                      className="flex cursor-pointer items-start justify-between gap-3 rounded-md px-2 py-2.5 transition-colors duration-150 hover:bg-muted/50"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm font-medium text-foreground">
                          {locale === 'zh' ? rule.zhLabel : rule.enLabel}
                        </div>
                        <div className="text-[13px] leading-relaxed text-muted-foreground">
                          {locale === 'zh' ? rule.zhDesc : rule.enDesc}
                        </div>
                      </div>
                      <Switch
                        checked={enabledRules[rule.key]}
                        onCheckedChange={() => toggleRule(rule.key)}
                        className="mt-0.5"
                      />
                    </label>
                  ))}
                </div>
              </CardContent>
            </Card>
          );
        })}

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle>{t.whitelistTitle}</CardTitle>
            </CardHeader>
            <CardContent>
              <Textarea
                rows={6}
                value={whitelistRaw}
                onChange={(e) => setWhitelistRaw(e.target.value)}
                className="font-mono text-[13px]"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle>{t.customTermsTitle}</CardTitle>
            </CardHeader>
            <CardContent>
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
    </div>
  );
}
