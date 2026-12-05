import { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Copy, Search, Trash2 } from 'lucide-react';
import { Note } from '@/components/ui';
import { clearConsoleForActiveTab, evaluateInPage } from '@/services/devtools';
import { selectActiveTab, useBrowserStore } from '@/stores/browser.store';
import { useDevToolsStore } from '@/stores/devtools.store';
import { useSettingsStore } from '@/stores/settings.store';
import { copyText } from '@/utils/clipboard';
import { formatClock } from '@/utils/format';

const LEVELS = ['log', 'info', 'warning', 'error', 'debug'] as const;

// Zustand hands the selector result straight to useSyncExternalStore: returning a fresh array
// makes React re-render forever. One shared empty array keeps the snapshot stable.
const EMPTY_ENTRIES: never[] = [];

const levelColor: Record<(typeof LEVELS)[number], string> = {
  log: 'var(--v-console-log)',
  info: 'var(--v-console-info)',
  warning: 'var(--v-console-warn)',
  error: 'var(--v-console-error)',
  debug: 'var(--v-console-debug)',
};

export function ConsolePanel() {
  const tab = useBrowserStore(selectActiveTab);
  const capabilities = useBrowserStore((state) => state.capabilities);
  const engineKind = useBrowserStore((state) => state.engineKind);
  const enabled = useBrowserStore((state) => state.capabilities.consoleCapture);
  const entries = useDevToolsStore(
    (state) => (tab ? state.consoleByTab[tab.id] : undefined) ?? EMPTY_ENTRIES,
  );
  const filter = useDevToolsStore((state) => state.filter);
  const setLevelEnabled = useDevToolsStore((state) => state.setLevelEnabled);
  const setQuery = useDevToolsStore((state) => state.setQuery);
  const bufferSize = useSettingsStore((state) => state.preferences.consoleBufferSize);
  const notify = useBrowserStore((state) => state.notify);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const shouldStick = useRef(true);

  const visible = useMemo(() => {
    const term = filter.query.trim().toLocaleLowerCase();
    return entries.filter((entry) => {
      if (!filter.levels[entry.level]) return false;
      if (term.length === 0) return true;
      return (
        entry.message.toLocaleLowerCase().includes(term) ||
        (entry.sourceUrl ?? '').toLocaleLowerCase().includes(term)
      );
    });
  }, [entries, filter]);

  useEffect(() => {
    const list = listRef.current;
    if (!list || !shouldStick.current) return;
    list.scrollTop = list.scrollHeight;
  }, [visible.length]);

  const run = async (): Promise<void> => {
    const code = input.trim();
    if (!tab || code.length === 0 || busy) return;
    if (!capabilities.evaluateJavaScript) {
      notify('Running JavaScript requires the Android app', 'warning');
      return;
    }
    setBusy(true);
    try {
      await evaluateInPage(tab.id, code, bufferSize);
      setInput('');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Snippet failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="v-console">
      {!enabled ? (
        <div style={{ padding: '0 12px 10px' }}>
          <Note tone="info">
            {engineKind === 'web'
              ? 'Console capture needs Android WebView. Run the app on a device to see page messages.'
              : 'Console capture is disabled in Settings → Developer tools.'}
          </Note>
        </div>
      ) : null}

      <div className="v-console__toolbar">
        {LEVELS.map((level) => (
          <button
            key={level}
            type="button"
            className="v-chip v-chip--dot"
            aria-pressed={filter.levels[level]}
            style={{
              color: filter.levels[level] ? levelColor[level] : 'var(--v-text-3)',
              borderColor: filter.levels[level] ? levelColor[level] : 'var(--v-border)',
              opacity: filter.levels[level] ? 1 : 0.55,
            }}
            onClick={() => setLevelEnabled(level, !filter.levels[level])}
          >
            {level}
          </button>
        ))}
        <button
          type="button"
          className="v-chip"
          onClick={() => {
            void copyText(visible.map((entry) => `[${entry.level}] ${entry.message}`).join('\n')).then((ok) =>
              notify(ok ? 'Console copied' : 'Clipboard is unavailable', ok ? 'info' : 'error'),
            );
          }}
        >
          <Copy size={12} /> Copy
        </button>
        <button type="button" className="v-chip" onClick={clearConsoleForActiveTab}>
          <Trash2 size={12} /> Clear
        </button>
      </div>

      <div className="v-console__search">
        <div className="v-field" style={{ minHeight: 38 }}>
          <Search size={14} color="var(--v-text-3)" />
          <input
            type="search"
            value={filter.query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter console output"
            aria-label="Filter console output"
            style={{ fontSize: 13 }}
          />
        </div>
      </div>

      <div
        className="v-console__list"
        ref={listRef}
        onScroll={(event) => {
          const element = event.currentTarget;
          shouldStick.current = element.scrollHeight - element.scrollTop - element.clientHeight < 40;
        }}
        data-testid="console-list"
      >
        {visible.length === 0 ? (
          <p style={{ color: 'var(--v-text-3)', fontSize: 12, padding: '18px 4px', fontFamily: 'var(--v-font)' }}>
            {entries.length === 0
              ? 'No console messages yet. Page output appears here as it is logged.'
              : 'No messages match the current filters.'}
          </p>
        ) : (
          visible.map((entry) => (
            <div className="v-console__row" key={entry.id}>
              <span className="v-console__time">{formatClock(entry.timestamp)}</span>
              <span className="v-console__level" style={{ color: levelColor[entry.level] }}>
                {entry.level}
              </span>
              <span>
                <p className="v-console__message" style={{ color: entry.level === 'error' ? levelColor.error : undefined }}>
                  {entry.message}
                </p>
                {entry.sourceUrl ? (
                  <span className="v-console__source">
                    {entry.sourceUrl}
                    {entry.line !== null ? `:${entry.line}` : ''}
                  </span>
                ) : entry.synthetic ? (
                  <span className="v-console__source">console prompt</span>
                ) : null}
              </span>
            </div>
          ))
        )}
      </div>

      <form
        className="v-console__prompt"
        onSubmit={(event) => {
          event.preventDefault();
          void run();
        }}
      >
        <span style={{ color: 'var(--v-accent)', fontFamily: 'var(--v-mono)', fontSize: 14 }}>›</span>
        <input
          type="text"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={
            capabilities.evaluateJavaScript ? 'Run JavaScript in this page' : 'Run JavaScript (Android only)'
          }
          aria-label="JavaScript to evaluate"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          disabled={!capabilities.evaluateJavaScript || !tab || tab.url === ''}
        />
        <button
          type="submit"
          className="v-btn v-btn--primary"
          style={{ minHeight: 34, padding: '0 12px' }}
          disabled={!capabilities.evaluateJavaScript || busy || input.trim().length === 0}
        >
          <CornerDownLeft size={14} />
        </button>
      </form>
    </div>
  );
}
