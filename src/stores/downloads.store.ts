import { create } from 'zustand';
import type { DownloadRecord } from '@/schemas/native';
import type { DownloadItem } from '@/services/native-browser/engine';
import { getEngine } from '@/services/native-browser/runtime';
import { repositories } from '@/services/storage';

interface DownloadsState {
  items: DownloadItem[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  ingest: (record: DownloadRecord) => Promise<void>;
  pause: (id: string) => Promise<void>;
  resume: (id: string) => Promise<void>;
  cancel: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  open: (id: string) => Promise<void>;
  share: (id: string) => Promise<void>;
  retry: (id: string) => Promise<void>;
  clearCompleted: () => Promise<void>;
}

const FAILED = new Set(['failed', 'canceled']);

/**
 * Downloads mirror Android's DownloadManager. Metadata is duplicated into IndexedDB so the
 * list survives a WebView/app restart, while the bytes stay under the system downloader's
 * ownership (scoped storage, resumable where the server supports it).
 */
export const useDownloadsStore = create<DownloadsState>((set, get) => ({
  items: [],
  loading: false,
  error: null,

  refresh: async () => {
    set({ loading: true, error: null });
    try {
      const native = await getEngine().listDownloads();
      const items = await repositories.downloads.syncFromNative(native);
      set({ items, loading: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not read downloads';
      const items = await repositories.downloads.list();
      set({ items, loading: false, error: message });
    }
  },

  ingest: async (record) => {
    const item = await repositories.downloads.upsert(record);
    set((state) => {
      const rest = state.items.filter((entry) => entry.id !== item.id);
      return { items: [item, ...rest].sort((a, b) => b.startedAt - a.startedAt) };
    });
  },

  pause: async (id) => {
    await getEngine().downloadAction({ action: 'pause', id });
  },

  resume: async (id) => {
    await getEngine().downloadAction({ action: 'resume', id });
  },

  cancel: async (id) => {
    await getEngine().downloadAction({ action: 'cancel', id });
  },

  remove: async (id) => {
    await getEngine().downloadAction({ action: 'remove', id });
    await repositories.downloads.remove(id);
    set((state) => ({ items: state.items.filter((item) => item.id !== id) }));
  },

  open: async (id) => {
    await getEngine().downloadAction({ action: 'open', id });
  },

  share: async (id) => {
    const item = get().items.find((entry) => entry.id === id);
    await getEngine().downloadAction({ action: 'share', id });
    if (!item) return;
    await repositories.downloads.upsert({
      id: item.id,
      url: item.url,
      fileName: item.fileName,
      mimeType: item.mimeType,
      bytesDownloaded: item.bytesDownloaded,
      bytesTotal: item.bytesTotal,
      status: item.status,
      reason: item.reason,
      localUri: item.localUri,
      startedAt: item.startedAt,
      tabId: item.tabId,
    });
  },

  retry: async (id) => {
    const item = get().items.find((entry) => entry.id === id);
    if (!item) return;
    const engine = getEngine();
    const record = await engine.retryDownload({
      url: item.url,
      fileName: item.fileName,
      mimeType: item.mimeType,
      userAgent: navigator.userAgent,
    });
    await repositories.downloads.remove(id);
    await get().ingest(record);
  },

  clearCompleted: async () => {
    const finished = get().items.filter((item) => item.status === 'successful' || FAILED.has(item.status));
    for (const item of finished) {
      // Removing through DownloadManager also deletes the file, which is what "clear" means here.
      await getEngine().downloadAction({ action: 'remove', id: item.id }).catch(() => undefined);
      await repositories.downloads.remove(item.id);
    }
    set((state) => ({
      items: state.items.filter((item) => item.status !== 'successful' && !FAILED.has(item.status)),
    }));
  },
}));
