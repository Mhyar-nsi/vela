import Dexie, { type Table } from 'dexie';
import type {
  Bookmark,
  BookmarkFolder,
  ClosedTab,
  DownloadItem,
  HistoryEntry,
  HomeFolder,
  HomeShortcut,
  SitePermissionRecord,
  TabRecord,
  ConsoleEntry,
} from '@/services/native-browser/engine';

export interface PreferenceRow {
  key: string;
  value: string;
}

/**
 * Local persistence. Everything the browser owns lives here: bookmarks, history, download
 * metadata, per-site permissions, the restorable tab session and preferences. Private
 * sessions never write to this database (they run in a separate process whose storage is
 * deleted on exit).
 */
export class VelaDatabase extends Dexie {
  bookmarks!: Table<Bookmark, string>;
  bookmarkFolders!: Table<BookmarkFolder, string>;
  history!: Table<HistoryEntry, string>;
  downloads!: Table<DownloadItem, string>;
  closedTabs!: Table<ClosedTab, string>;
  sessionTabs!: Table<TabRecord, string>;
  sitePermissions!: Table<SitePermissionRecord, string>;
  preferences!: Table<PreferenceRow, string>;
  consoleArchive!: Table<ConsoleEntry, string>;
  homeShortcuts!: Table<HomeShortcut, string>;
  homeFolders!: Table<HomeFolder, string>;

  constructor(name = 'vela-browser') {
    super(name);
    this.version(1).stores({
      bookmarks: 'id, folderId, url, createdAt, updatedAt, searchText',
      bookmarkFolders: 'id, parentId, name, createdAt',
      history: 'id, visitedAt, host, url',
      downloads: 'id, status, startedAt, updatedAt',
      closedTabs: 'id, closedAt',
      sessionTabs: 'id, lastActiveAt',
      sitePermissions: 'origin, updatedAt',
      preferences: 'key',
      consoleArchive: 'id, tabId, timestamp',
    });
    // The new-tab page is user-configurable like any browser home screen: shortcuts that can
    // be grouped into folders, independent from bookmarks.
    this.version(2).stores({
      homeShortcuts: 'id, folderId, createdAt, order',
      homeFolders: 'id, createdAt, order',
    });
  }
}

export const db = new VelaDatabase();

/** Test helper: fresh database with the same schema. */
export function createTestDatabase(name = `vela-test-${Math.random().toString(36).slice(2)}`): VelaDatabase {
  return new VelaDatabase(name);
}
