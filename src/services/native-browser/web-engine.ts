import {
  BrowserInfoSchema,
  type BrowserInfo,
  type ClearDataCommand,
  type CreateTabCommand,
  type DownloadRecord,
  type EvaluateResult,
  type NativeEvent,
  type PageSourceResult,
  type PreviewResult,
  type ScreenshotResult,
  type TabSettings,
} from '@/schemas/native';
import { getDisplayHost, getSiteKey, isSecureUrl } from '@/utils/url';
import type {
  BrowserEngine,
  DownloadAction,
  EngineCapabilities,
  ExportPayload,
  RetryDownloadPayload,
} from './engine';

/**
 * DEVELOPMENT-ONLY engine.
 *
 * The product requirement is that real sites are rendered by native Android WebViews. On a
 * desktop browser there is no WebView, so this adapter renders pages in an iframe purely so
 * the interface, stores, persistence and routing can be exercised with `vite dev` and
 * Playwright. It is never selected on Android (`shouldUseWebEngine` checks the Capacitor
 * platform) and the UI shows a persistent banner while it is active.
 *
 * Known and intentional limitations, surfaced through `capabilities`:
 * - No console capture, no network diagnostics, no long-press inspection, no tab previews.
 *    All of these come from `WebChromeClient` / `WebViewClient` and cannot be observed for a
 *    cross-origin iframe.
 * - Sites that send `X-Frame-Options` / `frame-ancestors` refuse to render; the UI explains it.
 * - No isolated private session (there is no process to isolate).
 */
export class WebBrowserEngine implements BrowserEngine {
  readonly kind = 'web' as const;
  readonly capabilities: EngineCapabilities = {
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
  };

  private listeners = new Set<(event: NativeEvent) => void>();
  private readonly frames = new Map<
    string,
    {
      element: HTMLIFrameElement;
      url: string;
      title: string;
      stack: string[];
      index: number;
      createdAt: number;
    }
  >();
  private container: HTMLDivElement | null = null;
  private activeTabId: string | null = null;
  private visible = false;
  private rect = { x: 0, y: 0, width: 0, height: 0 };

  async initialize(): Promise<void> {
    if (this.container) return;
    const container = document.createElement('div');
    container.dataset['testid'] = 'web-engine-surface';
    container.style.position = 'fixed';
    container.style.overflow = 'hidden';
    container.style.background = '#0b0d10';
    container.style.zIndex = '1';
    container.style.display = 'none';
    document.body.appendChild(container);
    this.container = container;
  }

