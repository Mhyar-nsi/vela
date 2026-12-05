import type {
  ClearDataCommand,
  DownloadRecord,
  PageSourceResult,
  PreviewResult,
  EvaluateResult,
  ScreenshotResult,
} from '@/schemas/native';

export type {
  ClearDataCommand,
  DownloadRecord,
  PageSourceResult,
  PreviewResult,
  EvaluateResult,
  ScreenshotResult,
} from '@/schemas/native';
export type { NetworkEntry } from '@/schemas/native';

/** Persisted tab metadata. Kept deliberately small: it is written on every navigation. */
export interface TabRecord {
  id: string;
  url: string;
  title: string;
  faviconUrl: string | null;
  createdAt: number;
  lastActiveAt: number;
}

export interface BookmarkFolder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
}

export interface Bookmark {
  id: string;
  url: string;
  title: string;
  folderId: string | null;
  createdAt: number;
  updatedAt: number;
  /** Lower-cased `title + url`, denormalised for fast search. */
  searchText: string;
}

export interface HistoryEntry {
  id: string;
  url: string;
  title: string;
  host: string;
  visitedAt: number;
  visitCount: number;
}

export interface DownloadItem {
  id: string;
  url: string;
  fileName: string;
  mimeType: string | null;
  bytesDownloaded: number;
  bytesTotal: number;
  status: DownloadRecord['status'];
  reason: string | null;
  localUri: string | null;
  startedAt: number;
  updatedAt: number;
  tabId: string | null;
}

export interface ClosedTab {
  id: string;
  url: string;
  title: string;
  faviconUrl: string | null;
  closedAt: number;
}

export type SitePermissionDecision = 'allow' | 'block' | 'ask';

export interface SitePermissionRecord {
  origin: string;
  camera: SitePermissionDecision;
  microphone: SitePermissionDecision;
  geolocation: SitePermissionDecision;
  javaScriptEnabled: boolean | null;
  desktopMode: boolean | null;
  userAgent: string | null;
  updatedAt: number;
}

export interface HomeFolder {
  id: string;
  name: string;
  createdAt: number;
  /** Position on the new-tab grid; lower comes first. */
  order: number;
}

export interface HomeShortcut {
  id: string;
  title: string;
  url: string;
  folderId: string | null;
  createdAt: number;
  order: number;
}

export interface ConsoleEntry {
  id: string;
  tabId: string;
  level: 'log' | 'info' | 'warning' | 'error' | 'debug';
  message: string;
  timestamp: number;
  sourceUrl: string | null;
  line: number | null;
  /** Set for entries produced by the in-app console prompt rather than the page. */
  synthetic: boolean;
}

export type ScreenId =
  | 'browser'
  | 'tabs'
  | 'bookmarks'
  | 'history'
  | 'downloads'
  | 'devtools'
  | 'settings'
  | 'privacy'
  | 'site-settings'
  | 'extensions';

export type EngineKind = 'native' | 'web';

export interface EngineCapabilities {
  /** Native `WebChromeClient.onConsoleMessage` capture. */
  consoleCapture: boolean;
  /** `WebViewClient.shouldInterceptRequest` observation (request metadata only). */
  networkDiagnostics: boolean;
  /** Long-press link inspection through a one-off hit test. */
  longPressInspection: boolean;
  /** Reading the live DOM / original document source. */
  pageSource: boolean;
  /** Isolated private session with its own process + data directory. */
  privateBrowsing: boolean;
  downloads: boolean;
  fileUploads: boolean;
  tabPreviews: boolean;
  /** Running user-supplied JavaScript in the page (developer console prompt). */
  evaluateJavaScript: boolean;
  nativePermissions: boolean;
}

export interface ExportPayload {
  fileName: string;
  content: string;
}

export interface DownloadAction {
  action: 'pause' | 'resume' | 'cancel' | 'remove' | 'open' | 'share';
  id: string;
}

export interface RetryDownloadPayload {
  url: string;
  fileName: string | null;
  mimeType: string | null;
  userAgent: string;
}

/**
 * The single interface the UI talks to. `NativeBrowserEngine` is backed by the Kotlin
 * `VelaBrowser` plugin and real Android WebViews. `WebBrowserEngine` exists so the UI can be
 * developed and E2E-tested in a desktop browser; it is never selected on Android.
 */
export interface BrowserEngine {
  readonly kind: EngineKind;
  readonly capabilities: EngineCapabilities;
  initialize(): Promise<void>;
  createTab(command: import('@/schemas/native').CreateTabCommand): Promise<void>;
  activateTab(tabId: string): Promise<void>;
  closeTab(tabId: string): Promise<void>;
  closeAllTabs(): Promise<void>;
  suspendTab(tabId: string): Promise<void>;
  navigate(tabId: string, url: string): Promise<void>;
  goBack(tabId: string): Promise<void>;
  goForward(tabId: string): Promise<void>;
  reload(tabId: string): Promise<void>;
  stopLoading(tabId: string): Promise<void>;
  setViewport(visible: boolean, rect: { x: number; y: number; width: number; height: number }): Promise<void>;
  updateTabSettings(tabId: string, settings: import('@/schemas/native').TabSettings): Promise<void>;
  getPageSource(tabId: string, mode: 'dom' | 'original'): Promise<PageSourceResult>;
  evaluateJavaScript(tabId: string, code: string): Promise<EvaluateResult>;
  capturePreview(tabId: string): Promise<PreviewResult>;
  /** Full-resolution PNG of the page, for pixel-level tools. */
  captureScreenshot(tabId: string): Promise<ScreenshotResult>;
  /** Leaves a page-owned fullscreen surface and restores the browser chrome. */
  exitFullscreen(): Promise<void>;
  /** Enables/disables chrome://inspect for this app (persisted natively). */
  setRemoteDebugging(enabled: boolean): Promise<boolean>;
  getBrowserInfo(): Promise<import('@/schemas/native').BrowserInfo>;
  clearBrowsingData(command: ClearDataCommand): Promise<void>;
  /** Clears the site's web storage (localStorage, IndexedDB, …) for one origin. */
  clearSiteData(origin: string): Promise<void>;
  getStorageInfo(origin: string): Promise<{ origin: string; usage: number; quota: number }>;
  savePageSource(payload: ExportPayload): Promise<{ uri: string }>;
  respondPermission(requestId: string, allow: boolean, remember: boolean): Promise<void>;
  listDownloads(): Promise<DownloadRecord[]>;
  downloadAction(payload: DownloadAction): Promise<void>;
  retryDownload(payload: RetryDownloadPayload): Promise<DownloadRecord>;
  openExternal(url: string): Promise<void>;
  share(payload: { url: string; title: string }): Promise<void>;
  setSafeBrowsing(enabled: boolean): Promise<void>;
  setNetworkCapture(enabled: boolean): Promise<void>;
  setConsoleCapture(enabled: boolean): Promise<void>;
  /** Android only: launches the isolated private-session activity (separate process). */
  startPrivateSession(): Promise<void>;
  /** Android only: clears the private profile, finishes the activity and kills its process. */
  endPrivateSession(): Promise<void>;
  /** URL that launched the app (ACTION_VIEW), consumed once after startup. */
  consumeLaunchUrl(): Promise<string | null>;
  subscribe(listener: (event: import('@/schemas/native').NativeEvent) => void): () => void;
  dispose(): Promise<void>;
}
