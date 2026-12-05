import { useEffect, useState, type ReactElement } from 'react';
import { Copy, Loader2, RotateCcw, Trash2 } from 'lucide-react';
import { Note } from '@/components/ui';
import { selectActiveTab, useBrowserStore } from '@/stores/browser.store';
import { copyText } from '@/utils/clipboard';
import { readStorage, removeStorageKey, type StorageReport } from '@/features/extensions/page-tools';

type Area = 'local' | 'session';

/**
 * Web storage for the current origin. Values are read from the page itself, so what is shown is
 * exactly what scripts see — including keys written by the site right before the panel opened.
 */
export function StoragePanel() {
  const tab = useBrowserStore(selectActiveTab);
  const notify = useBrowserStore((state) => state.notify);
  const [report, setReport] = useState<StorageReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async (): Promise<void> => {
    if (!tab || tab.url === '') return;
    setBusy(true);
    setError(null);
    try {
      setReport(await readStorage(tab.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not read storage.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
    // The panel is per tab; reload when the user switches page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab?.id, tab?.url]);

  if (!tab || tab.url === '') {
    return (
      <div style={{ padding: '0 14px' }}>
        <Note>Storage is read from the live page. Open a page first.</Note>
      </div>
    );
  }

  const remove = async (area: Area, key: string): Promise<void> => {
    try {
      await removeStorageKey(tab.id, area, key);
      await load();
      notify(`${key} removed`);
    } catch (caught) {
      notify(caught instanceof Error ? caught.message : 'Could not remove the key', 'error');
    }
  };

  const section = (title: string, area: Area, entries: { key: string; value: string }[]): ReactElement => (
    <div className="v-card">
      <p className="v-card__title">
        <span>{title}</span>
        <span className="v-badge">{entries.length}</span>
      </p>
      <div className="v-list">
        {entries.length === 0 ? (
          <div className="v-row v-row--static">
            <span className="v-row__sub">Empty</span>
          </div>
        ) : null}
        {entries.map((entry) => (
          <div key={`${area}-${entry.key}`} className="v-row v-row--static" style={{ alignItems: 'flex-start' }}>
            <span className="v-row__main">
              <span className="v-row__title" style={{ fontFamily: 'var(--v-mono)', fontSize: 12 }}>
                {entry.key}
              </span>
              <span
                className="v-row__sub"
                style={{ fontFamily: 'var(--v-mono)', maxHeight: 90, overflow: 'hidden', whiteSpace: 'pre-wrap' }}
              >
                {entry.value || '—'}
              </span>
            </span>
            <span className="v-row__after">
              <button
                type="button"
                className="v-iconbtn v-iconbtn--sm"
                aria-label={`Copy ${entry.key}`}
                onClick={() =>
                  void copyText(entry.value).then((ok) =>
                    notify(ok ? 'Value copied' : 'Clipboard is unavailable', ok ? 'info' : 'error'),
                  )
                }
              >
                <Copy size={14} />
              </button>
              <button
                type="button"
                className="v-iconbtn v-iconbtn--sm"
                aria-label={`Delete ${entry.key}`}
                onClick={() => void remove(area, entry.key)}
              >
                <Trash2 size={14} />
              </button>
            </span>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div style={{ padding: '0 14px 24px', overflowY: 'auto', display: 'grid', gap: 12 }}>
      <div className="v-tool__row">
        <button type="button" className="v-btn" onClick={() => void load()} disabled={busy}>
          {busy ? <Loader2 size={15} className="spin" /> : <RotateCcw size={15} />} Refresh
        </button>
        <span className="v-hint" style={{ margin: 0 }}>
          {report?.origin ?? ''}
        </span>
      </div>
      {error ? <p className="v-hint v-hint--danger">{error}</p> : null}

      {report ? (
        <>
          {section('localStorage', 'local', report.local)}
          {section('sessionStorage', 'session', report.session)}
          <div className="v-card">
            <p className="v-card__title">Cookies</p>
            <pre className="v-code__output" style={{ margin: 0 }}>
              {report.cookie || 'No cookies are readable for this origin (they may be HttpOnly).'}
            </pre>
            <p className="v-hint" style={{ marginBottom: 0 }}>
              HttpOnly cookies never reach document.cookie; this list is what the page can see.
            </p>
          </div>
        </>
      ) : busy ? null : (
        <p className="v-hint">Reading the page…</p>
      )}
    </div>
  );
}
