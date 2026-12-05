import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { App as Framework7App } from 'framework7-react';
import { App as CapacitorApp } from '@capacitor/app';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { useBackNavigation } from '@/hooks/useBackNavigation';
import { useTheme } from '@/hooks/useTheme';
import { useBrowserStore } from '@/stores/browser.store';
import { selectCurrentScreen, useNavigationStore } from '@/stores/navigation.store';
import { useSettingsStore } from '@/stores/settings.store';
import { BrowserScreen } from '@/features/browser/BrowserScreen';
import { LongPressSheet } from '@/features/browser/LongPressSheet';
import { NoticeToast } from '@/features/browser/NoticeToast';
import { HomeEditorSheet } from '@/features/browser/HomeEditorSheet';
import { PermissionSheet } from '@/features/browser/PermissionSheet';
import { TabsScreen } from '@/features/tabs/TabsScreen';
import { BookmarksScreen } from '@/features/bookmarks/BookmarksScreen';
import { HistoryScreen } from '@/features/history/HistoryScreen';
import { DownloadsScreen } from '@/features/downloads/DownloadsScreen';
import { DevToolsScreen } from '@/features/developer-tools/DevToolsScreen';
import { SettingsScreen } from '@/features/settings/SettingsScreen';
import { PrivacyScreen } from '@/features/privacy/PrivacyScreen';
import { SiteSettingsScreen } from '@/features/privacy/SiteSettingsScreen';
import { ExtensionsScreen } from '@/features/extensions/ExtensionsScreen';

function BootScreen({ message }: { message: string }) {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        background: 'var(--v-bg)',
      }}
    >
      <span className="v-logo" aria-hidden="true">
        V
      </span>
      <p style={{ margin: 0, color: 'var(--v-text-2)', fontSize: 13 }}>{message}</p>
      <span
        className="spin"
        style={{
          width: 18,
          height: 18,
          borderRadius: '50%',
          border: '2px solid var(--v-border-strong)',
          borderTopColor: 'var(--v-accent)',
        }}
        aria-hidden="true"
      />
    </div>
  );
}

function FatalScreen({ message }: { message: string }) {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        padding: 28,
        background: 'var(--v-bg)',
        textAlign: 'center',
      }}
    >
      <TriangleAlert size={30} color="var(--v-danger)" />
      <h1 style={{ margin: 0, fontSize: 18 }}>The browser could not start</h1>
      <p style={{ margin: 0, color: 'var(--v-text-2)', fontSize: 13, maxWidth: 320, lineHeight: 1.55 }}>
        {message}
      </p>
      <button type="button" className="v-btn v-btn--primary" onClick={() => window.location.reload()}>
        <RefreshCw size={15} /> Try again
      </button>
    </div>
  );
}

function Shell() {
  const screen = useNavigationStore(selectCurrentScreen);
  const initialized = useBrowserStore((state) => state.initialized);
  const starting = useBrowserStore((state) => state.starting);
  const fatalError = useBrowserStore((state) => state.fatalError);
  const theme = useSettingsStore((state) => state.preferences.theme);
  const homeEditorOpen = useBrowserStore((state) => state.homeEditorOpen);
  const homeEditorMode = useBrowserStore((state) => state.homeEditorMode);

  useTheme(theme);

  // Screens are React, but the page is a native view above the document. Locking the surface
  // in a layout effect (before the new screen paints) is what makes Tabs, Settings and the
  // developer tools open reliably instead of staying behind a still-visible page.
  useLayoutEffect(() => {
    void useBrowserStore.getState().setSurfaceBlocked(screen !== 'browser');
  }, [screen]);

  useEffect(() => {
    void useBrowserStore.getState().initialize();
  }, []);

  const lastBackAt = useRef(0);
  const handleBack = useCallback(() => {
    const state = useBrowserStore.getState();
    if (state.menuOpen) {
      state.setMenuOpen(false);
      return;
    }
    if (state.siteInfoOpen) {
      state.closeSiteInfo();
      return;
    }
    if (state.pendingPermission) {
      void state.respondToPermission(false, false);
      return;
    }
    if (state.longPress) {
      state.dismissLongPress();
      return;
    }
    if (state.fullscreen) {
      void state.exitFullscreen();
      return;
    }
    const navigation = useNavigationStore.getState();
    if (navigation.stack.length > 1) {
      navigation.pop();
      return;
    }
    const tab = state.tabs.find((entry) => entry.id === state.activeTabId);
    if (tab && !tab.suspended && tab.canGoBack) {
      void state.goBack();
      return;
    }
    // Android pattern: the first back press warns, a second one within two seconds exits.
    const now = Date.now();
    if (now - lastBackAt.current < 2000) {
      void CapacitorApp.exitApp();
      return;
    }
    lastBackAt.current = now;
    state.notify('Press back again to exit', 'info');
  }, []);

  useBackNavigation(handleBack);

  if (fatalError) return <FatalScreen message={fatalError} />;
  if (!initialized) {
    return <BootScreen message={starting ? 'Starting the WebView host…' : 'Preparing Vela…'} />;
  }

  return (
    <div className="v-app">
      {/* The browser stays mounted underneath so its native surface is never torn down for a
          push-navigation; every other screen animates in and out over it. */}
      <BrowserScreen />
      <AnimatePresence initial={false}>
        {screen !== 'browser' ? (
          <motion.div
            key={screen}
            className="v-screen-motion"
            initial={{ opacity: 0, y: 10, scale: 0.995 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18, ease: [0.22, 0.7, 0.24, 1] }}
          >
            {screen === 'tabs' ? <TabsScreen /> : null}
            {screen === 'bookmarks' ? <BookmarksScreen /> : null}
            {screen === 'history' ? <HistoryScreen /> : null}
            {screen === 'downloads' ? <DownloadsScreen /> : null}
            {screen === 'devtools' ? <DevToolsScreen /> : null}
            {screen === 'settings' ? <SettingsScreen /> : null}
            {screen === 'privacy' ? <PrivacyScreen /> : null}
            {screen === 'site-settings' ? <SiteSettingsScreen /> : null}
            {screen === 'extensions' ? <ExtensionsScreen /> : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
      <PermissionSheet />
      <LongPressSheet />
      <HomeEditorSheet
        open={homeEditorOpen}
        initialMode={homeEditorMode}
        onClose={() => useBrowserStore.getState().closeHomeEditor()}
      />
      <NoticeToast />
    </div>
  );
}

/**
 * Framework7 is the UI framework for the whole app: the App container supplies the theme,
 * ripple and platform classes the components rely on, and every screen is composed from
 * Framework7 components plus the project's design tokens.
 */
export function App() {
  return (
    <Framework7App theme="md" name="Vela" className="v-app-root">
      <Shell />
    </Framework7App>
  );
}
