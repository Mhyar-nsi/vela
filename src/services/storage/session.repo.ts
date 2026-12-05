import type { ClosedTab, TabRecord } from '@/services/native-browser/engine';
import type { VelaDatabase } from './db';

const MAX_CLOSED_TABS = 25;

/**
 * Tab session storage. Only metadata is persisted; the page itself is reloaded when a tab is
 * restored, which is what keeps memory bounded across app restarts.
 */
export class SessionRepository {
  constructor(private readonly database: VelaDatabase) {}

  async saveTabs(tabs: TabRecord[]): Promise<void> {
    await this.database.transaction('rw', this.database.sessionTabs, async () => {
      await this.database.sessionTabs.clear();
      if (tabs.length > 0) await this.database.sessionTabs.bulkPut(tabs);
    });
  }

  async loadTabs(): Promise<TabRecord[]> {
    const tabs = await this.database.sessionTabs.toArray();
    return tabs.sort((a, b) => b.lastActiveAt - a.lastActiveAt);
  }

  async clearTabs(): Promise<void> {
    await this.database.sessionTabs.clear();
  }

  async pushClosed(tab: ClosedTab): Promise<void> {
    await this.database.closedTabs.add(tab);
    const all = await this.database.closedTabs.orderBy('closedAt').reverse().toArray();
    const stale = all.slice(MAX_CLOSED_TABS);
    if (stale.length > 0) await this.database.closedTabs.bulkDelete(stale.map((entry) => entry.id));
  }

  async listClosed(): Promise<ClosedTab[]> {
    return this.database.closedTabs.orderBy('closedAt').reverse().toArray();
  }

  async removeClosed(id: string): Promise<void> {
    await this.database.closedTabs.delete(id);
  }

  async clearClosed(): Promise<void> {
    await this.database.closedTabs.clear();
  }
}
