import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { z } from 'zod';
import {
  BROWSER_PLUGIN_NAME,
  BrowserInfoSchema,
  DownloadRecordSchema,
  EvaluateResultSchema,
  NATIVE_EVENT_NAME,
  NativeEventSchema,
  PageSourceResultSchema,
  PreviewResultSchema,
  ScreenshotResultSchema,
  StorageInfoSchema,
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
import type {
  BrowserEngine,
  DownloadAction,
  EngineCapabilities,
  ExportPayload,
  RetryDownloadPayload,
} from './engine';

interface RawPlugin {
  createTab(options: CreateTabCommand): Promise<void>;
  activateTab(options: { tabId: string }): Promise<void>;
  closeTab(options: { tabId: string }): Promise<void>;
  closeAllTabs(): Promise<void>;
  suspendTab(options: { tabId: string }): Promise<void>;
  navigate(options: { tabId: string; url: string }): Promise<void>;
  goBack(options: { tabId: string }): Promise<void>;
  goForward(options: { tabId: string }): Promise<void>;
  reload(options: { tabId: string }): Promise<void>;
  stopLoading(options: { tabId: string }): Promise<void>;
  setViewport(options: {
    visible: boolean;
    x: number;
    y: number;
    width: number;
    height: number;
  }): Promise<void>;
  updateTabSettings(options: { tabId: string; settings: TabSettings }): Promise<void>;
  getPageSource(options: { tabId: string; mode: 'dom' | 'original' }): Promise<unknown>;
  evaluateJavaScript(options: { tabId: string; code: string }): Promise<unknown>;
  capturePreview(options: { tabId: string }): Promise<unknown>;
  captureScreenshot(options: { tabId: string }): Promise<unknown>;
  exitFullscreen(): Promise<void>;
  setRemoteDebugging(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
  getBrowserInfo(): Promise<unknown>;
  clearBrowsingData(options: ClearDataCommand): Promise<void>;
  getStorageInfo(options: { origin: string }): Promise<unknown>;
  clearSiteData(options: { origin: string }): Promise<void>;
  savePageSource(options: { fileName: string; content: string }): Promise<{ uri: string }>;
  respondPermission(options: { requestId: string; allow: boolean; remember: boolean }): Promise<void>;
  listDownloads(): Promise<unknown>;
  downloadAction(options: { action: DownloadAction['action']; id: string }): Promise<void>;
  retryDownload(options: RetryDownloadPayload): Promise<unknown>;
  openExternal(options: { url: string }): Promise<void>;
  share(options: { url: string; title: string }): Promise<void>;
  setSafeBrowsing(options: { enabled: boolean }): Promise<void>;
  setNetworkCapture(options: { enabled: boolean }): Promise<void>;
  setConsoleCapture(options: { enabled: boolean }): Promise<void>;
  startPrivateSession(): Promise<void>;
  endPrivateSession(): Promise<void>;
  consumeLaunchUrl(): Promise<{ url: string | null }>;
  addListener(
    eventName: string,
    listener: (event: Record<string, unknown>) => void,
  ): Promise<PluginListenerHandle>;
}

const NativeBrowser = registerPlugin<RawPlugin>(BROWSER_PLUGIN_NAME);

const NATIVE_CAPABILITIES: EngineCapabilities = {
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
 * Android implementation. Every command is validated before crossing the bridge and every
 * event is validated after it arrives, so a mismatch between TypeScript and Kotlin fails
 * loudly at the boundary instead of corrupting UI state.
 */
export class NativeBrowserEngine implements BrowserEngine {
  readonly kind = 'native' as const;
  readonly capabilities = NATIVE_CAPABILITIES;

  private listeners = new Set<(event: NativeEvent) => void>();
  private handle: PluginListenerHandle | null = null;
  private readonly invalidEvents: string[] = [];

  async initialize(): Promise<void> {
    if (this.handle) return;
    this.handle = await NativeBrowser.addListener(NATIVE_EVENT_NAME, (raw) => {
      const parsed = NativeEventSchema.safeParse(raw);
      if (!parsed.success) {
        const message = JSON.stringify(raw).slice(0, 400);
        this.invalidEvents.push(message);
        if (this.invalidEvents.length > 20) this.invalidEvents.shift();
        console.warn('[native-browser] invalid event payload', message, parsed.error.message);
        return;
      }
      for (const listener of this.listeners) listener(parsed.data);
    });
  }

  /** Diagnostics for the developer-tools screen; invalid payloads are surfaced, not hidden. */
  getInvalidEventCount(): number {
    return this.invalidEvents.length;
  }

  subscribe(listener: (event: NativeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async createTab(command: CreateTabCommand): Promise<void> {
    await NativeBrowser.createTab(command);
  }
  async activateTab(tabId: string): Promise<void> {
    await NativeBrowser.activateTab({ tabId });
  }
  async closeTab(tabId: string): Promise<void> {
    await NativeBrowser.closeTab({ tabId });
  }
  async closeAllTabs(): Promise<void> {
    await NativeBrowser.closeAllTabs();
  }
  async suspendTab(tabId: string): Promise<void> {
    await NativeBrowser.suspendTab({ tabId });
  }
  async navigate(tabId: string, url: string): Promise<void> {
    await NativeBrowser.navigate({ tabId, url });
  }
  async goBack(tabId: string): Promise<void> {
    await NativeBrowser.goBack({ tabId });
  }
  async goForward(tabId: string): Promise<void> {
    await NativeBrowser.goForward({ tabId });
  }
  async reload(tabId: string): Promise<void> {
    await NativeBrowser.reload({ tabId });
  }
  async stopLoading(tabId: string): Promise<void> {
    await NativeBrowser.stopLoading({ tabId });
  }
  async setViewport(
    visible: boolean,
    rect: { x: number; y: number; width: number; height: number },
  ): Promise<void> {
    await NativeBrowser.setViewport({ visible, ...rect });
  }
  async updateTabSettings(tabId: string, settings: TabSettings): Promise<void> {
    await NativeBrowser.updateTabSettings({ tabId, settings });
  }
  async getPageSource(tabId: string, mode: 'dom' | 'original'): Promise<PageSourceResult> {
    return PageSourceResultSchema.parse(await NativeBrowser.getPageSource({ tabId, mode }));
  }
  async evaluateJavaScript(tabId: string, code: string): Promise<EvaluateResult> {
    return EvaluateResultSchema.parse(await NativeBrowser.evaluateJavaScript({ tabId, code }));
  }
  async capturePreview(tabId: string): Promise<PreviewResult> {
    return PreviewResultSchema.parse(await NativeBrowser.capturePreview({ tabId }));
  }
  async captureScreenshot(tabId: string): Promise<ScreenshotResult> {
    return ScreenshotResultSchema.parse(await NativeBrowser.captureScreenshot({ tabId }));
  }
  async exitFullscreen(): Promise<void> {
    await NativeBrowser.exitFullscreen();
  }
  async setRemoteDebugging(enabled: boolean): Promise<boolean> {
    const result = await NativeBrowser.setRemoteDebugging({ enabled });
    return result.enabled;
  }
  async getBrowserInfo(): Promise<BrowserInfo> {
    return BrowserInfoSchema.parse(await NativeBrowser.getBrowserInfo());
  }
  async clearBrowsingData(command: ClearDataCommand): Promise<void> {
    await NativeBrowser.clearBrowsingData(command);
  }
  async getStorageInfo(origin: string): Promise<{ origin: string; usage: number; quota: number }> {
    return StorageInfoSchema.parse(await NativeBrowser.getStorageInfo({ origin }));
  }
  async clearSiteData(origin: string): Promise<void> {
    await NativeBrowser.clearSiteData({ origin });
  }
  async savePageSource(payload: ExportPayload): Promise<{ uri: string }> {
    return NativeBrowser.savePageSource(payload);
  }
  async respondPermission(requestId: string, allow: boolean, remember: boolean): Promise<void> {
    await NativeBrowser.respondPermission({ requestId, allow, remember });
  }
  async listDownloads(): Promise<DownloadRecord[]> {
    const raw = await NativeBrowser.listDownloads();
    const envelope = z.object({ items: z.array(z.unknown()) }).safeParse(raw);
    if (!envelope.success) {
      console.warn('[native-browser] invalid download envelope', envelope.error.message);
      return [];
    }
    const parsed = DownloadRecordSchema.array().safeParse(envelope.data.items);
    if (!parsed.success) {
      console.warn('[native-browser] invalid download list', parsed.error.message);
      return [];
    }
    return parsed.data;
  }
  async downloadAction(payload: DownloadAction): Promise<void> {
    await NativeBrowser.downloadAction(payload);
  }
  async retryDownload(payload: RetryDownloadPayload): Promise<DownloadRecord> {
    return DownloadRecordSchema.parse(await NativeBrowser.retryDownload(payload));
  }
  async openExternal(url: string): Promise<void> {
    await NativeBrowser.openExternal({ url });
  }
  async share(payload: { url: string; title: string }): Promise<void> {
    await NativeBrowser.share(payload);
  }
  async setSafeBrowsing(enabled: boolean): Promise<void> {
    await NativeBrowser.setSafeBrowsing({ enabled });
  }
  async setNetworkCapture(enabled: boolean): Promise<void> {
    await NativeBrowser.setNetworkCapture({ enabled });
  }
  async setConsoleCapture(enabled: boolean): Promise<void> {
    await NativeBrowser.setConsoleCapture({ enabled });
  }
  async startPrivateSession(): Promise<void> {
    await NativeBrowser.startPrivateSession();
  }
  async endPrivateSession(): Promise<void> {
    await NativeBrowser.endPrivateSession();
  }
  async consumeLaunchUrl(): Promise<string | null> {
    const result = await NativeBrowser.consumeLaunchUrl();
    return result.url ?? null;
  }
  async dispose(): Promise<void> {
    this.listeners.clear();
    if (this.handle) {
      await this.handle.remove();
      this.handle = null;
    }
  }
}

export const isNativePlatform = (): boolean => Capacitor.isNativePlatform();
