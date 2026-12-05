import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bookmark,
  Clock,
  Code2,
  Download,
  EllipsisVertical,
  Folder,
  Globe,
  Layers,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Favicon } from '@/components/Favicon';
import { Sheet } from '@/components/ui';
import { repositories } from '@/services/storage';
import { useHomeFolders, useHomeShortcuts } from '@/hooks/useData';
import { useBrowserStore } from '@/stores/browser.store';
import { useNavigationStore } from '@/stores/navigation.store';
import { resolveSearchEngine, BUILT_IN_ENGINES } from '@/schemas/settings';
import { useSettingsStore } from '@/stores/settings.store';
import type { HomeFolder, ScreenId } from '@/services/native-browser/engine';


const TILES: { screen: ScreenId; label: string; sub: string; icon: typeof Bookmark }[] = [
  { screen: 'bookmarks', label: 'Bookmarks', sub: 'Saved pages', icon: Bookmark },
  { screen: 'history', label: 'History', sub: 'Recent visits', icon: Clock },
  { screen: 'downloads', label: 'Downloads', sub: 'Files on device', icon: Download },
  { screen: 'devtools', label: 'Developer tools', sub: 'Console and source', icon: Code2 },
  { screen: 'extensions', label: 'Extensions', sub: 'Colour picker and more', icon: Sparkles },
  { screen: 'settings', label: 'Settings', sub: 'Browser preferences', icon: Settings2 },
];

const SUGGESTED = [
  { title: 'MDN', url: 'https://developer.mozilla.org/' },
  { title: 'GitHub', url: 'https://github.com/' },
  { title: 'Stack Overflow', url: 'https://stackoverflow.com/' },
  { title: 'Can I use', url: 'https://caniuse.com/' },
];

function shortcutBadge(title: string, url: string): string {
  const source = title.trim().length > 0 ? title.trim() : url;
  return source.slice(0, 1).toUpperCase();
}

/**
 * The new-tab surface: a search-first home page in the same spirit as Chrome's, with editable
 * shortcuts and folders. It is React, not a WebView, which is why the native page surface is
 * hidden whenever a tab has no URL.
 */
