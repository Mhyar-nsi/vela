import { create } from 'zustand';
import {
  TabSettingsSchema,
  type BrowserInfo,
  type NativeEvent,
  type PageSourceResult,
  type TabSettings,
  type TabStatePatch,
} from '@/schemas/native';
import {
  buildTabSettings,
  resolveSearchEngine,
  type BrowserPreferences,
  type SiteOverrides,
} from '@/schemas/settings';
import type {
  ClosedTab,
  EngineCapabilities,
  EngineKind,
  TabRecord,
} from '@/services/native-browser/engine';
import { getEngine } from '@/services/native-browser/runtime';
import { repositories } from '@/services/storage';
import { recordConsoleMessage, recordNetworkEntries, useDevToolsStore } from '@/stores/devtools.store';
import { useDownloadsStore } from '@/stores/downloads.store';
import { useSettingsStore } from '@/stores/settings.store';
import { newId, newTabId } from '@/utils/id';
import { resolveAddressInput, getOrigin, getSiteKey, isHttpUrl, safeParseUrl } from '@/utils/url';

export type TabError = NonNullable<TabStatePatch['error']>;

export interface TabMeta extends TabRecord {
  progress: number;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  secure: boolean;
  error: TabError | null;
  desktopMode: boolean;
  previewDataUrl: string | null;
  /**
   * True once the page has painted its first frame. Until then the native WebView is kept
   * hidden, so a navigation never shows the blank white view Android creates by default.
   */
  painted: boolean;
  /** True while a load started from the new-tab home page is still painting. */
  fromHome: boolean;
  /** True when no native WebView exists for this tab (never created, or destroyed to reclaim memory). */
  suspended: boolean;
}

export interface PendingPermission {
  requestId: string;
  kind: 'camera' | 'microphone' | 'cameraAndMicrophone' | 'geolocation' | 'protectedMedia';
  origin: string;
  tabId: string;
}

export interface LongPressTarget {
  url: string | null;
  text: string | null;
  imageUrl: string | null;
}

export interface Notice {
  id: number;
  message: string;
  tone: 'info' | 'warning' | 'error';
}

interface BrowserState {
  initialized: boolean;
  starting: boolean;
  engineKind: EngineKind;
  capabilities: EngineCapabilities;
  isPrivate: boolean;
  tabs: TabMeta[];
  activeTabId: string | null;
  overlayVisible: boolean;
  /**
   * True while a React screen (tabs, settings, devtools…) is on top of the browser. The
   * native WebView paints above the document, so this is the single lock that guarantees a
   * pushed screen can never be covered by a page — even if a stale layout measurement or a
   * page fullscreen request arrives afterwards.
   */
  surfaceBlocked: boolean;
  /** A page currently owns a native fullscreen surface (usually a video). */
  fullscreen: boolean;
  remoteDebugging: boolean;
  /**
   * Bumped whenever the address field should take focus (a new tab was just opened).
   * A counter instead of a boolean so repeated requests each trigger the effect.
   */
  addressFocusToken: number;
  /** Menu sheet visibility lives here so the Android back button can close it. */
  menuOpen: boolean;
  /** Page-info sheet opened from the icon at the left of the address bar. */
  siteInfoOpen: boolean;
  /** Home-page editor sheet (shortcuts and folders), reachable from the menu and settings. */
  homeEditorOpen: boolean;
  homeEditorMode: 'shortcuts' | 'folders';
  insets: { top: number; bottom: number; left: number; right: number; keyboard: number };
  online: boolean;
  pendingPermission: PendingPermission | null;
  longPress: LongPressTarget | null;
  recentlyClosed: ClosedTab[];
  info: BrowserInfo | null;
  notice: Notice | null;
  fatalError: string | null;

  initialize: () => Promise<void>;
  createTab: (url?: string, options?: { activate?: boolean }) => Promise<string>;
  /** Opens a fresh tab and puts the cursor in its address field, ready for typing. */
  openNewTab: () => Promise<void>;
  focusAddress: () => void;
  selectTab: (tabId: string) => Promise<void>;
  closeTab: (tabId: string) => Promise<void>;
  closeAllTabs: () => Promise<void>;
  duplicateTab: (tabId: string) => Promise<void>;
  reopenRecentlyClosed: (closedId: string) => Promise<void>;
  clearRecentlyClosed: () => Promise<void>;
  navigate: (input: string) => Promise<void>;
  navigateTo: (url: string, options?: { newTab?: boolean }) => Promise<void>;
  goBack: () => Promise<void>;
  goForward: () => Promise<void>;
  reload: () => Promise<void>;
  stopLoading: () => Promise<void>;
  goHome: () => Promise<void>;
  setViewport: (visible: boolean, rect: { x: number; y: number; width: number; height: number }) => Promise<void>;
  setSurfaceBlocked: (blocked: boolean) => Promise<void>;
  exitFullscreen: () => Promise<void>;
  setRemoteDebugging: (enabled: boolean) => Promise<void>;
  /** Captures a still of the active page for tab previews and sheet backdrops. */
  capturePreview: (tabId: string) => Promise<void>;
  toggleDesktopMode: () => Promise<void>;
  respondToPermission: (allow: boolean, remember: boolean) => Promise<void>;
  dismissLongPress: () => void;
  setMenuOpen: (open: boolean) => void;
  openSiteInfo: () => Promise<void>;
  closeSiteInfo: () => void;
  openHomeEditor: (mode?: 'shortcuts' | 'folders') => void;
  closeHomeEditor: () => void;
  dismissNotice: () => void;
  notify: (message: string, tone?: Notice['tone']) => void;
  refreshInfo: () => Promise<void>;
  startPrivateSession: () => Promise<void>;
  endPrivateSession: () => Promise<void>;
  handleEvent: (event: NativeEvent) => void;
  applyPreferences: (preferences: BrowserPreferences) => Promise<void>;
  applySiteSettings: (origin: string) => Promise<void>;
  clearSiteData: (origin: string) => Promise<void>;
  getPageSource: (mode: 'dom' | 'original') => Promise<PageSourceResult>;
}

