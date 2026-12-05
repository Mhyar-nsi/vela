import { useCallback, useEffect, useRef } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  EllipsisVertical,
  RefreshCw,
  ShieldOff,
  WifiOff,
} from 'lucide-react';
import { getEngine } from '@/services/native-browser/runtime';
import { repositories } from '@/services/storage';
import { useBookmarkForUrl } from '@/hooks/useData';
import { useSurfaceRect } from '@/hooks/useSurfaceRect';
import {
  selectActiveTab,
  selectTabCount,
  useBrowserStore,
} from '@/stores/browser.store';
import { selectCurrentScreen, useNavigationStore } from '@/stores/navigation.store';
import { useSettingsStore } from '@/stores/settings.store';
import { AddressBar } from './AddressBar';
import { BrowserToolbar } from './BrowserToolbar';
import { StartPage } from './StartPage';
import { MenuSheet } from './MenuSheet';
import { IconButton, ProgressLine } from '@/components/ui';
import { getDisplayHost } from '@/utils/url';

/**
 * The browser surface.
 *
 * React owns the chrome and tells the native view host which rectangle the WebView may draw
 * into. The surface `<div>` is intentionally empty whenever a page is loaded: the pixels come
 * from Android, not from the DOM. Only the start page (no URL) is rendered by React.
 */
