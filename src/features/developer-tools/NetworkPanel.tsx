import { useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { Note } from '@/components/ui';
import { selectActiveTab, useBrowserStore } from '@/stores/browser.store';
import { useDevToolsStore } from '@/stores/devtools.store';
import { formatClock } from '@/utils/format';
import { getDisplayHost } from '@/utils/url';

const TYPES = ['all', 'document', 'script', 'stylesheet', 'image', 'font', 'xhr', 'media', 'other'] as const;

const EMPTY_ENTRIES: never[] = [];

export function NetworkPanel() {
  const tab = useBrowserStore(selectActiveTab);
  const capabilities = useBrowserStore((state) => state.capabilities);
  const engineKind = useBrowserStore((state) => state.engineKind);
  const entries = useDevToolsStore(
    (state) => (tab ? state.networkByTab[tab.id] : undefined) ?? EMPTY_ENTRIES,
  );
  const query = useDevToolsStore((state) => state.networkQuery);
  const setQuery = useDevToolsStore((state) => state.setNetworkQuery);
  const type = useDevToolsStore((state) => state.networkType);
  const setType = useDevToolsStore((state) => state.setNetworkType);
  const appendNetwork = useDevToolsStore((state) => state.appendNetwork);
  const [expanded, setExpanded] = useState<string | null>(null);

  const visible = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return entries.filter((entry) => {
      if (type !== 'all' && entry.resourceType !== type) return false;
      if (term.length === 0) return true;
      return entry.url.toLocaleLowerCase().includes(term) || entry.method.toLocaleLowerCase().includes(term);
    });
  }, [entries, query, type]);

  return (
    <div className="v-console">
      <div style={{ padding: '0 12px 8px' }}>
        <Note tone="info">
          Android WebView exposes request metadata only. Status codes, response headers, bodies and
          timings are not available to the host app, so they are not shown.
        </Note>
      </div>

      <div className="v-console__search">
        <div className="v-field" style={{ minHeight: 38 }}>
          <Search size={14} color="var(--v-text-3)" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter requests by URL"
            aria-label="Filter requests"
            style={{ fontSize: 13 }}
          />
          <button
            type="button"
            className="v-btn v-btn--ghost"
            style={{ minHeight: 28, fontSize: 12 }}
            onClick={() => tab && appendNetwork(tab.id, [])}
            aria-label="Clear requests"
            title="Clear requests"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div className="v-console__toolbar" style={{ paddingBottom: 6 }}>
        {TYPES.map((item) => (
          <button
            key={item}
            type="button"
            className={`v-chip ${type === item ? 'v-chip--active' : ''}`}
            onClick={() => setType(item)}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="v-console__list" style={{ fontFamily: 'var(--v-mono)' }}>
        {visible.length === 0 ? (
          <p style={{ color: 'var(--v-text-3)', fontSize: 12, padding: '18px 4px', fontFamily: 'var(--v-font)' }}>
            {!capabilities.networkDiagnostics
              ? engineKind === 'web'
                ? 'Request capture requires Android WebView.'
                : 'Network capture is unavailable.'
              : 'No requests observed yet. Reload the page to capture its requests.'}
          </p>
        ) : (
          visible.map((entry) => (
            <div key={entry.id}>
              <button
                type="button"
                className="v-network__row"
                style={{ width: '100%', background: 'transparent', border: 'none', textAlign: 'left' }}
                onClick={() => setExpanded(expanded === entry.id ? null : entry.id)}
              >
                <span className="v-network__method">{entry.method}</span>
                <span className="v-network__url">{entry.url}</span>
                <span className="v-network__type">{entry.resourceType}</span>
              </button>
              {expanded === entry.id ? (
                <div style={{ padding: '6px 12px 12px', background: 'var(--v-surface)', borderBottom: '1px solid var(--v-border)' }}>
                  <p style={{ margin: '0 0 6px', fontSize: 10.5, color: 'var(--v-text-3)', fontFamily: 'var(--v-font)' }}>
                    {getDisplayHost(entry.url)} · {formatClock(entry.startedAt)}
                  </p>
                  <pre className="v-code__output" style={{ margin: 0 }}>
                    {entry.requestHeaders
                      ? Object.entries(entry.requestHeaders)
                          .map(([name, value]) => `${name}: ${value}`)
                          .join('\n')
                      : 'No request headers were available.'}
                  </pre>
                </div>
              ) : null}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
