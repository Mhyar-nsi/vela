import { useMemo, useState } from 'react';
import { Calendar, History, Search, Trash2 } from 'lucide-react';
import { Favicon } from '@/components/Favicon';
import { EmptyState, IconButton, Screen, Sheet } from '@/components/ui';
import { useHistory, useHistoryCount } from '@/hooks/useData';
import { repositories } from '@/services/storage';
import { useBrowserStore } from '@/stores/browser.store';
import { useNavigationStore } from '@/stores/navigation.store';
import { useSettingsStore } from '@/stores/settings.store';
import { formatClock, formatDayBucket } from '@/utils/format';
import { getDisplayHost } from '@/utils/url';

export function HistoryScreen() {
  const pop = useNavigationStore((state) => state.pop);
  const reset = useNavigationStore((state) => state.reset);
  const navigateTo = useBrowserStore((state) => state.navigateTo);
  const notify = useBrowserStore((state) => state.notify);
  const retention = useSettingsStore((state) => state.preferences.historyRetentionDays);
  const [search, setSearch] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const entries = useHistory(search);
  const total = useHistoryCount();

  const grouped = useMemo(() => {
    const buckets = new Map<string, typeof entries>();
    for (const entry of entries ?? []) {
      const label = formatDayBucket(entry.visitedAt);
      const existing = buckets.get(label) ?? [];
      existing.push(entry);
      buckets.set(label, existing);
    }
    return [...buckets.entries()];
  }, [entries]);

  const open = async (url: string): Promise<void> => {
    await navigateTo(url, { newTab: true });
    reset('browser');
  };

  return (
    <Screen
      title="History"
      subtitle={`${total ?? 0} ${total === 1 ? 'entry' : 'entries'} · kept ${retention === 0 ? 'forever' : `${retention} days`}`}
      onBack={pop}
      actions={
        <IconButton
          label="Clear history"
          onClick={() => setConfirmClear(true)}
          disabled={(total ?? 0) === 0}
        >
          <Trash2 size={19} strokeWidth={2} />
        </IconButton>
      }
    >
      <div className="v-field" style={{ marginBottom: 12 }}>
        <Search size={16} color="var(--v-text-3)" />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search history"
          aria-label="Search history"
        />
      </div>

      {(entries ?? []).length === 0 ? (
        <EmptyState
          icon={<History size={22} />}
          title={search ? 'No matches' : 'No history yet'}
          description={
            search
              ? 'Nothing in your history matches that search.'
              : 'Pages you visit are recorded here. Private sessions are never recorded.'
          }
        />
      ) : (
        grouped.map(([label, items]) => (
          <section key={label} style={{ marginBottom: 16 }}>
            <p className="v-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Calendar size={12} /> {label}
            </p>
            <div className="v-list">
              {(items ?? []).map((entry) => (
                <div key={entry.id} className="v-row" style={{ cursor: 'default' }}>
                  <Favicon
                    url={entry.url}
                    label={entry.title}
                    className="v-row__icon v-row__icon--favicon"
                  />
                  <button
                    type="button"
                    className="v-row__main"
                    onClick={() => void open(entry.url)}
                    style={{ background: 'none', border: 0, textAlign: 'left', color: 'inherit', padding: 0 }}
                  >
                    <span className="v-row__title">{entry.title || getDisplayHost(entry.url)}</span>
                    <span className="v-row__sub">
                      {getDisplayHost(entry.url)} · {formatClock(entry.visitedAt)}
                      {entry.visitCount > 1 ? ` · ${entry.visitCount} visits` : ''}
                    </span>
                  </button>
                  <IconButton
                    label={`Delete entry for ${entry.title}`}
                    small
                    onClick={() => void repositories.history.remove(entry.id)}
                  >
                    <Trash2 size={15} />
                  </IconButton>
                </div>
              ))}
            </div>
          </section>
        ))
      )}

      <Sheet
        open={confirmClear}
        title="Clear browsing history?"
        subtitle="Bookmarks, downloads and site permissions are not affected."
        onClose={() => setConfirmClear(false)}
        footer={
          <>
            <button type="button" className="v-btn v-btn--block" onClick={() => setConfirmClear(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="v-btn v-btn--danger v-btn--block"
              onClick={() => {
                void repositories.history.clear().then(() => {
                  setConfirmClear(false);
                  notify('History cleared');
                });
              }}
            >
              Clear history
            </button>
          </>
        }
      >
        <p className="v-hint">
          This removes {total ?? 0} {total === 1 ? 'entry' : 'entries'} from this device.
        </p>
      </Sheet>
    </Screen>
  );
}
