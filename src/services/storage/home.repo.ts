import type { HomeFolder, HomeShortcut } from '@/services/native-browser/engine';
import { newId } from '@/utils/id';
import { isHttpUrl } from '@/utils/url';
import type { VelaDatabase } from './db';

export interface HomeShortcutInput {
  title: string;
  url: string;
  folderId?: string | null;
}

/**
 * The customisable new-tab page. Shortcuts and their folders are deliberately separate from
 * bookmarks: a bookmark is a long-term reference, a home shortcut is a launch pad the user
 * arranges for speed. Folders are one level deep, matching how they are displayed on a phone.
 */
export class HomeRepository {
  constructor(private readonly database: VelaDatabase) {}

  async listShortcuts(folderId?: string | null): Promise<HomeShortcut[]> {
    const all = await this.database.homeShortcuts.toArray();
    const filtered =
      folderId === undefined ? all : all.filter((shortcut) => (shortcut.folderId ?? null) === folderId);
    return filtered.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
  }

  async listFolders(): Promise<HomeFolder[]> {
    const folders = await this.database.homeFolders.toArray();
    return folders.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
  }

  async addShortcut(input: HomeShortcutInput): Promise<HomeShortcut> {
    const title = input.title.trim();
    const url = input.url.trim();
    if (!isHttpUrl(url)) throw new Error('Shortcut address must start with http:// or https://');
    const max = await this.database.homeShortcuts.orderBy('order').last();
    const shortcut: HomeShortcut = {
      id: newId('hsc'),
      title: title.length > 0 ? title.slice(0, 80) : url,
      url,
      folderId: input.folderId ?? null,
      createdAt: Date.now(),
      order: (max?.order ?? -1) + 1,
    };
    await this.database.homeShortcuts.add(shortcut);
    return shortcut;
  }

  async updateShortcut(
    id: string,
    patch: { title?: string; url?: string; folderId?: string | null },
  ): Promise<void> {
    const existing = await this.database.homeShortcuts.get(id);
    if (!existing) throw new Error('Shortcut not found');
    const url = patch.url !== undefined ? patch.url.trim() : existing.url;
    if (!isHttpUrl(url)) throw new Error('Shortcut address must start with http:// or https://');
    await this.database.homeShortcuts.update(id, {
      title: patch.title !== undefined ? patch.title.trim().slice(0, 80) || url : existing.title,
      url,
      folderId: patch.folderId !== undefined ? patch.folderId : existing.folderId,
    });
  }

  async removeShortcut(id: string): Promise<void> {
    await this.database.homeShortcuts.delete(id);
  }

  async countShortcuts(folderId: string): Promise<number> {
    return this.database.homeShortcuts.where('folderId').equals(folderId).count();
  }

  async createFolder(name: string): Promise<HomeFolder> {
    const trimmed = name.trim();
    if (trimmed.length === 0) throw new Error('Folder name cannot be empty');
    if (trimmed.length > 40) throw new Error('Folder name is too long');
    const max = await this.database.homeFolders.orderBy('order').last();
    const folder: HomeFolder = {
      id: newId('hfd'),
      name: trimmed,
      createdAt: Date.now(),
      order: (max?.order ?? -1) + 1,
    };
    await this.database.homeFolders.add(folder);
    return folder;
  }

  async renameFolder(id: string, name: string): Promise<void> {
    const trimmed = name.trim();
    if (trimmed.length === 0) throw new Error('Folder name cannot be empty');
    await this.database.homeFolders.update(id, { name: trimmed.slice(0, 40) });
  }

  /** Deleting a folder keeps its shortcuts, moving them back to the top level. */
  async deleteFolder(id: string): Promise<void> {
    await this.database.transaction(
      'rw',
      this.database.homeFolders,
      this.database.homeShortcuts,
      async () => {
        await this.database.homeShortcuts.where('folderId').equals(id).modify({ folderId: null });
        await this.database.homeFolders.delete(id);
      },
    );
  }
}
