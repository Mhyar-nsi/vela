import { useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Bookmark, Clock, Code2, Download, Search, ShieldCheck } from 'lucide-react';
import { repositories } from '@/services/storage';
import { useNavigationStore } from '@/stores/navigation.store';
import { resolveSearchEngine, BUILT_IN_ENGINES } from '@/schemas/settings';
import { useSettingsStore } from '@/stores/settings.store';
import type { ScreenId } from '@/services/native-browser/engine';

const TILES: { screen: ScreenId; label: string; sub: string; icon: typeof Bookmark }[] = [
  { screen: 'bookmarks', label: 'Bookmarks', sub: 'Saved pages', icon: Bookmark },
  { screen: 'history', label: 'History', sub: 'Recent visits', icon: Clock },
  { screen: 'downloads', label: 'Downloads', sub: 'Files on device', icon: Download },
  { screen: 'devtools', label: 'Developer tools', sub: 'Console and source', icon: Code2 },
];

const FALLBACK_LINKS = [
  { host: 'developer.android.com', url: 'https://developer.android.com/' },
  { host: 'developer.mozilla.org', url: 'https://developer.mozilla.org/' },
  { host: 'github.com', url: 'https://github.com/' },
];

/**
 * The new-tab surface. It is React, not a WebView, which is why the native overlay stays
 * hidden while a tab is empty: there is no page to render yet.
 */
export function StartPage({ onNavigate }: { onNavigate: (input: string) => void }) {
  const [query, setQuery] = useState('');
  const push = useNavigationStore((state) => state.push);
  const preferences = useSettingsStore((state) => state.preferences);
  const engine = resolveSearchEngine(preferences);
  const topSites = useLiveQuery(() => repositories.history.topHosts(6), [], []);
  const bookmarkCount = useLiveQuery(() => repositories.bookmarks.count(), [], 0);

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const value = query.trim();
    if (value.length === 0) return;
    onNavigate(value);
    setQuery('');
  };

  const links =
    topSites && topSites.length > 0
      ? topSites.map((site) => ({ host: site.host, url: site.url }))
      : FALLBACK_LINKS;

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
      </header>

      <form className="v-start__search" onSubmit={submit} role="search">
        <Search size={18} strokeWidth={2.2} color="var(--v-text-3)" />
        <input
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
        <h2 className="v-start__section-title">{topSites && topSites.length > 0 ? 'Frequent' : 'Quick links'}</h2>
        <div className="v-quick">
          {links.map((site) => (
            <button
              key={site.host}
              type="button"
              className="v-quick__item"
              onClick={() => onNavigate(site.host)}
              title={site.url}
            >
              <span className="v-quick__badge">{site.host.replace(/^www\./, '').slice(0, 1).toUpperCase()}</span>
              <span>{site.host.replace(/^www\./, '')}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="v-start__section">
        <h2 className="v-start__section-title">Jump to</h2>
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
    </div>
  );
}
