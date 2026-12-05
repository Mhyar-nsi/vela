import { useRef, useState } from 'react';
import { Copy, Layers, Plus, Trash2, X } from 'lucide-react';
import { Favicon } from '@/components/Favicon';
import { IconButton, Screen } from '@/components/ui';
import { selectActiveTab, selectTabCount, useBrowserStore, type TabMeta } from '@/stores/browser.store';
import { useNavigationStore } from '@/stores/navigation.store';
import { getDisplayHost } from '@/utils/url';
import { useSettingsStore } from '@/stores/settings.store';

function TabPreview({ tab }: { tab: TabMeta }) {
  if (tab.previewDataUrl) {
    return (
      <img src={tab.previewDataUrl} alt={`Preview of ${tab.title}`} loading="lazy" decoding="async" />
    );
  }
  return (
    <div className="v-tab-card__placeholder">
      <span>
        {tab.url === '' ? 'New tab' : getDisplayHost(tab.url)}
        <br />
        <span style={{ opacity: 0.7 }}>No preview captured yet</span>
      </span>
    </div>
  );
}

export function TabsScreen() {
  const tabs = useBrowserStore((state) => state.tabs);
  const activeTab = useBrowserStore(selectActiveTab);
  const count = useBrowserStore(selectTabCount);
  const selectTab = useBrowserStore((state) => state.selectTab);
  const closeTab = useBrowserStore((state) => state.closeTab);
  const closeAllTabs = useBrowserStore((state) => state.closeAllTabs);
  const duplicateTab = useBrowserStore((state) => state.duplicateTab);
  const openNewTabInStore = useBrowserStore((state) => state.openNewTab);
  const recentlyClosed = useBrowserStore((state) => state.recentlyClosed);
  const reopen = useBrowserStore((state) => state.reopenRecentlyClosed);
  const clearRecentlyClosed = useBrowserStore((state) => state.clearRecentlyClosed);
  const pop = useNavigationStore((state) => state.pop);
  const maxTabs = useSettingsStore((state) => state.preferences.maxTabs);
  const [confirmCloseAll, setConfirmCloseAll] = useState(false);
  const [drag, setDrag] = useState<{ id: string; dx: number } | null>(null);
  const dragStart = useRef<{ id: string; x: number } | null>(null);

  const openTab = async (tabId: string): Promise<void> => {
    await selectTab(tabId);
    pop();
  };

  // A new tab is created, entered and focused in one step: the plus button is a "start typing"
  // action, not a request to add an empty card to this screen.
  const openNewTab = async (): Promise<void> => {
    await openNewTabInStore();
    pop();
  };

  return (
    <Screen
      title="Tabs"
      subtitle={`${count} open · limit ${maxTabs}`}
      onBack={pop}
      flush
      actions={
        <>
          <IconButton label="New tab" onClick={() => void openNewTab()}>
            <Plus size={21} strokeWidth={2.2} />
          </IconButton>
          <IconButton
            label="Close all tabs"
            onClick={() => setConfirmCloseAll(true)}
            disabled={tabs.length === 0}
          >
            <Trash2 size={19} strokeWidth={2} />
          </IconButton>
        </>
      }
    >
      {tabs.length > 0 ? (
        <div className="v-tabs-head">
          <span style={{ fontSize: 12.5, color: 'var(--v-text-3)' }}>
            Tap to switch · swipe left to close · inactive tabs are suspended
          </span>
        </div>
      ) : null}

      {tabs.length === 0 ? (
        <div className="v-tabs-empty" data-testid="tabs-empty">
          <button
            type="button"
            className="v-tabs-empty__add"
            aria-label="Open a new tab"
            data-testid="tabs-empty-add"
            onClick={() => void openNewTab()}
          >
            <Plus size={26} strokeWidth={2.2} />
          </button>
          <p className="v-tabs-empty__title">No open tabs</p>
          <p className="v-tabs-empty__hint">Tap + to open a tab and type an address</p>
        </div>
      ) : (
        <div className="v-tabs-grid">
          {tabs.map((tab) => (
            <article
              key={tab.id}
              className={`v-tab-card ${tab.id === activeTab?.id ? 'v-tab-card--active' : ''}`}
              data-testid="tab-card"
              style={
                drag?.id === tab.id
                  ? {
                      transform: `translateX(${Math.max(-180, Math.min(180, drag.dx))}px)`,
                      transition: 'none',
                      opacity: Math.max(0.4, 1 - Math.abs(drag.dx) / 320),
                    }
                  : undefined
              }
              onPointerDown={(event) => {
                if ((event.target as HTMLElement).closest('button')) return;
                dragStart.current = { id: tab.id, x: event.clientX };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                const start = dragStart.current;
                if (!start || start.id !== tab.id) return;
                const dx = event.clientX - start.x;
                if (Math.abs(dx) < 10) return;
                setDrag({ id: tab.id, dx });
              }}
              onPointerUp={(event) => {
                const start = dragStart.current;
                dragStart.current = null;
                const dx = start && start.id === tab.id ? event.clientX - start.x : 0;
                setDrag(null);
                if (Math.abs(dx) > 110) void closeTab(tab.id);
              }}
              onPointerCancel={() => {
                dragStart.current = null;
                setDrag(null);
              }}
            >
              <div
                className="v-tab-card__preview"
                role="button"
                tabIndex={0}
                aria-label={`Switch to ${tab.title}`}
                onClick={() => void openTab(tab.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') void openTab(tab.id);
                }}
              >
                <TabPreview tab={tab} />
              </div>
              <div className="v-tab-card__meta">
                <Favicon url={tab.url} iconUrl={tab.faviconUrl} label={tab.title} />
                <span className="v-tab-card__title">{tab.title || getDisplayHost(tab.url) || 'New tab'}</span>
                <button
                  type="button"
                  className="v-tab-card__close"
                  aria-label={`Duplicate ${tab.title}`}
                  title="Duplicate tab"
                  onClick={() => void duplicateTab(tab.id)}
                >
                  <Copy size={14} strokeWidth={2.2} />
                </button>
                <button
                  type="button"
                  className="v-tab-card__close"
                  aria-label={`Close ${tab.title}`}
                  data-testid="close-tab"
                  onClick={() => void closeTab(tab.id)}
                >
                  <X size={15} strokeWidth={2.4} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {recentlyClosed.length > 0 ? (
        <div style={{ padding: '0 14px 20px' }}>
          <p className="v-label">Recently closed</p>
          <div className="v-list">
            {recentlyClosed.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="v-row"
                onClick={() => void reopen(entry.id)}
              >
                <span className="v-row__icon">
                  <Layers size={16} />
                </span>
                <span className="v-row__main">
                  <span className="v-row__title">{entry.title || getDisplayHost(entry.url)}</span>
                  <span className="v-row__sub">{getDisplayHost(entry.url)}</span>
                </span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="v-btn v-btn--ghost v-btn--block"
            style={{ marginTop: 8 }}
            onClick={() => void clearRecentlyClosed()}
          >
            Clear recently closed
          </button>
        </div>
      ) : null}

      {confirmCloseAll ? (
        <>
          <div className="v-backdrop" onClick={() => setConfirmCloseAll(false)} aria-hidden="true" />
          <div className="v-sheet" role="dialog" aria-modal="true">
            <div className="v-sheet__grabber" />
            <h2 className="v-sheet__title">Close all tabs?</h2>
            <p className="v-sheet__sub">
              {tabs.length} {tabs.length === 1 ? 'tab' : 'tabs'} will be closed. They stay available in
              Recently closed.
            </p>
            <div className="v-sheet__actions">
              <button type="button" className="v-btn v-btn--block" onClick={() => setConfirmCloseAll(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="v-btn v-btn--danger v-btn--block"
                onClick={() => {
                  setConfirmCloseAll(false);
                  void closeAllTabs();
                }}
              >
                Close all
              </button>
            </div>
          </div>
        </>
      ) : null}
    </Screen>
  );
}
