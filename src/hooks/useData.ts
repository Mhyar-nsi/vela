import { useLiveQuery } from 'dexie-react-hooks';
import type {
  Bookmark,
  BookmarkFolder,
  HistoryEntry,
  HomeFolder,
  HomeShortcut,
} from '@/services/native-browser/engine';
import { repositories } from '@/services/storage';

/** Bookmarks are live: adding one from the browser updates every open list immediately. */
export function useBookmarks(query = ''): Bookmark[] | undefined {
  return useLiveQuery(
    () => (query.trim().length > 0 ? repositories.bookmarks.search(query) : repositories.bookmarks.list()),
    [query],
  );
}

export function useBookmarkFolders(): BookmarkFolder[] | undefined {
  return useLiveQuery(() => repositories.bookmarks.listFolders(), []);
}

export function useBookmarkForUrl(url: string): Bookmark | null | undefined {
  return useLiveQuery(
    async () => (url.length > 0 ? repositories.bookmarks.findByUrl(url) : null),
    [url],
  );
}

export function useHistory(query = ''): HistoryEntry[] | undefined {
  return useLiveQuery(
    () => (query.trim().length > 0 ? repositories.history.search(query) : repositories.history.list()),
    [query],
  );
}

export function useHistoryCount(): number | undefined {
  return useLiveQuery(() => repositories.history.count(), []);
}

export function useHomeShortcuts(folderId?: string | null): HomeShortcut[] | undefined {
  return useLiveQuery(
    () => repositories.home.listShortcuts(folderId),
    [folderId === undefined ? 'all' : String(folderId)],
  );
}

export function useHomeFolders(): HomeFolder[] | undefined {
  return useLiveQuery(() => repositories.home.listFolders(), []);
}

export function useSitePermissions() {
  return useLiveQuery(() => repositories.permissions.list(), []);
}

export function useSitePermission(origin: string | null) {
  return useLiveQuery(
    async () => (origin ? repositories.permissions.get(origin) : null),
    [origin],
  );
}
