import { useEffect, useState } from 'react';
import { Folder, FolderPlus, Pencil, Plus, Trash2 } from 'lucide-react';
import { IconButton, Sheet } from '@/components/ui';
import { useHomeFolders, useHomeShortcuts } from '@/hooks/useData';
import { repositories } from '@/services/storage';
import { useBrowserStore } from '@/stores/browser.store';
import { getDisplayHost } from '@/utils/url';

type Mode = 'shortcuts' | 'folders';

interface Draft {
  id: string | null;
  title: string;
  url: string;
  folderId: string | null;
}

const EMPTY_DRAFT: Draft = { id: null, title: '', url: '', folderId: null };

/**
 * Home-page editing: add, rename, regroup and remove shortcuts, and manage the folders they
 * live in. Everything is stored locally in the same database as the rest of the browser data.
 */
export function HomeEditorSheet({
  open,
  initialMode = 'shortcuts',
  onClose,
}: {
  open: boolean;
  initialMode?: Mode;
  onClose: () => void;
}) {
  const notify = useBrowserStore((state) => state.notify);
  const shortcuts = useHomeShortcuts();
  const folders = useHomeFolders();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [newFolder, setNewFolder] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setDraft(EMPTY_DRAFT);
    }
  }, [open, initialMode]);

  const fail = (error: unknown): void =>
    notify(error instanceof Error ? error.message : 'Something went wrong', 'error');

  const saveShortcut = async (): Promise<void> => {
    try {
      if (draft.id) {
        await repositories.home.updateShortcut(draft.id, {
          title: draft.title,
          url: draft.url,
          folderId: draft.folderId,
        });
        notify('Shortcut updated');
      } else {
        await repositories.home.addShortcut({
          title: draft.title,
          url: draft.url,
          folderId: draft.folderId,
        });
        notify('Shortcut added');
      }
      setDraft(EMPTY_DRAFT);
    } catch (error) {
      fail(error);
    }
  };

  const createFolder = async (): Promise<void> => {
    try {
      await repositories.home.createFolder(newFolder);
      setNewFolder('');
      notify('Folder created');
    } catch (error) {
      fail(error);
    }
  };

  return (
    <Sheet
      open={open}
      title="Customize home"
      subtitle="Shortcuts and folders on your new-tab page"
      onClose={onClose}
      testId="home-editor"
    >
      <div className="v-segmented" role="tablist" aria-label="Home editor sections">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'shortcuts'}
          className={`v-segmented__item ${mode === 'shortcuts' ? 'v-segmented__item--active' : ''}`}
          onClick={() => setMode('shortcuts')}
        >
          <span className="v-segmented__label">Shortcuts</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'folders'}
          className={`v-segmented__item ${mode === 'folders' ? 'v-segmented__item--active' : ''}`}
          onClick={() => setMode('folders')}
        >
          <span className="v-segmented__label">Folders</span>
        </button>
      </div>

      {mode === 'shortcuts' ? (
        <div style={{ marginTop: 12 }}>
          <div style={{ display: 'grid', gap: 8 }}>
            <div className="v-field">
              <input
                type="text"
                value={draft.title}
                onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                placeholder="Name (optional)"
                aria-label="Shortcut name"
              />
            </div>
            <div className="v-field">
              <input
                type="url"
                value={draft.url}
                onChange={(event) => setDraft({ ...draft, url: event.target.value })}
                placeholder="https://example.com"
                aria-label="Shortcut address"
                autoCapitalize="none"
                spellCheck={false}
              />
            </div>
            <select
              value={draft.folderId ?? ''}
              onChange={(event) =>
                setDraft({ ...draft, folderId: event.target.value === '' ? null : event.target.value })
              }
              aria-label="Shortcut folder"
              style={{
                height: 44,
                borderRadius: 10,
                border: '1px solid var(--v-border)',
                background: 'var(--v-surface)',
                color: 'var(--v-text)',
                padding: '0 12px',
              }}
            >
              <option value="">Top level</option>
              {(folders ?? []).map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </select>
            <div style={{ display: 'flex', gap: 8 }}>
              {draft.id ? (
                <button
                  type="button"
                  className="v-btn v-btn--block"
                  onClick={() => setDraft(EMPTY_DRAFT)}
                >
                  Cancel edit
                </button>
              ) : null}
              <button
                type="button"
                className="v-btn v-btn--primary v-btn--block"
                onClick={() => void saveShortcut()}
                disabled={draft.url.trim().length === 0}
              >
                {draft.id ? 'Save shortcut' : (<><Plus size={15} /> Add shortcut</>)}
              </button>
            </div>
          </div>

          <p className="v-label">Your shortcuts</p>
          <div className="v-list">
            {(shortcuts ?? []).length === 0 ? (
              <div className="v-row v-row--static">
                <span className="v-row__sub">No shortcuts yet. Add one above.</span>
              </div>
            ) : null}
            {(shortcuts ?? []).map((shortcut) => {
              const folder = (folders ?? []).find((entry) => entry.id === shortcut.folderId);
              return (
                <div key={shortcut.id} className="v-row v-row--static">
                  <span className="v-row__icon">{shortcut.title.slice(0, 1).toUpperCase()}</span>
                  <span className="v-row__main">
                    <span className="v-row__title">{shortcut.title}</span>
                    <span className="v-row__sub">
                      {getDisplayHost(shortcut.url)}
                      {folder ? ` · ${folder.name}` : ''}
                    </span>
                  </span>
                  <span className="v-row__after">
                    <IconButton
                      label={`Edit ${shortcut.title}`}
                      small
                      onClick={() =>
                        setDraft({
                          id: shortcut.id,
                          title: shortcut.title,
                          url: shortcut.url,
                          folderId: shortcut.folderId,
                        })
                      }
                    >
                      <Pencil size={15} />
                    </IconButton>
                    <IconButton
                      label={`Remove ${shortcut.title}`}
                      small
                      onClick={() => {
                        void repositories.home.removeShortcut(shortcut.id).then(() => {
                          if (draft.id === shortcut.id) setDraft(EMPTY_DRAFT);
                          notify('Shortcut removed');
                        });
                      }}
                    >
                      <Trash2 size={15} />
                    </IconButton>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div style={{ marginTop: 12 }}>
          <div className="v-field">
            <FolderPlus size={16} color="var(--v-text-3)" />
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
              onClick={() => void createFolder()}
              disabled={newFolder.trim().length === 0}
            >
              Add
            </button>
          </div>

          <p className="v-label">Folders</p>
          <div className="v-list">
            {(folders ?? []).length === 0 ? (
              <div className="v-row v-row--static">
                <span className="v-row__sub">
                  No folders yet. Folders group related shortcuts on the home page.
                </span>
              </div>
            ) : null}
            {(folders ?? []).map((folder) =>
              renaming?.id === folder.id ? (
                <div key={folder.id} className="v-row v-row--static" style={{ gap: 8 }}>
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
                      void repositories.home
                        .renameFolder(folder.id, renaming.name)
                        .then(() => {
                          setRenaming(null);
                          notify('Folder renamed');
                        })
                        .catch(fail);
                    }}
                  >
                    Save
                  </button>
                </div>
              ) : (
                <div key={folder.id} className="v-row v-row--static">
                  <span className="v-row__icon">
                    <Folder size={16} />
                  </span>
                  <span className="v-row__main">
                    <span className="v-row__title">{folder.name}</span>
                    <span className="v-row__sub">
                      {(shortcuts ?? []).filter((shortcut) => shortcut.folderId === folder.id).length}{' '}
                      shortcuts
                    </span>
                  </span>
                  <span className="v-row__after">
                    <IconButton
                      label={`Rename ${folder.name}`}
                      small
                      onClick={() => setRenaming({ id: folder.id, name: folder.name })}
                    >
                      <Pencil size={15} />
                    </IconButton>
                    <IconButton
                      label={`Delete ${folder.name}`}
                      small
                      onClick={() => {
                        void repositories.home.deleteFolder(folder.id).then(() => {
                          if (draft.folderId === folder.id) setDraft({ ...draft, folderId: null });
                          notify('Folder deleted, shortcuts kept');
                        });
                      }}
                    >
                      <Trash2 size={15} />
                    </IconButton>
                  </span>
                </div>
              ),
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}
