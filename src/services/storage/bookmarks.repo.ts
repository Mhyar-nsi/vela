import type { Bookmark, BookmarkFolder } from '@/services/native-browser/engine';
import { newId } from '@/utils/id';
import type { VelaDatabase } from './db';

const normalize = (value: string): string => value.toLocaleLowerCase();

export interface BookmarkInput {
  url: string;
  title: string;
  folderId?: string | null;
}

/**
 * Bookmarks and folders. Folders are a single level deep by design: a browser sidebar with
 * arbitrarily nested folders is hard to use on a phone, and the schema keeps an optional
 * parentId so nesting can be added without a migration later.
 */
export class BookmarkRepository {
  constructor(private readonly database: VelaDatabase) {}

  async listFolders(): Promise<BookmarkFolder[]> {
    const folders = await this.database.bookmarkFolders.toArray();
    return folders.sort((a, b) => a.name.localeCompare(b.name));
  }

  async createFolder(name: string, parentId: string | null = null): Promise<BookmarkFolder> {
    const trimmed = name.trim();
    if (trimmed.length === 0) throw new Error('Folder name cannot be empty');
    if (trimmed.length > 80) throw new Error('Folder name is too long');
    const folder: BookmarkFolder = {
      id: newId('fld'),
      name: trimmed,
      parentId,
      createdAt: Date.now(),
    };
    await this.database.bookmarkFolders.add(folder);
    return folder;
  }

  async renameFolder(id: string, name: string): Promise<void> {
    const trimmed = name.trim();
    if (trimmed.length === 0) throw new Error('Folder name cannot be empty');
    await this.database.bookmarkFolders.update(id, { name: trimmed });
  }

  /** Deletes a folder and moves its bookmarks back to the root instead of deleting them. */
  async deleteFolder(id: string): Promise<void> {
    await this.database.transaction('rw', this.database.bookmarkFolders, this.database.bookmarks, async () => {
      await this.database.bookmarks.where('folderId').equals(id).modify({ folderId: null });
      await this.database.bookmarkFolders.delete(id);
    });
  }

  async list(folderId?: string | null): Promise<Bookmark[]> {
    const all = await this.database.bookmarks.toArray();
    const filtered =
      folderId === undefined ? all : all.filter((bookmark) => (bookmark.folderId ?? null) === folderId);
    return filtered.sort((a, b) => b.createdAt - a.createdAt);
  }

  async search(query: string, limit = 100): Promise<Bookmark[]> {
    const term = normalize(query.trim());
    if (term.length === 0) return this.list();
    const all = await this.database.bookmarks.toArray();
    return all
      .filter((bookmark) => bookmark.searchText.includes(term))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);
  }

  async findByUrl(url: string): Promise<Bookmark | null> {
    const found = await this.database.bookmarks.where('url').equals(url).first();
    return found ?? null;
  }

  async add(input: BookmarkInput): Promise<Bookmark> {
    const existing = await this.findByUrl(input.url);
    if (existing) {
      const updated: Bookmark = {
        ...existing,
        title: input.title.trim() || existing.title,
        folderId: input.folderId === undefined ? existing.folderId : input.folderId,
        updatedAt: Date.now(),
        searchText: normalize(`${input.title} ${input.url}`),
      };
      await this.database.bookmarks.put(updated);
      return updated;
    }
    const now = Date.now();
    const bookmark: Bookmark = {
      id: newId('bmk'),
      url: input.url,
      title: input.title.trim() || input.url,
      folderId: input.folderId ?? null,
      createdAt: now,
      updatedAt: now,
      searchText: normalize(`${input.title} ${input.url}`),
    };
    await this.database.bookmarks.add(bookmark);
    return bookmark;
  }

  async update(
    id: string,
    patch: { title?: string; url?: string; folderId?: string | null },
  ): Promise<Bookmark> {
    const existing = await this.database.bookmarks.get(id);
    if (!existing) throw new Error('Bookmark not found');
    const next: Bookmark = {
      ...existing,
      title: patch.title !== undefined ? patch.title.trim() || existing.title : existing.title,
      url: patch.url ?? existing.url,
      folderId: patch.folderId !== undefined ? patch.folderId : existing.folderId,
      updatedAt: Date.now(),
      searchText: '',
    };
    next.searchText = normalize(`${next.title} ${next.url}`);
    await this.database.bookmarks.put(next);
    return next;
  }

  async remove(id: string): Promise<void> {
    await this.database.bookmarks.delete(id);
  }

  async clear(): Promise<void> {
    await this.database.bookmarks.clear();
  }

  async count(): Promise<number> {
    return this.database.bookmarks.count();
  }
}
