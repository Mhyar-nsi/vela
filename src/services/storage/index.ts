import { db } from './db';
import { PreferencesRepository } from './preferences.repo';
import { BookmarkRepository } from './bookmarks.repo';
import { HistoryRepository } from './history.repo';
import { DownloadRepository } from './downloads.repo';
import { SessionRepository } from './session.repo';
import { SitePermissionRepository } from './permissions.repo';
import { HomeRepository } from './home.repo';

export { VelaDatabase, createTestDatabase, db } from './db';
export { PreferencesRepository } from './preferences.repo';
export { BookmarkRepository } from './bookmarks.repo';
export { HistoryRepository } from './history.repo';
export { DownloadRepository } from './downloads.repo';
export { SessionRepository } from './session.repo';
export { SitePermissionRepository } from './permissions.repo';
export { HomeRepository } from './home.repo';

export interface Repositories {
  preferences: PreferencesRepository;
  bookmarks: BookmarkRepository;
  history: HistoryRepository;
  downloads: DownloadRepository;
  session: SessionRepository;
  permissions: SitePermissionRepository;
  home: HomeRepository;
}

export function createRepositories(database = db): Repositories {
  return {
    preferences: new PreferencesRepository(database),
    bookmarks: new BookmarkRepository(database),
    history: new HistoryRepository(database),
    downloads: new DownloadRepository(database),
    session: new SessionRepository(database),
    permissions: new SitePermissionRepository(database),
    home: new HomeRepository(database),
  };
}

/** Application-wide repositories. Tests build their own set against a fresh database. */
export const repositories: Repositories = createRepositories();
