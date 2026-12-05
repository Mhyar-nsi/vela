import { ArrowLeft, ArrowRight, House, Layers, RotateCw, X } from 'lucide-react';
import type { TabMeta } from '@/stores/browser.store';
import { useNavigationStore } from '@/stores/navigation.store';
import { useBrowserStore } from '@/stores/browser.store';

export function BrowserToolbar({ tab, tabCount }: { tab: TabMeta | null; tabCount: number }) {
  const push = useNavigationStore((state) => state.push);
  const goBack = useBrowserStore((state) => state.goBack);
  const goForward = useBrowserStore((state) => state.goForward);
  const reload = useBrowserStore((state) => state.reload);
  const stopLoading = useBrowserStore((state) => state.stopLoading);
  const goHome = useBrowserStore((state) => state.goHome);
  const loading = tab?.loading ?? false;

  return (
    <nav className="v-toolbar" aria-label="Browser navigation">
      <button
        type="button"
        className="v-toolbar__btn"
        aria-label="Back"
        data-testid="nav-back"
        disabled={!tab?.canGoBack || tab.suspended}
        onClick={() => void goBack()}
      >
        <ArrowLeft size={22} strokeWidth={2} />
      </button>
      <button
        type="button"
        className="v-toolbar__btn"
        aria-label="Forward"
        disabled={!tab?.canGoForward || tab.suspended}
        onClick={() => void goForward()}
      >
        <ArrowRight size={22} strokeWidth={2} />
      </button>
      <button
        type="button"
        className="v-toolbar__btn"
        aria-label={loading ? 'Stop loading' : 'Reload'}
        data-testid="nav-reload"
        disabled={!tab || tab.url === ''}
        onClick={() => void (loading ? stopLoading() : reload())}
      >
        {loading ? <X size={21} strokeWidth={2.2} /> : <RotateCw size={20} strokeWidth={2.1} />}
      </button>
      <button
        type="button"
        className={`v-toolbar__btn ${tabCount > 1 ? 'v-toolbar__btn--active' : ''}`}
        aria-label={`Tabs, ${tabCount} open`}
        data-testid="open-tabs"
        onClick={() => push('tabs')}
      >
        <span style={{ position: 'relative', display: 'inline-flex' }}>
          <Layers size={20} strokeWidth={2} />
        </span>
        <span className="v-tabcount" style={{ marginLeft: 6 }}>
          {tabCount}
        </span>
      </button>
      <button
        type="button"
        className="v-toolbar__btn"
        aria-label="Home page"
        data-testid="nav-home"
        onClick={() => void goHome()}
      >
        <House size={20} strokeWidth={2} />
      </button>
    </nav>
  );
}
