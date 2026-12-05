import type { HistoryEntry } from '@/services/native-browser/engine';
import { newId } from '@/utils/id';
import { getSiteKey } from '@/utils/url';
import type { VelaDatabase } from './db';

const DEDUPE_WINDOW_MS = 60_000;

/** Browsing history with visit coalescing, search, retention pruning and export. */
export class HistoryRepository {
  constructor(private readonly database: VelaDatabase) {}

  /**
   * Records a visit. Repeated visits to the same URL inside a minute update the existing row
   * instead of creating noise, which keeps the history list readable and small.
   */
  async record(url: string, title: string, visitedAt = Date.now()): Promise<HistoryEntry | null> {
    const host = getSiteKey(url);
    if (!host) return null;
    const recent = await this.database.history.where('url').equals(url).last();
    if (recent && visitedAt - recent.visitedAt < DEDUPE_WINDOW_MS) {
      const updated: HistoryEntry = {
        ...recent,
        title: title.trim() || recent.title,
        visitedAt,
        visitCount: recent.visitCount + 1,
      };
      await this.database.history.put(updated);
      return updated;
    }
    const entry: HistoryEntry = {
      id: newId('his'),
      url,
      title: title.trim() || host,
      host,
      visitedAt,
      visitCount: 1,
    };
    await this.database.history.add(entry);
    return entry;
  }

  async list(limit = 500): Promise<HistoryEntry[]> {
    return this.database.history.orderBy('visitedAt').reverse().limit(limit).toArray();
  }

  async search(query: string, limit = 200): Promise<HistoryEntry[]> {
    const term = query.trim().toLocaleLowerCase();
    if (term.length === 0) return this.list(limit);
    const all = await this.database.history.orderBy('visitedAt').reverse().toArray();
    return all
      .filter(
        (entry) =>
          entry.title.toLocaleLowerCase().includes(term) || entry.url.toLocaleLowerCase().includes(term),
      )
      .slice(0, limit);
  }

  async remove(id: string): Promise<void> {
    await this.database.history.delete(id);
  }

  async removeHost(host: string): Promise<number> {
    return this.database.history.where('host').equals(host).delete();
  }

  async clear(): Promise<void> {
    await this.database.history.clear();
  }

  /** Deletes entries older than `days`; `0` means "keep until the user clears it". */
  async prune(days: number, now = Date.now()): Promise<number> {
    if (days <= 0) return 0;
    const cutoff = now - days * 86_400_000;
    return this.database.history.where('visitedAt').below(cutoff).delete();
  }

  async count(): Promise<number> {
    return this.database.history.count();
  }

  /** Most-visited hosts for the new-tab suggestions. */
  async topHosts(limit = 6): Promise<{ host: string; visits: number; title: string; url: string }[]> {
    const all = await this.database.history.toArray();
    const byHost = new Map<string, { host: string; visits: number; title: string; url: string; latest: number }>();
    for (const entry of all) {
      const current = byHost.get(entry.host);
      if (!current) {
        byHost.set(entry.host, {
          host: entry.host,
          visits: entry.visitCount,
          title: entry.title,
          url: entry.url,
          latest: entry.visitedAt,
        });
      } else {
        current.visits += entry.visitCount;
        if (entry.visitedAt > current.latest) {
          current.latest = entry.visitedAt;
          current.title = entry.title;
          current.url = entry.url;
        }
      }
    }
    return [...byHost.values()]
      .sort((a, b) => b.visits - a.visits)
      .slice(0, limit)
      .map(({ host, visits, title, url }) => ({ host, visits, title, url }));
  }
}
