import type { DownloadRecord } from '@/schemas/native';
import type { DownloadItem } from '@/services/native-browser/engine';
import type { VelaDatabase } from './db';

/** Download metadata mirror. The bytes themselves are owned by Android's DownloadManager. */
export class DownloadRepository {
  constructor(private readonly database: VelaDatabase) {}

  async upsert(record: DownloadRecord): Promise<DownloadItem> {
    const existing = await this.database.downloads.get(record.id);
    const item: DownloadItem = {
      id: record.id,
      url: record.url,
      fileName: record.fileName,
      mimeType: record.mimeType,
      bytesDownloaded: record.bytesDownloaded,
      bytesTotal: record.bytesTotal,
      status: record.status,
      reason: record.reason,
      localUri: record.localUri,
      startedAt: existing?.startedAt ?? record.startedAt,
      updatedAt: Date.now(),
      tabId: record.tabId,
    };
    await this.database.downloads.put(item);
    return item;
  }

  async list(): Promise<DownloadItem[]> {
    const items = await this.database.downloads.toArray();
    return items.sort((a, b) => b.startedAt - a.startedAt);
  }

  async remove(id: string): Promise<void> {
    await this.database.downloads.delete(id);
  }

  async clear(): Promise<void> {
    await this.database.downloads.clear();
  }

  async syncFromNative(records: DownloadRecord[]): Promise<DownloadItem[]> {
    for (const record of records) await this.upsert(record);
    return this.list();
  }
}
