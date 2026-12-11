import { RotateCcw } from 'lucide-react';
import { compileRulePack } from '../../engine/rules/pack';
import { useRulesStore } from '../store/useRulesStore';
import { useEdition, useMessages } from '../edition/context';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Switch } from '../components/ui/switch';
import { Textarea } from '../components/ui/textarea';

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

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-[960px] space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="space-y-1">
            <h1 className="text-base font-semibold tracking-tight text-foreground">
              {t.rulesPageTitle}
            </h1>
            <p className="text-[13px] text-muted-foreground">{t.rulesPageDesc}</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={resetDefaults}>
            <RotateCcw className="h-3.5 w-3.5" />
            {t.resetDefaults}
          </Button>
        </div>

        {sortedGroups.map((group) => {
          const rules = rulePack.categories.filter((c) => c.groupId === group.id);
          const enabledCount = rules.filter((r) => Boolean(enabledRules[r.id])).length;
          const allOn = enabledCount === rules.length;

          return (
            <Card key={group.id}>
              <CardHeader className="border-b border-border py-3">
                <div className="flex items-center gap-2.5">
                  <CardTitle>{group.label}</CardTitle>
                  <span className="rounded bg-muted px-2 py-0.5 text-[13px] font-medium text-muted-foreground tabular-nums">
                    {enabledCount}/{rules.length}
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
                <div className="grid grid-cols-1 gap-x-6 divide-y divide-border sm:grid-cols-2 sm:divide-y-0">
                  {rules.map((rule) => (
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