/** Keep at most this many live WebViews; beyond it, least-recently-used tabs are suspended. */
const LIVE_TAB_LIMIT = 4;
const PERSIST_DEBOUNCE_MS = 700;
/**
 * New tabs warm their WebView in the background. Creating a WebView is the single most
 * expensive step of the first navigation, so doing it after the home page has settled is what
 * makes tapping a shortcut feel instant instead of stalling for a moment.
 */
const PREWARM_DELAY_MS = 320;
const HISTORY_PRUNE_INTERVAL_MS = 6 * 60 * 60 * 1000;

let persistTimer: ReturnType<typeof setTimeout> | null = null;
let lastPruneAt = 0;
let unsubscribeEngine: (() => void) | null = null;
let noticeCounter = 0;
const lastRecordedUrl = new Map<string, string>();
const prewarmTimers = new Map<string, ReturnType<typeof setTimeout>>();

const emptyTab = (url: string): Omit<TabMeta, 'id' | 'createdAt' | 'lastActiveAt'> => ({
  url,
  title: url === '' ? 'New tab' : (getSiteKey(url) ?? url),
  faviconUrl: null,
  progress: 0,
  loading: false,
  canGoBack: false,
  canGoForward: false,
  secure: url.startsWith('https://'),
  error: null,
  desktopMode: false,
  previewDataUrl: null,
  painted: false,
  fromHome: false,
  suspended: true,
});

const buildSiteOverrides = (record: {
  javaScriptEnabled: boolean | null;
  desktopMode: boolean | null;
}): SiteOverrides => {
  const overrides: SiteOverrides = {};
  if (record.javaScriptEnabled !== null) overrides.javaScriptEnabled = record.javaScriptEnabled;
  if (record.desktopMode !== null) overrides.desktopMode = record.desktopMode;
  return overrides;
};

const buildSettingsFor = async (url: string): Promise<TabSettings> => {
  const preferences = useSettingsStore.getState().preferences;
  const origin = getOrigin(url);
  const record = origin ? await repositories.permissions.get(origin) : null;
  const overrides = record ? buildSiteOverrides(record) : {};
  const customUserAgent =
    preferences.userAgentMode === 'custom' && preferences.customUserAgent.trim().length > 0
      ? preferences.customUserAgent.trim()
      : null;
  const userAgent = record?.userAgent ?? customUserAgent;
  return TabSettingsSchema.parse(buildTabSettings(preferences, overrides, userAgent));
};

