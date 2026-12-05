import { useState } from 'react';
import { Bookmark, FolderPlus, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { Favicon } from '@/components/Favicon';
import { EmptyState, IconButton, Screen, Sheet } from '@/components/ui';
import { useBookmarkFolders, useBookmarks } from '@/hooks/useData';
import { repositories } from '@/services/storage';
import { useBrowserStore } from '@/stores/browser.store';
import { useNavigationStore } from '@/stores/navigation.store';
import { getDisplayHost, getSiteKey, isHttpUrl } from '@/utils/url';

const ALL = 'all';
const UNFILED = 'unfiled';

export function BookmarksScreen() {
  const pop = useNavigationStore((state) => state.pop);
  const reset = useNavigationStore((state) => state.reset);
  const navigateTo = useBrowserStore((state) => state.navigateTo);
  const notify = useBrowserStore((state) => state.notify);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<string>(ALL);
  const bookmarks = useBookmarks(search);
  const folders = useBookmarkFolders();
  const [editing, setEditing] = useState<{ id?: string; title: string; url: string; folderId: string | null } | null>(
    null,
  );
  const [folderSheet, setFolderSheet] = useState(false);
  const [newFolder, setNewFolder] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);

  const visible = (bookmarks ?? []).filter((bookmark) => {
    if (filter === ALL) return true;
    if (filter === UNFILED) return bookmark.folderId === null;
    return bookmark.folderId === filter;
  });

  const openBookmark = async (url: string): Promise<void> => {
    await navigateTo(url, { newTab: true });
    reset('browser');
  };

  const save = async (): Promise<void> => {
    if (!editing) return;
    const title = editing.title.trim();
    const url = editing.url.trim();
    if (title.length === 0) {
      notify('Give the bookmark a title', 'warning');
      return;
    }
    if (!isHttpUrl(url)) {
      notify('Enter a valid http(s) address', 'warning');
      return;
    }
    if (editing.id) {
      await repositories.bookmarks.update(editing.id, {
        title,
        url,
        folderId: editing.folderId,
      });
      notify('Bookmark updated');
    } else {
      await repositories.bookmarks.add({ title, url, folderId: editing.folderId });
      notify('Bookmark added');
    }
    setEditing(null);
  };

  return (
    <Screen
      title="Bookmarks"
      subtitle={`${bookmarks?.length ?? 0} saved`}
      onBack={pop}
      actions={
        <>
          <IconButton label="Manage folders" onClick={() => setFolderSheet(true)}>
            <FolderPlus size={19} strokeWidth={2} />
          </IconButton>
          <IconButton
            label="Add bookmark"
            onClick={() => setEditing({ title: '', url: '', folderId: null })}
          >
            <Plus size={21} strokeWidth={2.2} />
          </IconButton>
        </>
      }
    >
      <div className="v-field" style={{ marginBottom: 10 }}>
        <Search size={16} color="var(--v-text-3)" />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search bookmarks"
          aria-label="Search bookmarks"
        />
      </div>

      <div className="v-chiprow" style={{ marginBottom: 12 }}>
        <button
          type="button"
          className={`v-chip ${filter === ALL ? 'v-chip--active' : ''}`}
          onClick={() => setFilter(ALL)}
        >
          All
        </button>
        <button
          type="button"
          className={`v-chip ${filter === UNFILED ? 'v-chip--active' : ''}`}
          onClick={() => setFilter(UNFILED)}
        >
          Unfiled
        </button>
        {(folders ?? []).map((folder) => (
          <button
            key={folder.id}
            type="button"
            className={`v-chip ${filter === folder.id ? 'v-chip--active' : ''}`}
            onClick={() => setFilter(folder.id)}
          >
            {folder.name}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<Bookmark size={22} />}
          title={search ? 'No matches' : 'No bookmarks yet'}
          description={
            search
              ? 'Try a different word, or clear the search to see everything.'
              : 'Tap the bookmark icon in the address bar on any page, or add one here.'
          }
          action={
            <button
              type="button"
              className="v-btn v-btn--primary"
              onClick={() => setEditing({ title: '', url: '', folderId: null })}
            >
              Add bookmark
            </button>
          }
        />
      ) : (
        <div className="v-list">
          {visible.map((bookmark) => (
            <div key={bookmark.id} className="v-row" style={{ cursor: 'default' }}>
              <Favicon
                url={bookmark.url}
                label={bookmark.title}
                className="v-row__icon v-row__icon--favicon"
              />
              <button
                type="button"
                className="v-row__main"
                onClick={() => void openBookmark(bookmark.url)}
                style={{ background: 'none', border: 0, textAlign: 'left', color: 'inherit', padding: 0 }}
              >
                <span className="v-row__title">{bookmark.title}</span>
                <span className="v-row__sub">
                  {getSiteKey(bookmark.url) ?? getDisplayHost(bookmark.url)}
                  {bookmark.folderId
                    ? ` · ${(folders ?? []).find((folder) => folder.id === bookmark.folderId)?.name ?? 'Folder'}`
                    : ''}
                </span>
              </button>
              <span className="v-row__after">
                <IconButton
                  label={`Edit ${bookmark.title}`}
                  small
                  onClick={() =>
                    setEditing({
                      id: bookmark.id,
                      title: bookmark.title,
                      url: bookmark.url,
                      folderId: bookmark.folderId,
                    })
                  }
                >
                  <Pencil size={15} />
                </IconButton>
                <IconButton
                  label={`Delete ${bookmark.title}`}
                  small
                  onClick={() => void repositories.bookmarks.remove(bookmark.id)}
                >
                  <Trash2 size={15} />
                </IconButton>
              </span>
            </div>
          ))}
        </div>
      )}

      <Sheet
        open={editing !== null}
        title={editing?.id ? 'Edit bookmark' : 'New bookmark'}
        onClose={() => setEditing(null)}
        footer={
          <>
            <button type="button" className="v-btn v-btn--block" onClick={() => setEditing(null)}>
              Cancel
            </button>
            <button type="button" className="v-btn v-btn--primary v-btn--block" onClick={() => void save()}>
              Save
            </button>
          </>
        }
      >
        {editing ? (
          <div style={{ display: 'grid', gap: 10 }}>
            <div className="v-field">
              <input
                type="text"
                value={editing.title}
                onChange={(event) => setEditing({ ...editing, title: event.target.value })}
                placeholder="Title"
                aria-label="Bookmark title"
              />
            </div>
            <div className="v-field">
              <input
                type="url"
                value={editing.url}
                onChange={(event) => setEditing({ ...editing, url: event.target.value })}
                placeholder="https://example.com"
                aria-label="Bookmark address"
                autoCapitalize="none"
                spellCheck={false}
              />
            </div>
            <label className="v-label" htmlFor="bookmark-folder">
              Folder
            </label>
            <select
              id="bookmark-folder"
              value={editing.folderId ?? ''}
              onChange={(event) =>
                setEditing({ ...editing, folderId: event.target.value === '' ? null : event.target.value })
              }
              style={{
                height: 46,
                borderRadius: 10,
                border: '1px solid var(--v-border)',
                background: 'var(--v-surface)',
                color: 'var(--v-text)',
                padding: '0 12px',
              }}
            >
              <option value="">Unfiled</option>
              {(folders ?? []).map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </Sheet>

      <Sheet open={folderSheet} title="Folders" onClose={() => setFolderSheet(false)}>
        <div className="v-field" style={{ marginBottom: 10 }}>
          <input
            type="text"
            value={newFolder}
            onChange={(event) => setNewFolder(event.target.value)}
            placeholder="New folder name"
            aria-label="New folder name"
          />
          <button
            type="button"
            className="v-btn v-btn--primary"
            style={{ minHeight: 34 }}
            onClick={() => {
              void repositories.bookmarks
                .createFolder(newFolder)
                .then(() => {
                  setNewFolder('');
                  notify('Folder created');
                })
                .catch((error: unknown) =>
                  notify(error instanceof Error ? error.message : 'Could not create folder', 'error'),
                );
            }}
          >
            Add
          </button>
        </div>
        <div className="v-list">
          {(folders ?? []).map((folder) =>
            renaming?.id === folder.id ? (
              <div key={folder.id} className="v-row v-row--static">
                <div className="v-field" style={{ flex: 1 }}>
                  <input
                    type="text"
                    value={renaming.name}
                    onChange={(event) => setRenaming({ ...renaming, name: event.target.value })}
                    aria-label="Folder name"
                  />
                </div>
                <button
                  type="button"
                  className="v-btn v-btn--primary"
                  onClick={() => {
                    void repositories.bookmarks.renameFolder(folder.id, renaming.name).then(() => {
                      setRenaming(null);
                      notify('Folder renamed');
                    });
                  }}
                >
                  Save
                </button>
              </div>
            ) : (
              <div key={folder.id} className="v-row v-row--static">
                <span className="v-row__main">
                  <span className="v-row__title">{folder.name}</span>
                </span>
                <span className="v-row__after">
                  <IconButton label={`Rename ${folder.name}`} small onClick={() => setRenaming(folder)}>
                    <Pencil size={15} />
                  </IconButton>
                  <IconButton
                    label={`Delete ${folder.name}`}
                    small
                    onClick={() => {
                      void repositories.bookmarks.deleteFolder(folder.id).then(() => {
                        if (filter === folder.id) setFilter(ALL);
                        notify('Folder deleted, bookmarks kept');
                      });
                    }}
                  >
                    <Trash2 size={15} />
                  </IconButton>
                </span>
              </div>
            ),
          )}
          {(folders ?? []).length === 0 ? (
            <div className="v-row v-row--static">
              <span className="v-row__sub">No folders yet. Create one above.</span>
            </div>
          ) : null}
        </div>
      </Sheet>
    </Screen>
  );
}