  private emit(event: NativeEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  subscribe(listener: (event: NativeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private applyLayout(): void {
    if (!this.container) return;
    this.container.style.display = this.visible ? 'block' : 'none';
    this.container.style.left = `${this.rect.x}px`;
    this.container.style.top = `${this.rect.y}px`;
    this.container.style.width = `${this.rect.width}px`;
    this.container.style.height = `${this.rect.height}px`;
  }

  private mountActive(): void {
    if (!this.container) return;
    const active = this.activeTabId ? this.frames.get(this.activeTabId) : null;
    if (!active) return;
    if (active.element.parentElement !== this.container) {
      this.container.replaceChildren(active.element);
    }
  }

  private emitState(tabId: string, overrides: Partial<Record<string, unknown>> = {}): void {
    const frame = this.frames.get(tabId);
    if (!frame) return;
    this.emit({
      type: 'tab:state',
      tabId,
      patch: {
        url: frame.url,
        title: frame.title,
        progress: 100,
        loading: false,
        canGoBack: frame.index > 0,
        canGoForward: frame.index < frame.stack.length - 1,
        secure: isSecureUrl(frame.url),
        faviconUrl: null,
        error: null,
        ...overrides,
      },
    });
  }

  async createTab(command: CreateTabCommand): Promise<void> {
    await this.initialize();
    const element = document.createElement('iframe');
    element.setAttribute('title', 'Web preview');
    element.setAttribute('referrerpolicy', 'no-referrer');
    element.style.border = '0';
    element.style.width = '100%';
    element.style.height = '100%';
    element.style.background = '#fff';
    element.addEventListener('load', () => {
      const frame = this.frames.get(command.tabId);
      if (!frame) return;
      let title = '';
      try {
        title = element.contentDocument?.title ?? '';
      } catch {
        title = '';
      }
      frame.title = title || getDisplayHost(frame.url);
      this.emitState(command.tabId);
    });
    this.frames.set(command.tabId, {
      element,
      url: command.url,
      title: getDisplayHost(command.url),
      stack: [command.url],
      index: 0,
      createdAt: Date.now(),
    });
    element.src = command.url;
    this.emit({ type: 'tab:created', tabId: command.tabId, isPrivate: false });
    this.emitState(command.tabId, { progress: 30, loading: true, title: getDisplayHost(command.url) });
    if (command.activate) {
      await this.activateTab(command.tabId);
    }
  }

  async activateTab(tabId: string): Promise<void> {
    this.activeTabId = tabId;
    const frame = this.frames.get(tabId);
    if (frame) {
      this.mountActive();
      this.emitState(tabId);
    }
    this.applyLayout();
    this.emit({ type: 'tab:activated', tabId });
  }

  async closeTab(tabId: string): Promise<void> {
    const frame = this.frames.get(tabId);
    if (!frame) return;
    frame.element.remove();
    this.frames.delete(tabId);
    if (this.activeTabId === tabId) this.activeTabId = null;
    this.emit({ type: 'tab:closed', tabId, reason: 'user' });
  }

  async closeAllTabs(): Promise<void> {
    for (const tabId of [...this.frames.keys()]) await this.closeTab(tabId);
  }

  async suspendTab(tabId: string): Promise<void> {
    const frame = this.frames.get(tabId);
    if (frame) frame.element.remove();
  }

  async navigate(tabId: string, url: string): Promise<void> {
    const frame = this.frames.get(tabId);
    if (!frame) return;
    frame.stack = [...frame.stack.slice(0, frame.index + 1), url];
    frame.index = frame.stack.length - 1;
    frame.url = url;
    frame.title = getDisplayHost(url);
    frame.element.src = url;
    this.emitState(tabId, { progress: 35, loading: true });
    this.emitState(tabId);
  }

  async goBack(tabId: string): Promise<void> {
    const frame = this.frames.get(tabId);
    if (!frame || frame.index === 0) return;
    frame.index -= 1;
    const url = frame.stack[frame.index];
    if (!url) return;
    frame.url = url;
    frame.element.src = url;
    this.emitState(tabId);
  }

  async goForward(tabId: string): Promise<void> {
    const frame = this.frames.get(tabId);
    if (!frame || frame.index >= frame.stack.length - 1) return;
    frame.index += 1;
    const url = frame.stack[frame.index];
    if (!url) return;
    frame.url = url;
    frame.element.src = url;
    this.emitState(tabId);
  }

  async reload(tabId: string): Promise<void> {
    const frame = this.frames.get(tabId);
    if (!frame) return;
    frame.element.src = frame.url;
    this.emitState(tabId, { progress: 20, loading: true });
    this.emitState(tabId);
  }

  async stopLoading(tabId: string): Promise<void> {
    const frame = this.frames.get(tabId);
    if (!frame) return;
    // An iframe cannot cancel a load, but it must not restart one either: the preview reports
    // the load as finished and leaves the current document alone.
    this.emitState(tabId, { loading: false, progress: 100 });
  }

  async setViewport(
    visible: boolean,
    rect: { x: number; y: number; width: number; height: number },
  ): Promise<void> {
    await this.initialize();
    this.visible = visible;
    this.rect = rect;
    this.mountActive();
    this.applyLayout();
  }

  async updateTabSettings(_tabId: string, _settings: TabSettings): Promise<void> {
    // No per-iframe settings exist on the web; documented in capabilities.
  }

  async getPageSource(tabId: string, mode: 'dom' | 'original'): Promise<PageSourceResult> {
    const frame = this.frames.get(tabId);
    if (!frame) throw new Error('No such tab');
    if (mode === 'dom') {
      try {
        const html = frame.element.contentDocument?.documentElement.outerHTML;
        if (html && html.length > 0) {
          return { html, mode, capturedAt: Date.now(), byteLength: html.length };
        }
      } catch {
        // Cross-origin: fall through to the network attempt below.
      }
    }
    try {
      const response = await fetch(frame.url, { credentials: 'omit' });
      const html = await response.text();
      return { html, mode, capturedAt: Date.now(), byteLength: html.length };
    } catch {
      throw new Error(
        'The web preview cannot read this page (cross-origin). Page source is only fully available in the Android app.',
      );
    }
  }

  async evaluateJavaScript(_tabId: string, _code: string): Promise<EvaluateResult> {
    throw new Error('JavaScript evaluation requires the native Android WebView.');
  }

  async capturePreview(_tabId: string): Promise<PreviewResult> {
    return { dataUrl: null, width: 0, height: 0 };
  }

  async captureScreenshot(_tabId: string): Promise<ScreenshotResult> {
    return { dataUrl: null, width: 0, height: 0 };
  }

  async exitFullscreen(): Promise<void> {
    // Fullscreen surfaces are owned by the Android host.
  }

  async setRemoteDebugging(_enabled: boolean): Promise<boolean> {
    throw new Error('Remote debugging is only available in the Android app.');
  }

  async getBrowserInfo(): Promise<BrowserInfo> {
    const frame = this.activeTabId ? this.frames.get(this.activeTabId) : null;
    return BrowserInfoSchema.parse({
      url: frame?.url ?? '',
      title: frame?.title ?? '',
      userAgent: navigator.userAgent,
      screenWidth: window.screen.width,
      screenHeight: window.screen.height,
      screenDensity: window.devicePixelRatio,
      viewportWidth: Math.round(this.rect.width),
      viewportHeight: Math.round(this.rect.height),
      devicePixelRatio: window.devicePixelRatio,
      webViewVersion: 'n/a (web preview)',
      javaScriptEnabled: true,
      secure: frame ? isSecureUrl(frame.url) : false,
      isPrivate: false,
      processName: 'browser (dev)',
      androidSdk: 0,
      remoteDebugging: false,
      fullscreen: false,
      insets: { top: 0, bottom: 0, left: 0, right: 0, keyboard: 0 },
    });
  }

  async clearBrowsingData(_command: ClearDataCommand): Promise<void> {
    throw new Error('Browsing data can only be cleared in the Android app.');
  }

  async getStorageInfo(origin: string): Promise<{ origin: string; usage: number; quota: number }> {
    return { origin, usage: 0, quota: 0 };
  }

  async clearSiteData(_origin: string): Promise<void> {
    throw new Error('Site storage can only be cleared in the Android app.');
  }

  async savePageSource(_payload: ExportPayload): Promise<{ uri: string }> {
    throw new Error('Saving to Downloads requires the Android app.');
  }

  async respondPermission(_requestId: string, _allow: boolean, _remember: boolean): Promise<void> {
    // No permission prompts exist in the web preview.
  }

  async listDownloads(): Promise<DownloadRecord[]> {
    return [];
  }

  async downloadAction(_payload: DownloadAction): Promise<void> {
    throw new Error('Downloads require the Android app.');
  }

  async retryDownload(_payload: RetryDownloadPayload): Promise<DownloadRecord> {
    throw new Error('Downloads require the Android app.');
  }

  async openExternal(url: string): Promise<void> {
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async share(payload: { url: string; title: string }): Promise<void> {
    const nav = navigator as Navigator & { share?: (data: ShareData) => Promise<void> };
    if (typeof nav.share === 'function') {
      await nav.share({ title: payload.title, url: payload.url });
      return;
    }
    await navigator.clipboard.writeText(payload.url);
  }

  async setSafeBrowsing(_enabled: boolean): Promise<void> {
    // No safe-browsing surface on the web.
  }

  async setNetworkCapture(_enabled: boolean): Promise<void> {
    // Unavailable for cross-origin iframes.
  }

  async setConsoleCapture(_enabled: boolean): Promise<void> {
    // Unavailable for cross-origin iframes.
  }

  async startPrivateSession(): Promise<void> {
    throw new Error('Private browsing requires the Android app: it runs in an isolated process.');
  }

  async endPrivateSession(): Promise<void> {
    // Nothing to tear down in the preview.
  }

  async consumeLaunchUrl(): Promise<string | null> {
    return null;
  }

  async dispose(): Promise<void> {
    await this.closeAllTabs();
    this.listeners.clear();
    this.container?.remove();
    this.container = null;
  }

  /** Exposed for tests: describe what the preview can actually see. */
  describeFrame(tabId: string): { url: string; site: string | null } | null {
    const frame = this.frames.get(tabId);
    return frame ? { url: frame.url, site: getSiteKey(frame.url) } : null;
  }
}