export const useBrowserStore = create<BrowserState>((set, get) => {
  const engine = () => getEngine();

  const updateTab = (tabId: string, patch: Partial<TabMeta>): void => {
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === tabId ? { ...tab, ...patch } : tab)),
    }));
  };

  const activeTab = (): TabMeta | null => {
    const { tabs, activeTabId } = get();
    return tabs.find((tab) => tab.id === activeTabId) ?? null;
  };

  const inform = (message: string, tone: Notice['tone'] = 'info'): void => {
    noticeCounter += 1;
    set({ notice: { id: noticeCounter, message, tone } });
  };

  const schedulePersist = (): void => {
    if (get().isPrivate) return;
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      persistTimer = null;
      const { tabs, isPrivate } = get();
      if (isPrivate) return;
      const records: TabRecord[] = tabs
        .filter((tab) => tab.url !== '')
        .map(({ id, url, title, faviconUrl, createdAt, lastActiveAt }) => ({
          id,
          url,
          title,
          faviconUrl,
          createdAt,
          lastActiveAt,
        }));
      void repositories.session.saveTabs(records).catch((error: unknown) => {
        console.warn('[browser] could not persist tab session', error);
      });
    }, PERSIST_DEBOUNCE_MS);
  };

  const materialize = async (tab: TabMeta, activate: boolean): Promise<void> => {
    const settings = await buildSettingsFor(tab.url);
    await engine().createTab({ tabId: tab.id, url: tab.url, settings, activate });
    updateTab(tab.id, { suspended: false, desktopMode: settings.desktopMode, error: null });
  };

  const cancelPrewarm = (tabId: string): void => {
    const timer = prewarmTimers.get(tabId);
    if (timer) {
      clearTimeout(timer);
      prewarmTimers.delete(tabId);
    }
  };

  const prewarmStartTab = (tabId: string): void => {
    cancelPrewarm(tabId);
    const timer = setTimeout(() => {
      prewarmTimers.delete(tabId);
      const tab = get().tabs.find((entry) => entry.id === tabId);
      if (!tab || tab.url !== '' || !tab.suspended) return;
      void materialize(tab, true).catch((error: unknown) => {
        console.warn('[browser] could not prewarm the tab', error);
      });
    }, PREWARM_DELAY_MS);
    prewarmTimers.set(tabId, timer);
  };

  const ensureMaterialized = async (tabId: string, activate: boolean): Promise<TabMeta | null> => {
    const tab = get().tabs.find((entry) => entry.id === tabId);
    if (!tab) return null;
    if (tab.url === '') return tab;
    if (tab.suspended) {
      await materialize(tab, activate);
      return get().tabs.find((entry) => entry.id === tabId) ?? null;
    }
    return tab;
  };

  const recordHistory = (tab: TabMeta): void => {
    const preferences = useSettingsStore.getState().preferences;
    if (get().isPrivate || !preferences.recordHistory) return;
    if (!isHttpUrl(tab.url)) return;
    if (lastRecordedUrl.get(tab.id) === tab.url) return;
    lastRecordedUrl.set(tab.id, tab.url);
    void repositories.history
      .record(tab.url, tab.title || (getSiteKey(tab.url) ?? tab.url))
      .catch((error: unknown) => console.warn('[browser] history write failed', error));
    const now = Date.now();
    if (now - lastPruneAt > HISTORY_PRUNE_INTERVAL_MS) {
      lastPruneAt = now;
      void repositories.history.prune(preferences.historyRetentionDays);
    }
  };

  const suspendStaleTabs = async (keepId: string): Promise<void> => {
    const { tabs, isPrivate } = get();
    if (isPrivate) return;
    const live = tabs
      .filter((tab) => !tab.suspended && tab.id !== keepId && tab.url !== '')
      .sort((a, b) => b.lastActiveAt - a.lastActiveAt);
    const excess = live.slice(LIVE_TAB_LIMIT - 1);
    for (const tab of excess) {
      try {
        await engine().suspendTab(tab.id);
        updateTab(tab.id, { suspended: true, loading: false });
      } catch (error) {
        console.warn('[browser] could not suspend tab', tab.id, error);
      }
    }
  };

  const capturePreview = async (tabId: string): Promise<void> => {
    if (!get().capabilities.tabPreviews) return;
    const tab = get().tabs.find((entry) => entry.id === tabId);
    if (!tab || tab.suspended || tab.url === '') return;
    try {
      const preview = await engine().capturePreview(tabId);
      if (preview.dataUrl) updateTab(tabId, { previewDataUrl: preview.dataUrl });
    } catch (error) {
      console.warn('[browser] preview capture failed', error);
    }
  };

  const permissionsFor = async (
    origin: string,
    kind: PendingPermission['kind'],
  ): Promise<'allow' | 'block' | 'ask'> => {
    const record = await repositories.permissions.get(origin);
    if (kind === 'geolocation') return record.geolocation;
    if (kind === 'microphone') return record.microphone;
    return record.camera;
  };

  return {
    initialized: false,
    starting: false,
    engineKind: 'native',
    capabilities: {
      consoleCapture: false,
      networkDiagnostics: false,
      longPressInspection: false,
      pageSource: false,
      privateBrowsing: false,
      downloads: false,
      fileUploads: false,
      tabPreviews: false,
      evaluateJavaScript: false,
      nativePermissions: false,
    },
    isPrivate: false,
    tabs: [],
    activeTabId: null,
    overlayVisible: false,
    surfaceBlocked: false,
    fullscreen: false,
        remoteDebugging: false,
    addressFocusToken: 0,
    menuOpen: false,
    siteInfoOpen: false,
    homeEditorOpen: false,
    homeEditorMode: 'shortcuts',
    insets: { top: 0, bottom: 0, left: 0, right: 0, keyboard: 0 },
    online: true,
    pendingPermission: null,
    longPress: null,
    recentlyClosed: [],
    info: null,
    notice: null,
    fatalError: null,

    initialize: async () => {
      if (get().initialized || get().starting) return;
      set({ starting: true, fatalError: null });
      try {
        await useSettingsStore.getState().hydrate();
        const preferences = useSettingsStore.getState().preferences;
        const browserEngine = engine();
        await browserEngine.initialize();

        let info: BrowserInfo | null = null;
        try {
          info = await browserEngine.getBrowserInfo();
        } catch (error) {
          console.warn('[browser] could not read browser info', error);
        }
        const isPrivate = info?.isPrivate ?? false;

        unsubscribeEngine?.();
        unsubscribeEngine = browserEngine.subscribe((event) => get().handleEvent(event));

        useDevToolsStore.getState().setCapabilities(browserEngine.capabilities, browserEngine.kind);

        set({
          engineKind: browserEngine.kind,
          capabilities: browserEngine.capabilities,
          isPrivate,
          info,
          remoteDebugging: info?.remoteDebugging ?? false,
          fullscreen: info?.fullscreen ?? false,
        });

        if (browserEngine.capabilities.downloads) {
          void useDownloadsStore.getState().refresh();
        }

        await browserEngine.setSafeBrowsing(preferences.safeBrowsingEnabled);
        await browserEngine.setConsoleCapture(
          preferences.devToolsEnabled && preferences.consoleCaptureEnabled,
        );
        await browserEngine.setNetworkCapture(
          preferences.devToolsEnabled && preferences.networkCaptureEnabled,
        );

        const recentlyClosed = await repositories.session.listClosed();
        set({ recentlyClosed });

        let restoredAny = false;
        if (!isPrivate && preferences.keepTabsOnExit) {
          const saved = await repositories.session.loadTabs();
          const valid = saved
            .filter((record) => isHttpUrl(record.url))
            .slice(0, preferences.maxTabs);
          if (valid.length > 0) {
            const now = Date.now();
            const metas: TabMeta[] = valid.map((record, index) => ({
              ...record,
              progress: 0,
              loading: false,
              canGoBack: false,
              canGoForward: false,
              secure: record.url.startsWith('https://'),
              error: null,
              desktopMode: preferences.desktopMode,
              previewDataUrl: null,
              painted: false,
              fromHome: false,
              suspended: true,
              lastActiveAt: index === 0 ? now : record.lastActiveAt,
            }));
            set({ tabs: metas, activeTabId: metas[0]?.id ?? null });
            const first = metas[0];
            if (first) {
              await materialize(first, true);
              restoredAny = true;
            }
            inform(`Restored ${metas.length} ${metas.length === 1 ? 'tab' : 'tabs'}`);
          }
        }

        if (!restoredAny) {
          const tabId = await get().createTab('', { activate: true });
          set({ activeTabId: tabId });
        }

        // An ACTION_VIEW intent that started the app is opened once, after tabs exist.
        const launchUrl = await browserEngine.consumeLaunchUrl().catch(() => null);
        if (launchUrl) await get().navigateTo(launchUrl);

        set({ initialized: true, starting: false });

        useSettingsStore.subscribe((state, previous) => {
          if (state.preferences !== previous.preferences && get().initialized) {
            void get().applyPreferences(state.preferences);
          }
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'The browser failed to start';
        console.error('[browser] initialization failed', error);
        set({ starting: false, initialized: false, fatalError: message });
      }
    },

    openNewTab: async () => {
      await get().createTab('', { activate: true });
      get().focusAddress();
    },

    focusAddress: () => set((state) => ({ addressFocusToken: state.addressFocusToken + 1 })),

    createTab: async (url = '', options) => {
      const preferences = useSettingsStore.getState().preferences;
      const { tabs } = get();
      if (tabs.length >= preferences.maxTabs) {
        const candidates = tabs
          .filter((tab) => tab.id !== get().activeTabId)
          .sort((a, b) => a.lastActiveAt - b.lastActiveAt);
        const victim = candidates[0];
        if (victim) {
          await get().closeTab(victim.id);
        } else {
          inform(`Tab limit reached (${preferences.maxTabs}). Close a tab first.`, 'warning');
          return get().activeTabId ?? '';
        }
      }
      const now = Date.now();
      const id = newTabId();
      const meta: TabMeta = { id, createdAt: now, lastActiveAt: now, ...emptyTab(url) };
      set((state) => ({ tabs: [...state.tabs, meta] }));
      if (options?.activate !== false) {
        await get().selectTab(id);
      }
      if (url !== '' && options?.activate === false) {
        const created = get().tabs.find((tab) => tab.id === id);
        if (created?.suspended) await materialize(created, false);
      }
      // A blank tab has no page yet, so its WebView is built in the background while the home
      // screen is already interactive. The first address the user opens then only loads.
      if (url === '') prewarmStartTab(id);
      schedulePersist();
      return id;
    },

    selectTab: async (tabId) => {
      const { tabs, activeTabId } = get();
      const target = tabs.find((tab) => tab.id === tabId);
      if (!target) return;
      if (activeTabId === tabId) {
        await ensureMaterialized(tabId, true);
        return;
      }
      if (activeTabId) {
        // The preview is a PixelCopy of the page; never let a slow capture hold up the switch.
        await Promise.race([
          capturePreview(activeTabId),
          new Promise((resolve) => window.setTimeout(resolve, 180)),
        ]);
      }
      set((state) => ({
        activeTabId: tabId,
        tabs: state.tabs.map((tab) =>
          tab.id === tabId ? { ...tab, lastActiveAt: Date.now() } : tab,
        ),
      }));
      try {
        const wasSuspended = target.suspended || target.url === '';
        const materialized = await ensureMaterialized(tabId, true);
        if (!wasSuspended && materialized && !materialized.suspended) {
          await engine().activateTab(tabId);
        }
        await suspendStaleTabs(tabId);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not open tab';
        updateTab(tabId, { error: { kind: 'network', message, failingUrl: target.url } });
        inform(message, 'error');
      }
      schedulePersist();
    },

    closeTab: async (tabId) => {
      const { tabs, activeTabId } = get();
      const tab = tabs.find((entry) => entry.id === tabId);
      if (!tab) return;
      cancelPrewarm(tabId);
      if (tab.url !== '') {
        const closed: ClosedTab = {
          id: newId('cls'),
          url: tab.url,
          title: tab.title,
          faviconUrl: tab.faviconUrl,
          closedAt: Date.now(),
        };
        await repositories.session.pushClosed(closed);
        set((state) => ({ recentlyClosed: [closed, ...state.recentlyClosed].slice(0, 25) }));
      }
      if (!tab.suspended) {
        try {
          await engine().closeTab(tabId);
        } catch (error) {
          console.warn('[browser] native close failed', error);
        }
      }
      useDevToolsStore.getState().dropTab(tabId);
      lastRecordedUrl.delete(tabId);
      const remaining = get().tabs.filter((entry) => entry.id !== tabId);
      set({ tabs: remaining });
      if (activeTabId === tabId) {
        const next = remaining[remaining.length - 1];
        // Closing the last tab leaves the browser empty on purpose: Chrome does not invent a
        // replacement tab, and the empty state offers a single "new tab" action instead.
        if (next) {
          set({ activeTabId: null });
          await get().selectTab(next.id);
        } else {
          set({ activeTabId: null });
        }
      }
      schedulePersist();
    },

    closeAllTabs: async () => {
      const { tabs } = get();
      for (const tab of tabs) {
        if (tab.url !== '') {
          await repositories.session.pushClosed({
            id: newId('cls'),
            url: tab.url,
            title: tab.title,
            faviconUrl: tab.faviconUrl,
            closedAt: Date.now(),
          });
        }
        cancelPrewarm(tab.id);
        if (!tab.suspended) {
          try {
            await engine().closeTab(tab.id);
          } catch {
            // Tab is going away regardless; a failed native close is logged once by the plugin.
          }
        }
        useDevToolsStore.getState().dropTab(tab.id);
      }
      set({ tabs: [], activeTabId: null });
      try {
        await engine().closeAllTabs();
      } catch (error) {
        console.warn('[browser] closeAllTabs failed', error);
      }
      const closed = await repositories.session.listClosed();
      set({ recentlyClosed: closed });
      schedulePersist();
    },

    duplicateTab: async (tabId) => {
      const tab = get().tabs.find((entry) => entry.id === tabId);
      if (!tab) return;
      const newTab = await get().createTab(tab.url, { activate: true });
      updateTab(newTab, { title: tab.title });
    },

    reopenRecentlyClosed: async (closedId) => {
      const entry = get().recentlyClosed.find((item) => item.id === closedId);
      if (!entry) return;
      await get().createTab(entry.url, { activate: true });
      await repositories.session.removeClosed(closedId);
      set((state) => ({ recentlyClosed: state.recentlyClosed.filter((item) => item.id !== closedId) }));
    },

    clearRecentlyClosed: async () => {
      await repositories.session.clearClosed();
      set({ recentlyClosed: [] });
    },

    navigate: async (input) => {
      const tab = activeTab();
      if (!tab) return;
      const preferences = useSettingsStore.getState().preferences;
      const engineConfig = resolveSearchEngine(preferences);
      const resolution = resolveAddressInput(input, engineConfig, {
        httpsFirst: preferences.httpsFirst,
        allowCleartext: preferences.allowCleartext,
      });
      switch (resolution.kind) {
        case 'url': {
          if (resolution.upgradedFromHttp && preferences.httpsFirst) {
            inform('Upgraded to HTTPS because cleartext HTTP is disabled.', 'info');
          }
          await get().navigateTo(resolution.url);
          return;
        }
        case 'search': {
          await get().navigateTo(resolution.url);
          return;
        }
        case 'external': {
          try {
            await engine().openExternal(resolution.url);
            inform(`Opened ${resolution.scheme}: link in another app`);
          } catch (error) {
            inform(error instanceof Error ? error.message : 'No app can open that link', 'error');
          }
          return;
        }
        case 'invalid': {
          inform(resolution.reason, 'warning');
          return;
        }
      }
    },

    navigateTo: async (url, options) => {
      if (options?.newTab) {
        const preferences = useSettingsStore.getState().preferences;
        if (isHttpUrl(url) && url.startsWith('http:')) {
          inform('This link uses insecure HTTP.', 'warning');
        }
        if (get().tabs.length >= preferences.maxTabs) {
          inform(`Tab limit reached (${preferences.maxTabs}). Close a tab first.`, 'warning');
          return;
        }
        await get().createTab(url, { activate: true });
        return;
      }
      const tab = activeTab();
      if (!tab) return;
      const preference = useSettingsStore.getState().preferences;
      if (preference.httpsFirst && !preference.allowCleartext) {
        const parsed = safeParseUrl(url);
        if (parsed && parsed.protocol === 'http:') {
          parsed.protocol = 'https:';
          url = parsed.toString();
        }
      }
      cancelPrewarm(tab.id);
      // Only a tab whose WebView has never painted hides its surface; a link followed inside a
      // page must keep that page on screen until the next document commits. `fromHome` keeps the
      // start page visible for that first paint, so the transition out of home is filled.
      const firstPaint = tab.suspended || tab.url === '';
      updateTab(tab.id, {
        url,
        loading: true,
        progress: 5,
        error: null,
        ...(firstPaint ? { painted: false } : {}),
        fromHome: tab.url === '',
      });
      set({ overlayVisible: true });
      lastRecordedUrl.delete(tab.id);
      try {
        if (tab.suspended) {
          const fresh = get().tabs.find((entry) => entry.id === tab.id);
          if (!fresh) return;
          await materialize({ ...fresh, url }, true);
        } else {
          await engine().navigate(tab.id, url);
        }
        schedulePersist();
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Navigation failed';
        updateTab(tab.id, { loading: false, progress: 0, error: { kind: 'network', message, failingUrl: url } });
        inform(message, 'error');
      }
    },

    goBack: async () => {
      const tab = activeTab();
      if (!tab || tab.suspended || !tab.canGoBack) return;
      await engine().goBack(tab.id);
    },

    goForward: async () => {
      const tab = activeTab();
      if (!tab || tab.suspended || !tab.canGoForward) return;
      await engine().goForward(tab.id);
    },

    reload: async () => {
      const tab = activeTab();
      if (!tab || tab.url === '') return;
      if (tab.suspended) {
        await ensureMaterialized(tab.id, true);
        return;
      }
      await engine().reload(tab.id);
    },

    stopLoading: async () => {
      const tab = activeTab();
      if (!tab || tab.suspended) return;
      await engine().stopLoading(tab.id);
    },

    goHome: async () => {
      const preferences = useSettingsStore.getState().preferences;
      const tab = activeTab();
      if (!tab) {
        await get().openNewTab();
        return;
      }
      // An empty home page is the new-tab surface itself — the same page the app opens on.
      // Navigating away from a real site to it also releases the native WebView, so the
      // start page is React and never a blank rendered document.
      if (preferences.homePage.trim().length === 0) {
        lastRecordedUrl.delete(tab.id);
        updateTab(tab.id, {
          url: '',
          title: 'New tab',
          faviconUrl: null,
          progress: 0,
          loading: false,
          canGoBack: false,
          canGoForward: false,
          secure: false,
          error: null,
          previewDataUrl: null,
          painted: false,
          fromHome: false,
        });
        set({ overlayVisible: false });
        if (!tab.suspended) {
          try {
            await engine().navigate(tab.id, 'about:blank');
            await engine().setViewport(false, { x: 0, y: 0, width: 0, height: 0 });
          } catch (error) {
            console.warn('[browser] could not release the page for the start screen', error);
          }
        }
        schedulePersist();
        return;
      }
      await get().navigateTo(preferences.homePage);
    },

    capturePreview,

    setViewport: async (visible, rect) => {
      const shouldShow =
        visible && !get().surfaceBlocked && !get().fullscreen && (activeTab()?.url ?? '') !== '';
      set({ overlayVisible: shouldShow });
      try {
        await engine().setViewport(shouldShow, rect);
      } catch (error) {
        console.warn('[browser] setViewport failed', error);
      }
    },

    setSurfaceBlocked: async (blocked) => {
      if (get().surfaceBlocked === blocked) return;
      set({ surfaceBlocked: blocked });
      if (!blocked) return;
      // Detach immediately, synchronously with the navigation that asked for it: the native
      // view runs on the UI thread above the document, so waiting for a layout effect is one
      // frame in which the page is painted over the screen being opened.
      set({ overlayVisible: false });
      try {
        await engine().setViewport(false, { x: 0, y: 0, width: 0, height: 0 });
      } catch (error) {
        console.warn('[browser] could not hide the page surface', error);
      }
    },

    exitFullscreen: async () => {
      try {
        await engine().exitFullscreen();
      } catch (error) {
        console.warn('[browser] could not exit fullscreen', error);
      }
      set({ fullscreen: false });
    },

    setRemoteDebugging: async (enabled) => {
      try {
        const applied = await engine().setRemoteDebugging(enabled);
        set({ remoteDebugging: applied });
        inform(applied ? 'Remote debugging enabled — connect with chrome://inspect' : 'Remote debugging disabled');
      } catch (error) {
        inform(error instanceof Error ? error.message : 'Could not change remote debugging', 'error');
      }
    },

    toggleDesktopMode: async () => {
      const tab = activeTab();
      if (!tab) return;
      const next = !tab.desktopMode;
      updateTab(tab.id, { desktopMode: next });
      const origin = getOrigin(tab.url);
      if (origin) {
        await repositories.permissions.update(origin, { desktopMode: next });
      }
      const preferences = useSettingsStore.getState().preferences;
      const settings = await buildSettingsFor(tab.url);
      const affected = get().tabs.filter((entry) => !entry.suspended && getOrigin(entry.url) === origin);
      for (const entry of affected) {
        try {
          await engine().updateTabSettings(entry.id, settings);
          updateTab(entry.id, { desktopMode: settings.desktopMode });
        } catch (error) {
          console.warn('[browser] could not apply desktop mode', error);
        }
      }
      const current = get().tabs.find((entry) => entry.id === tab.id);
      if (current?.suspended) {
        await ensureMaterialized(tab.id, true);
      } else {
        await engine().reload(tab.id);
      }
      inform(
        next ? 'Desktop site requested — the page reloads' : `Back to ${preferences.userAgentMode === 'desktop' ? 'desktop' : 'mobile'} layout`,
      );
    },

    respondToPermission: async (allow, remember) => {
      const pending = get().pendingPermission;
      if (!pending) return;
      set({ pendingPermission: null });
      try {
        await engine().respondPermission(pending.requestId, allow, remember);
      } catch (error) {
        inform(error instanceof Error ? error.message : 'Could not answer the permission request', 'error');
        return;
      }
      if (remember) {
        const patch =
          pending.kind === 'geolocation'
            ? { geolocation: allow ? ('allow' as const) : ('block' as const) }
            : pending.kind === 'microphone'
              ? { microphone: allow ? ('allow' as const) : ('block' as const) }
              : { camera: allow ? ('allow' as const) : ('block' as const) };
        await repositories.permissions.update(pending.origin, patch);
      }
    },

    dismissLongPress: () => set({ longPress: null }),

    setMenuOpen: (menuOpen) => set({ menuOpen }),

    openSiteInfo: async () => {
      if (get().fullscreen) await get().exitFullscreen();
      const tab = activeTab();
      if (tab && tab.url !== '' && !tab.suspended) {
        // Freeze the page first: the native view has to step aside for the sheet and the still
        // keeps the panel looking like it belongs to the page underneath.
        await Promise.race([
          get().capturePreview(tab.id),
          new Promise((resolve) => window.setTimeout(resolve, 220)),
        ]);
      }
      await get().setViewport(false, { x: 0, y: 0, width: 0, height: 0 });
      set({ siteInfoOpen: true });
    },

    closeSiteInfo: () => set({ siteInfoOpen: false }),

    openHomeEditor: (mode = 'shortcuts') => set({ homeEditorOpen: true, homeEditorMode: mode }),

    closeHomeEditor: () => set({ homeEditorOpen: false }),

    dismissNotice: () => set({ notice: null }),

    notify: (message, tone = 'info') => inform(message, tone),

    refreshInfo: async () => {
      try {
        const info = await engine().getBrowserInfo();
        set({ info, remoteDebugging: info.remoteDebugging, fullscreen: info.fullscreen });
      } catch (error) {
        console.warn('[browser] info refresh failed', error);
      }
    },

    startPrivateSession: async () => {
      try {
        await engine().startPrivateSession();
      } catch (error) {
        inform(error instanceof Error ? error.message : 'Private browsing is unavailable', 'error');
      }
    },

    endPrivateSession: async () => {
      try {
        await engine().endPrivateSession();
      } catch (error) {
        inform(error instanceof Error ? error.message : 'Could not close the private session', 'error');
      }
    },

    applyPreferences: async (preferences) => {
      const browserEngine = engine();
      await browserEngine.setSafeBrowsing(preferences.safeBrowsingEnabled).catch(() => undefined);
      await browserEngine
        .setConsoleCapture(preferences.devToolsEnabled && preferences.consoleCaptureEnabled)
        .catch(() => undefined);
      await browserEngine
        .setNetworkCapture(preferences.devToolsEnabled && preferences.networkCaptureEnabled)
        .catch(() => undefined);
      for (const tab of get().tabs) {
        if (tab.suspended || tab.url === '') continue;
        try {
          const settings = await buildSettingsFor(tab.url);
          await browserEngine.updateTabSettings(tab.id, settings);
          updateTab(tab.id, { desktopMode: settings.desktopMode });
        } catch (error) {
          console.warn('[browser] could not apply settings to tab', tab.id, error);
        }
      }
      if (!get().isPrivate) schedulePersist();
    },

    applySiteSettings: async (origin) => {
      for (const tab of get().tabs) {
        if (tab.suspended || tab.url === '' || getOrigin(tab.url) !== origin) continue;
        try {
          const settings = await buildSettingsFor(tab.url);
          await engine().updateTabSettings(tab.id, settings);
          updateTab(tab.id, { desktopMode: settings.desktopMode });
        } catch (error) {
          console.warn('[browser] could not apply site settings', tab.id, error);
        }
      }
    },

    clearSiteData: async (origin) => {
      await engine().clearSiteData(origin);
    },

    getPageSource: async (mode) => {
      const tab = activeTab();
      if (!tab) throw new Error('No active tab');
      if (tab.suspended) await ensureMaterialized(tab.id, false);
      return engine().getPageSource(tab.id, mode);
    },

    handleEvent: (event) => {
      const preferences = useSettingsStore.getState().preferences;
      switch (event.type) {
        case 'tab:created': {
          if (!get().tabs.some((tab) => tab.id === event.tabId)) {
            const now = Date.now();
            set((state) => ({
              tabs: [
                ...state.tabs,
                { id: event.tabId, createdAt: now, lastActiveAt: now, ...emptyTab('') },
              ],
            }));
          }
          break;
        }
        case 'tab:state': {
          const tab = get().tabs.find((entry) => entry.id === event.tabId);
          if (!tab) break;
          const patch = event.patch;
          const merged: TabMeta = {
            ...tab,
            ...(patch.url !== undefined ? { url: patch.url } : {}),
            ...(patch.title !== undefined ? { title: patch.title } : {}),
            ...(patch.faviconUrl !== undefined ? { faviconUrl: patch.faviconUrl } : {}),
            ...(patch.progress !== undefined ? { progress: patch.progress } : {}),
            ...(patch.loading !== undefined ? { loading: patch.loading } : {}),
            ...(patch.canGoBack !== undefined ? { canGoBack: patch.canGoBack } : {}),
            ...(patch.canGoForward !== undefined ? { canGoForward: patch.canGoForward } : {}),
            ...(patch.secure !== undefined ? { secure: patch.secure } : {}),
            ...(patch.error !== undefined ? { error: patch.error } : {}),
            ...(patch.desktopMode !== undefined ? { desktopMode: patch.desktopMode } : {}),
            ...(patch.painted !== undefined
              ? { painted: patch.painted, fromHome: patch.painted ? false : tab.fromHome }
              : {}),
          };
          updateTab(event.tabId, merged);
          if (patch.loading === false && merged.url !== '') {
            recordHistory(merged);
          }
          if (patch.url !== undefined && patch.loading !== true) {
            lastRecordedUrl.delete(event.tabId);
          }
          schedulePersist();
          break;
        }
        case 'tab:closed': {
          const existed = get().tabs.some((tab) => tab.id === event.tabId);
          if (!existed) break;
          useDevToolsStore.getState().dropTab(event.tabId);
          const remaining = get().tabs.filter((tab) => tab.id !== event.tabId);
          set({ tabs: remaining });
          if (get().activeTabId === event.tabId) {
            const next = remaining[remaining.length - 1];
            // The last tab is allowed to leave the browser empty; no replacement is invented.
            set({ activeTabId: null });
            if (next) void get().selectTab(next.id);
          }
          break;
        }
        case 'tab:activated':
          if (get().activeTabId !== event.tabId) {
            updateTab(event.tabId, { lastActiveAt: Date.now() });
          }
          break;
        case 'tab:suspended':
          updateTab(event.tabId, {
            suspended: true,
            loading: false,
            progress: 0,
            painted: false,
            fromHome: false,
          });
          break;
        case 'external:url':
          void get().navigateTo(event.url, { newTab: true });
          break;
        case 'tab:preview':
          if (event.dataUrl) updateTab(event.tabId, { previewDataUrl: event.dataUrl });
          break;
        case 'tab:renderer': {
          if (event.state === 'gone') {
            updateTab(event.tabId, {
              suspended: true,
              loading: false,
              error: {
                kind: 'renderer',
                message: 'The page renderer crashed. Reload to restore this tab.',
                failingUrl: get().tabs.find((tab) => tab.id === event.tabId)?.url ?? null,
              },
            });
            if (get().activeTabId === event.tabId) {
              inform('The page renderer crashed. Tap reload to restore the tab.', 'error');
            }
          } else if (event.state === 'unresponsive') {
            inform('This page is unresponsive. You can stop loading.', 'warning');
          }
          break;
        }
        case 'console':
          if (preferences.devToolsEnabled) {
            recordConsoleMessage(
              event.tabId,
              event.level,
              event.message,
              event.timestamp,
              event.sourceUrl,
              event.line,
              preferences.consoleBufferSize,
            );
          }
          break;
        case 'network':
          if (preferences.devToolsEnabled && preferences.networkCaptureEnabled) {
            recordNetworkEntries(event.tabId, event.entries);
          }
          break;
        case 'permission': {
          void (async () => {
            try {
              const decision = await permissionsFor(event.origin, event.kind);
              if (decision !== 'ask') {
                await engine().respondPermission(event.requestId, decision === 'allow', true);
                return;
              }
              set({
                pendingPermission: {
                  requestId: event.requestId,
                  kind: event.kind,
                  origin: event.origin,
                  tabId: event.tabId,
                },
              });
            } catch (error) {
              console.warn('[browser] permission handling failed', error);
              await engine().respondPermission(event.requestId, false, false).catch(() => undefined);
            }
          })();
          break;
        }
        case 'download':
          void useDownloadsStore.getState().ingest(event.record);
          if (event.record.status === 'successful') {
            inform(`Downloaded ${event.record.fileName}`);
          }
          break;
        case 'download:event': {
          void (async () => {
            const existing = useDownloadsStore.getState().items.find((item) => item.id === event.id);
            if (!existing) return;
            await useDownloadsStore.getState().ingest({
              id: existing.id,
              url: existing.url,
              fileName: event.fileName,
              mimeType: existing.mimeType,
              bytesDownloaded: existing.bytesDownloaded,
              bytesTotal: existing.bytesTotal,
              status: event.status,
              reason: event.reason,
              localUri: event.localUri,
              startedAt: existing.startedAt,
              tabId: existing.tabId,
            });
            if (event.status === 'failed') {
              inform(`Download failed: ${event.reason ?? 'unknown error'}`, 'error');
            }
          })();
          break;
        }
        case 'page:window':
          inform('Opened the popup in a new tab');
          break;
        case 'page:link':
          if (event.url ?? event.imageUrl) {
            set({ longPress: { url: event.url, text: event.text, imageUrl: event.imageUrl } });
          }
          break;
        case 'page:error':
          updateTab(event.tabId, {
            error: { kind: event.kind, message: event.message, failingUrl: event.failingUrl },
            loading: false,
          });
          if (event.kind === 'ssl') {
            inform('Blocked: the site presented an invalid certificate.', 'error');
          }
          break;
        case 'page:fullscreen':
          // The page took over the screen (video player). The native host owns the surface and
          // the browser chrome is hidden until the player exits or the user taps the native
          // close button / presses back.
          set({ fullscreen: event.active });
          if (event.active) set({ overlayVisible: false });
          break;
        case 'insets':
          set({
            insets: {
              top: event.top,
              bottom: event.bottom,
              left: event.left,
              right: event.right,
              keyboard: event.keyboard,
            },
          });
          break;
        case 'lifecycle':
          if (event.state === 'paused' && get().activeTabId) {
            void capturePreview(get().activeTabId as string);
            schedulePersist();
          }
          break;
        case 'network:connectivity':
          set({ online: event.online });
          inform(
            event.online ? 'Back online' : 'You are offline. Pages may not load.',
            event.online ? 'info' : 'warning',
          );
          break;
      }
    },
  };
});

export const selectActiveTab = (state: BrowserState): TabMeta | null =>
  state.tabs.find((tab) => tab.id === state.activeTabId) ?? null;

export const selectTabCount = (state: BrowserState): number => state.tabs.length;
