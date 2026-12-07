import { useEffect } from 'react';
import { ShieldCheck, WifiOff, Network, Lock, HardDrive } from 'lucide-react';
import { TopNav } from '@/components/layout/TopNav';
import { ModelBanner, loadLocalNerModel } from '@/components/layout/ModelBanner';
import { MappingDrawer } from '@/components/mapping/MappingDrawer';
import { WorkbenchPage } from '@/pages/WorkbenchPage';
import { RestorePage } from '@/pages/RestorePage';
import { RulesPage } from '@/pages/RulesPage';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAppStore } from '@/store/useAppStore';

export function App() {
  const { activeView, locale, privacyModalOpen, setPrivacyModalOpen } = useAppStore();

  useEffect(() => {
    void loadLocalNerModel();
  }, []);

  const verifySteps = [
    {
      icon: WifiOff,
      iconClass: 'text-success',
      title: locale === 'zh' ? '1. 断网实测（最直观）' : '1. Disconnect and test offline',
      desc:
        locale === 'zh'
          ? '页面和模型首次加载完成后，直接关闭 Wi-Fi（或在开发者工具 Network 中勾选 Offline），依然可以正常粘贴文本、导入文件、脱敏与还原。'
          : 'Once the page and model finish loading, turn off Wi-Fi or check Offline in DevTools Network. Redaction, export, and restore continue working identically.',
    },
    {
      icon: Network,
      iconClass: 'text-primary',
      title:
        locale === 'zh'
          ? '2. 打开 DevTools 抓包看 0 请求'
          : '2. Inspect DevTools Network (0 requests)',
      desc:
        locale === 'zh'
          ? '按 F12（Mac 按 Cmd + Option + I）切到 Network 面板，点击清空按钮，再粘贴敏感内容或导入文档执行脱敏，Fetch/XHR 列表将保持完全为空。'
          : 'Open DevTools Network, clear the log, then paste sensitive text or import a document. Fetch/XHR stays completely empty.',
    },
    {
      icon: Lock,
      iconClass: 'text-warning',
      title:
        locale === 'zh'
          ? '3. 检查 CSP 浏览器级外发拦截'
          : '3. Check browser-enforced CSP header',
      desc:
        locale === 'zh'
          ? '在 Network 面板查看站点主文档的 Response Headers，生产环境通过 Content-Security-Policy (connect-src) 从浏览器内核层面禁止向任何外部接口发送数据。'
          : 'Inspect the main document Response Headers in Network: production sets strict Content-Security-Policy (connect-src) so the browser blocks outbound API calls.',
    },
    {
      icon: HardDrive,
      iconClass: 'text-muted-foreground',
      title: locale === 'zh' ? '4. 核对本地存储边界' : '4. Inspect local storage and cache',
      desc:
        locale === 'zh'
          ? '在 DevTools → Application 中可见：映射本仅存在本机 localStorage（公共电脑用完可随时清空），语义模型缓存于本机 Cache Storage。'
          : 'In DevTools Application, your mapping vault lives only in localStorage (clearable anytime) and the ONNX model is cached in Cache Storage.',
    },
  ];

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
                <span>
                  {locale === 'zh'
                    ? '如何亲自验证 DocVeil 为 100% 纯本地运行'
                    : 'Verify 100% local-only execution'}
                </span>
              </DialogTitle>
              <DialogDescription>
                {locale === 'zh'
                  ? 'DocVeil 没有任何后端接口，文档解析、规则校验、本地语义模型推理与还原均在浏览器内存中完成。你可以通过以下 4 种方式自行核验：'
                  : 'DocVeil has zero backend APIs. Parsing, rule validation, local NER inference, and restoration run entirely in your browser. Verify it in four ways:'}
              </DialogDescription>
            </DialogHeader>

            <div className="divide-y divide-border rounded-lg border border-border bg-background/60">
              {verifySteps.map((step) => {
                const Icon = step.icon;
                return (
                  <div key={step.title} className="flex gap-3 p-3">
                    <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${step.iconClass}`} />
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
                {locale === 'zh' ? '知道了' : 'Got it'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
}