export function StartPage({
  onNavigate,
  onOpenMenu,
  focusToken = 0,
}: {
  onNavigate: (input: string) => void;
  onOpenMenu: () => void;
  /** Bumped when a new tab opens; the search field takes the cursor. */
  focusToken?: number;
}) {
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!focusToken) return;
    const frame = window.requestAnimationFrame(() => {
      searchRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusToken]);
  const [openFolder, setOpenFolder] = useState<HomeFolder | null>(null);
  const push = useNavigationStore((state) => state.push);
  const notify = useBrowserStore((state) => state.notify);
  const openHomeEditor = useBrowserStore((state) => state.openHomeEditor);
  const preferences = useSettingsStore((state) => state.preferences);
  const engine = resolveSearchEngine(preferences);
  // One live query for every shortcut; the grid shows the top level and the folder sheet
  // filters the same data, so adding a shortcut updates both views immediately.
  const allShortcuts = useHomeShortcuts();
  const shortcuts = (allShortcuts ?? []).filter((shortcut) => shortcut.folderId === null);
  const folders = useHomeFolders();
  const recent = useLiveQuery(() => repositories.history.topHosts(6), [], []);
  const bookmarkCount = useLiveQuery(() => repositories.bookmarks.count(), [], 0);

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const value = query.trim();
    if (value.length === 0) return;
    onNavigate(value);
    setQuery('');
  };

  const openEditor = (mode: 'shortcuts' | 'folders'): void => {
    openHomeEditor(mode);
  };

  const addSuggested = async (title: string, url: string): Promise<void> => {
    try {
      await repositories.home.addShortcut({ title, url });
      notify(`${title} added to shortcuts`);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not add the shortcut', 'error');
    }
  };

  const folderShortcuts = openFolder
    ? (allShortcuts ?? []).filter((shortcut) => shortcut.folderId === openFolder.id)
    : [];

  const hasShortcuts = shortcuts.length > 0 || (folders?.length ?? 0) > 0;

  return (
    <div className="v-start" data-testid="start-page">
      <header className="v-start__head">
        <span className="v-logo" aria-hidden="true">
          V
        </span>
        <div className="v-start__brand">
          <h1 className="v-start__title">Vela</h1>
          <p className="v-start__tagline">
            {BUILT_IN_ENGINES.find((item) => item.id === engine.id)?.name ?? engine.name} · on-device
          </p>
        </div>
        <button
          type="button"
          className="v-iconbtn"
          aria-label="Customize home"
          title="Customize home"
          onClick={() => openEditor('shortcuts')}
        >
          <Settings2 size={20} strokeWidth={2} />
        </button>
        <button
          type="button"
          className="v-iconbtn"
          aria-label="Menu"
          title="Menu"
          onClick={onOpenMenu}
          data-testid="home-menu"
        >
          <EllipsisVertical size={21} strokeWidth={2} />
        </button>
      </header>

      <form className="v-start__search" onSubmit={submit} role="search">
        <Search size={18} strokeWidth={2.2} color="var(--v-text-3)" />
        <input
          ref={searchRef}
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={`Search ${engine.name} or type a URL`}
          aria-label="Search or enter a URL"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="go"
          data-testid="start-search"
        />
      </form>

      <section className="v-start__section">
        <div className="v-start__section-head">
          <h2 className="v-start__section-title">Shortcuts</h2>
          <button
            type="button"
            className="v-start__section-action"
            onClick={() => openEditor('shortcuts')}
          >
            {hasShortcuts ? 'Edit' : 'Set up'}
          </button>
        </div>

        <div className="v-shortcuts">
          {(folders ?? []).map((folder) => (
            <button
              key={folder.id}
              type="button"
              className="v-shortcut v-shortcut--folder"
              onClick={() => setOpenFolder(folder)}
              title={`Open ${folder.name}`}
            >
              <span className="v-shortcut__badge">
                <Folder size={20} strokeWidth={1.9} />
              </span>
              <span className="v-shortcut__label">{folder.name}</span>
            </button>
          ))}
          {shortcuts.map((shortcut) => (
            <button
              key={shortcut.id}
              type="button"
              className="v-shortcut"
              onClick={() => onNavigate(shortcut.url)}
              title={shortcut.url}
            >
              <span className="v-shortcut__badge">{shortcutBadge(shortcut.title, shortcut.url)}</span>
              <span className="v-shortcut__label">{shortcut.title}</span>
            </button>
          ))}
          <button
            type="button"
            className="v-shortcut v-shortcut--add"
            onClick={() => openEditor('shortcuts')}
            aria-label="Add shortcut"
          >
            <span className="v-shortcut__badge">
              <Plus size={20} strokeWidth={2.1} />
            </span>
            <span className="v-shortcut__label">Add</span>
          </button>
        </div>

        {!hasShortcuts ? (
          <div className="v-suggest">
            <p className="v-suggest__title">Suggested for developers</p>
            <div className="v-chiprow">
              {SUGGESTED.map((item) => (
                <button
                  key={item.url}
                  type="button"
                  className="v-chip"
                  onClick={() => void addSuggested(item.title, item.url)}
                >
                  <Plus size={12} /> {item.title}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {recent && recent.length > 0 ? (
        <section className="v-start__section">
          <h2 className="v-start__section-title">Recent</h2>
          <div className="v-quick">
            {recent.map((site) => (
              <button
                key={site.host}
                type="button"
                className="v-quick__item"
                onClick={() => onNavigate(site.host)}
                title={site.url}
              >
                <Favicon
                  url={site.url}
                  label={site.host}
                  className="v-quick__badge v-quick__badge--icon"
                />
                <span>{site.host.replace(/^www\./, '')}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <section className="v-start__section">
        <h2 className="v-start__section-title">Browse</h2>
        <div className="v-tiles">
          {TILES.map((tile) => {
            const Icon = tile.icon;
            return (
              <button key={tile.screen} type="button" className="v-tile" onClick={() => push(tile.screen)}>
                <span className="v-tile__icon">
                  <Icon size={18} strokeWidth={1.9} />
                </span>
                <span className="v-tile__text">
                  <span className="v-tile__title">{tile.label}</span>
                  <span className="v-tile__sub">
                    {tile.screen === 'bookmarks' && bookmarkCount !== undefined
                      ? `${bookmarkCount} saved`
                      : tile.sub}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <p className="v-start__note">
        <ShieldCheck size={14} strokeWidth={2} />
        <span>
          Rendered by Android WebView. History, bookmarks and settings stay on this device.
        </span>
      </p>

      <Sheet
        open={openFolder !== null}
        title={openFolder?.name ?? 'Folder'}
        subtitle="Shortcuts in this folder"
        onClose={() => setOpenFolder(null)}
      >
        <div className="v-list">
          {folderShortcuts.length === 0 ? (
            <div className="v-row v-row--static">
              <span className="v-row__sub">This folder is empty. Add shortcuts from Customize home.</span>
            </div>
          ) : null}
          {folderShortcuts.map((shortcut) => (
            <button
              key={shortcut.id}
              type="button"
              className="v-row"
              onClick={() => {
                setOpenFolder(null);
                onNavigate(shortcut.url);
              }}
            >
              <span className="v-row__icon">{shortcutBadge(shortcut.title, shortcut.url)}</span>
              <span className="v-row__main">
                <span className="v-row__title">{shortcut.title}</span>
                <span className="v-row__sub">{shortcut.url}</span>
              </span>
              <span className="v-row__after">
                <Globe size={15} />
              </span>
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button
            type="button"
            className="v-btn v-btn--block"
            onClick={() => {
              setOpenFolder(null);
              openEditor('shortcuts');
            }}
          >
            <Layers size={15} /> Manage shortcuts
          </button>
        </div>
      </Sheet>
    </div>
  );
}

