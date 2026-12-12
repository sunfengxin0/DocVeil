import { useEffect } from 'react';
import { ShieldCheck, WifiOff, Network, Lock, HardDrive } from 'lucide-react';
import { TopNav } from './components/layout/TopNav';
import { ModelBanner, loadLocalNerModel } from './components/layout/ModelBanner';
import { MappingDrawer } from './components/mapping/MappingDrawer';
import { WorkbenchPage } from './pages/WorkbenchPage';
import { RestorePage } from './pages/RestorePage';
import { RulesPage } from './pages/RulesPage';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './components/ui/dialog';
import { Button } from './components/ui/button';
import { TooltipProvider } from './components/ui/tooltip';
import { useAppStore } from './store/useAppStore';
import { useMessages } from './edition/context';
import type { PrivacyVerifyStep } from '../types';

const STEP_STYLE: Record<PrivacyVerifyStep['id'], { icon: typeof WifiOff }> = {
  offline: { icon: WifiOff },
  network: { icon: Network },
  csp: { icon: Lock },
  storage: { icon: HardDrive },
};

export function App() {
  const { activeView, privacyModalOpen, setPrivacyModalOpen } = useAppStore();
  const t = useMessages();

  useEffect(() => {
    void loadLocalNerModel();
  }, []);

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
        <TopNav />
        <ModelBanner />
        <main className="min-h-0 flex-1 overflow-hidden">
          {activeView === 'workbench' && <WorkbenchPage />}
          {activeView === 'restore' && <RestorePage />}
          {activeView === 'rules' && <RulesPage />}
        </main>
        <MappingDrawer />

        <Dialog open={privacyModalOpen} onOpenChange={setPrivacyModalOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 shrink-0 text-success" />
                <span>{t.privacyModalTitle}</span>
              </DialogTitle>
              <DialogDescription>{t.privacyModalDesc}</DialogDescription>
            </DialogHeader>

            <div className="divide-y divide-border rounded-lg border border-border bg-background/60">
              {t.privacySteps.map((step) => {
                const { icon: Icon } = STEP_STYLE[step.id];
                return (
                  <div key={step.id} className="flex gap-3 p-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="space-y-0.5">
                      <div className="text-[13px] font-semibold text-foreground">{step.title}</div>
                      <p className="text-[13px] leading-relaxed text-muted-foreground">
                        {step.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <DialogFooter>
              <Button type="button" size="sm" onClick={() => setPrivacyModalOpen(false)}>
                {t.privacyModalGotIt}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
}