export function BrowserScreen() {
  const tab = useBrowserStore(selectActiveTab);
  const tabCount = useBrowserStore(selectTabCount);
  const capabilities = useBrowserStore((state) => state.capabilities);
  const engineKind = useBrowserStore((state) => state.engineKind);
  const isPrivate = useBrowserStore((state) => state.isPrivate);
  const online = useBrowserStore((state) => state.online);
  const navigate = useBrowserStore((state) => state.navigate);
  const setViewport = useBrowserStore((state) => state.setViewport);
  const reload = useBrowserStore((state) => state.reload);
  const closeTab = useBrowserStore((state) => state.closeTab);
  const closeAllTabs = useBrowserStore((state) => state.closeAllTabs);
  const createTab = useBrowserStore((state) => state.createTab);
  const toggleDesktopMode = useBrowserStore((state) => state.toggleDesktopMode);
  const startPrivateSession = useBrowserStore((state) => state.startPrivateSession);
  const endPrivateSession = useBrowserStore((state) => state.endPrivateSession);
  const capturePreview = useBrowserStore((state) => state.capturePreview);
  const longPress = useBrowserStore((state) => state.longPress);
  const pendingPermission = useBrowserStore((state) => state.pendingPermission);
  const notify = useBrowserStore((state) => state.notify);
  const push = useNavigationStore((state) => state.push);
  const currentScreen = useNavigationStore(selectCurrentScreen);
  const preferences = useSettingsStore((state) => state.preferences);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const menuOpen = useBrowserStore((state) => state.menuOpen);
  const setMenuOpen = useBrowserStore((state) => state.setMenuOpen);
  const url = tab?.url ?? '';
  const hasPage = url !== '';
  const bookmark = useBookmarkForUrl(url);

  // The native WebView is painted above this document, so anything React draws over the page
  // (the menu, permission and long-press sheets) would be hidden behind it. Whenever a sheet is
  // open the native view is detached and the last frame of the page stays visible as a still.
  const obscured = menuOpen || longPress !== null || pendingPermission !== null;
  // The browser stays mounted underneath pushed screens, so its native surface has to step
  // aside or it would paint over Settings, Tabs and every other page.
  const covered = currentScreen !== 'browser';

  const handleRect = useCallback(
    (rect: { x: number; y: number; width: number; height: number }) => {
      void setViewport(true, rect);
    },
    [setViewport],
  );

  useSurfaceRect(surfaceRef, handleRect, hasPage && !obscured && !covered);

  useEffect(() => {
    if (!hasPage || obscured || covered) {
      void setViewport(false, { x: 0, y: 0, width: 0, height: 0 });
    }
  }, [hasPage, obscured, covered, setViewport]);

  const openMenu = async (): Promise<void> => {
    if (tab && hasPage && !tab.suspended) {
      // Freeze the page before the native view goes away so the menu has a real backdrop,
      // but never let a slow capture delay the tap.
      await Promise.race([
        capturePreview(tab.id),
        new Promise((resolve) => window.setTimeout(resolve, 220)),
      ]);
    }
    await setViewport(false, { x: 0, y: 0, width: 0, height: 0 });
    setMenuOpen(true);
  };

  useEffect(
    () => () => {
      void useBrowserStore.getState().setViewport(false, { x: 0, y: 0, width: 0, height: 0 });
    },
    [],
  );

  const toggleBookmark = async (): Promise<void> => {
    if (!tab || url === '') return;
    if (bookmark) {
      await repositories.bookmarks.remove(bookmark.id);
      notify('Bookmark removed');
      return;
    }
    await repositories.bookmarks.add({ url, title: tab.title || getDisplayHost(url) });
    notify('Bookmarked');
  };

  const sharePage = async (): Promise<void> => {
    if (!tab || url === '') return;
    try {
      await getEngine().share({ url, title: tab.title });
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not share this page', 'error');
    }
  };

  return (
    <div className="v-browser">
      {isPrivate ? (
        <div className="v-private-banner">
          <ShieldOff size={14} strokeWidth={2.3} />
          <span style={{ flex: 1 }}>Private session · nothing is saved</span>
          <button
            type="button"
            className="v-btn v-btn--ghost"
            style={{ minHeight: 28, fontSize: 12, padding: '0 8px' }}
            onClick={() => void endPrivateSession()}
          >
            Close
          </button>
        </div>
      ) : null}
      {engineKind === 'web' ? (
        <div className="v-dev-banner" data-testid="web-engine-banner">
          <span>
            Web preview: pages render in an iframe. Native WebView features (console, network,
            downloads, private tabs) are Android-only.
          </span>
        </div>
      ) : null}
      {!online ? (
        <div className="v-dev-banner" style={{ color: 'var(--v-danger)' }}>
          <WifiOff size={13} />
          <span>Offline — pages will not load until the connection returns.</span>
        </div>
      ) : null}

      <header className="v-browser-top">
        {/* The native WebView paints over the page surface, so the loading line lives in the
            header where it stays visible and matches Chrome's address-bar progress bar. */}
        <ProgressLine progress={tab?.progress ?? 0} visible={Boolean(tab?.loading)} />
        <AddressBar tab={tab} onSubmit={(input) => void navigate(input)} />
        <IconButton
          label={bookmark ? 'Remove bookmark' : 'Add bookmark'}
          onClick={() => void toggleBookmark()}
          disabled={!hasPage}
          accent={Boolean(bookmark)}
          testId="toggle-bookmark"
        >
          {bookmark ? <BookmarkCheck size={20} strokeWidth={2} /> : <Bookmark size={20} strokeWidth={2} />}
        </IconButton>
        <IconButton label="Menu" onClick={() => void openMenu()} testId="open-menu">
          <EllipsisVertical size={21} strokeWidth={2} />
        </IconButton>
      </header>

      <div
        style={{
          position: 'relative',
          flex: '1 1 auto',
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div className="v-surface" ref={surfaceRef} data-testid="browser-surface">
          {obscured && tab?.previewDataUrl ? (
            <img className="v-surface__freeze" src={tab.previewDataUrl} alt="" aria-hidden="true" />
          ) : null}
          {!hasPage ? <StartPage onNavigate={(input) => void navigate(input)} /> : null}
          {hasPage && tab?.error?.kind === 'renderer' ? (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12,
                padding: 24,
                background: 'var(--v-bg)',
                textAlign: 'center',
              }}
            >
              <p style={{ margin: 0, fontWeight: 600 }}>This page crashed</p>
              <p style={{ margin: 0, color: 'var(--v-text-3)', fontSize: 13, maxWidth: 280 }}>
                Android reclaimed the renderer for this tab. Reloading recreates it with the same
                address.
              </p>
              <button type="button" className="v-btn v-btn--primary" onClick={() => void reload()}>
                <RefreshCw size={15} /> Reload tab
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <BrowserToolbar tab={tab} tabCount={tabCount} />

      <MenuSheet
        open={menuOpen}
        tab={tab}
        bookmarked={Boolean(bookmark)}
        capabilities={{ privateBrowsing: capabilities.privateBrowsing }}
        developerToolsEnabled={preferences.devToolsEnabled}
        onClose={() => setMenuOpen(false)}
        onReload={() => void reload()}
        onShare={() => void sharePage()}
        onToggleBookmark={() => void toggleBookmark()}
        onToggleDesktop={() => void toggleDesktopMode()}
        onNewTab={() => void createTab('', { activate: true })}
        onCloseTab={() => tab && void closeTab(tab.id)}
        onOpenScreen={(screen) => push(screen)}
        onPrivate={() => void startPrivateSession()}
        onCloseAll={() => void closeAllTabs()}
      />
    </div>
  );
}
