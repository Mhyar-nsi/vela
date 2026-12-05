import { BrowserInfoSchema, type CreateTabCommand, type NativeEvent, type TabSettings } from '@/schemas/native';
import type { BrowserEngine, EngineCapabilities } from '@/services/native-browser/engine';

const CAPABILITIES: EngineCapabilities = {
  consoleCapture: true,
  networkDiagnostics: true,
  longPressInspection: true,
  pageSource: true,
  privateBrowsing: true,
  downloads: true,
  fileUploads: true,
  tabPreviews: true,
  evaluateJavaScript: true,
  nativePermissions: true,
};

/**
 * In-memory engine used by store tests. It records command traffic so tests can assert what the
 * controller would have sent to Android, without a WebView or an emulator.
 */
export class FakeEngine implements BrowserEngine {
  readonly kind = 'native' as const;
  readonly capabilities = CAPABILITIES;
  readonly calls: { name: string; args: unknown }[] = [];
  private listeners = new Set<(event: NativeEvent) => void>();
  private settings = new Map<string, TabSettings>();
  isPrivate = false;

  private record(name: string, args?: unknown): void {
    this.calls.push({ name, args });
  }

  callsOf(name: string): unknown[] {
    return this.calls.filter((call) => call.name === name).map((call) => call.args);
  }

  emit(event: NativeEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  async initialize(): Promise<void> {
    this.record('initialize');
  }
  async createTab(command: CreateTabCommand): Promise<void> {
    this.record('createTab', command);
    this.settings.set(command.tabId, command.settings);
    this.emit({ type: 'tab:created', tabId: command.tabId, isPrivate: this.isPrivate });
    this.emit({
      type: 'tab:state',
      tabId: command.tabId,
      patch: { url: command.url, progress: 100, loading: false, secure: true },
    });
  }
  async activateTab(tabId: string): Promise<void> {
    this.record('activateTab', tabId);
  }
  async closeTab(tabId: string): Promise<void> {
    this.record('closeTab', tabId);
  }
  async closeAllTabs(): Promise<void> {
    this.record('closeAllTabs');
  }
  async suspendTab(tabId: string): Promise<void> {
    this.record('suspendTab', tabId);
  }
  async navigate(tabId: string, url: string): Promise<void> {
    this.record('navigate', { tabId, url });
  }
  async goBack(tabId: string): Promise<void> {
    this.record('goBack', tabId);
  }
  async goForward(tabId: string): Promise<void> {
    this.record('goForward', tabId);
  }
  async reload(tabId: string): Promise<void> {
    this.record('reload', tabId);
  }
  async stopLoading(tabId: string): Promise<void> {
    this.record('stopLoading', tabId);
  }
  async setViewport(
    visible: boolean,
    rect: { x: number; y: number; width: number; height: number },
  ): Promise<void> {
    this.record('setViewport', { visible, rect });
  }
  async updateTabSettings(tabId: string, settings: TabSettings): Promise<void> {
    this.record('updateTabSettings', { tabId, settings });
    this.settings.set(tabId, settings);
  }
  async getPageSource(): Promise<{ html: string; mode: 'dom' | 'original'; capturedAt: number; byteLength: number }> {
    return { html: '<html></html>', mode: 'dom', capturedAt: Date.now(), byteLength: 13 };
  }
  async evaluateJavaScript(): Promise<{ value: string; exception: string | null }> {
    return { value: '42', exception: null };
  }
  async capturePreview(): Promise<{ dataUrl: string | null; width: number; height: number }> {
    return { dataUrl: null, width: 0, height: 0 };
  }
  async captureScreenshot(): Promise<{ dataUrl: string | null; width: number; height: number }> {
    return { dataUrl: null, width: 0, height: 0 };
  }
  async exitFullscreen(): Promise<void> {
    this.record('exitFullscreen');
  }
  async setRemoteDebugging(enabled: boolean): Promise<boolean> {
    this.record('setRemoteDebugging', enabled);
    return enabled;
  }
  async getBrowserInfo() {
    return BrowserInfoSchema.parse({
      url: '',
      title: '',
      userAgent: 'FakeAgent/1.0',
      screenWidth: 1080,
      screenHeight: 2400,
      screenDensity: 2.75,
      viewportWidth: 400,
      viewportHeight: 700,
      devicePixelRatio: 2.75,
      webViewVersion: 'WebView 141.0.0.0',
      javaScriptEnabled: true,
      secure: false,
      isPrivate: this.isPrivate,
      processName: 'dev.vela.browser',
      androidSdk: 36,
      remoteDebugging: true,
      fullscreen: false,
      insets: { top: 0, bottom: 0, left: 0, right: 0, keyboard: 0 },
    });
  }
  async clearBrowsingData(): Promise<void> {
    this.record('clearBrowsingData');
  }
  async clearSiteData(origin: string): Promise<void> {
    this.record('clearSiteData', origin);
  }
  async getStorageInfo(origin: string): Promise<{ origin: string; usage: number; quota: number }> {
    return { origin, usage: 1024, quota: 4096 };
  }
  async savePageSource(payload: { fileName: string }): Promise<{ uri: string }> {
    this.record('savePageSource', payload);
    return { uri: `Downloads/${payload.fileName}` };
  }
  async respondPermission(requestId: string, allow: boolean, remember: boolean): Promise<void> {
    this.record('respondPermission', { requestId, allow, remember });
  }
  async listDownloads(): Promise<[]> {
    return [];
  }
  async downloadAction(): Promise<void> {
    this.record('downloadAction');
  }
  async retryDownload(): Promise<never> {
    throw new Error('not used');
  }
  async openExternal(url: string): Promise<void> {
    this.record('openExternal', url);
  }
  async share(payload: { url: string; title: string }): Promise<void> {
    this.record('share', payload);
  }
  async setSafeBrowsing(enabled: boolean): Promise<void> {
    this.record('setSafeBrowsing', enabled);
  }
  async setNetworkCapture(enabled: boolean): Promise<void> {
    this.record('setNetworkCapture', enabled);
  }
  async setConsoleCapture(enabled: boolean): Promise<void> {
    this.record('setConsoleCapture', enabled);
  }
  async startPrivateSession(): Promise<void> {
    this.record('startPrivateSession');
  }
  async endPrivateSession(): Promise<void> {
    this.record('endPrivateSession');
  }
  async consumeLaunchUrl(): Promise<string | null> {
    return null;
  }
  subscribe(listener: (event: NativeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  async dispose(): Promise<void> {
    this.listeners.clear();
  }
}
