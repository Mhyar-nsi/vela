import { useState } from 'react';
import { Copy, Download, FileSearch, RefreshCw } from 'lucide-react';
import { CodeEditor } from '@/components/CodeEditor';
import { Note } from '@/components/ui';
import { loadPageSource } from '@/services/devtools';
import { getEngine } from '@/services/native-browser/runtime';
import { selectActiveTab, useBrowserStore } from '@/stores/browser.store';
import { useDevToolsStore } from '@/stores/devtools.store';
import { copyText } from '@/utils/clipboard';
import { suggestFilename } from '@/utils/url';
import { formatDateTime } from '@/utils/format';

const DISPLAY_LIMIT = 400_000;

export function SourcePanel() {
  const tab = useBrowserStore(selectActiveTab);
  const capabilities = useBrowserStore((state) => state.capabilities);
  const source = useDevToolsStore((state) => state.source);
  const loading = useDevToolsStore((state) => state.sourceLoading);
  const notify = useBrowserStore((state) => state.notify);
  const setSource = useDevToolsStore((state) => state.setSource);
  const [mode, setMode] = useState<'dom' | 'original'>('dom');
  const [searchSignal, setSearchSignal] = useState(0);
  const current = source && tab && source.tabId === tab.id ? source.result : null;
  const truncated = current !== null && current.html.length > DISPLAY_LIMIT;

  const load = async (next: 'dom' | 'original'): Promise<void> => {
    setMode(next);
    try {
      await loadPageSource(next);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not read the page source', 'error');
    }
  };

  if (!capabilities.pageSource && !tab) {
    return (
      <div style={{ padding: 14 }}>
        <Note tone="info">Open a page to inspect its source.</Note>
      </div>
    );
  }

  return (
    <div className="v-source">
      <div className="v-segmented" role="group" aria-label="Source type">
        <button
          type="button"
          className={`v-segmented__item ${mode === 'dom' ? 'v-segmented__item--active' : ''}`}
          onClick={() => void load('dom')}
        >
          Rendered DOM
        </button>
        <button
          type="button"
          className={`v-segmented__item ${mode === 'original' ? 'v-segmented__item--active' : ''}`}
          onClick={() => void load('original')}
        >
          Original response
        </button>
      </div>

      <p className="v-hint" style={{ margin: '0 2px' }}>
        {mode === 'dom'
          ? 'The live DOM after scripts ran. It can differ substantially from what the server sent.'
          : 'The document as the server responded, without script mutations. Android WebView cannot re-fetch the original bytes, so this is the document as loaded.'}
      </p>

      <div className="v-source__actions">
        <button
          type="button"
          className="v-btn"
          disabled={loading || !tab || tab.url === ''}
          onClick={() => void load(mode)}
        >
          <RefreshCw size={14} /> {loading ? 'Loading…' : current ? 'Reload' : 'Load source'}
        </button>
        <button type="button" className="v-btn" onClick={() => setSearchSignal((value) => value + 1)} disabled={!current}>
          <FileSearch size={14} /> Find
        </button>
        <button
          type="button"
          className="v-btn"
          disabled={!current}
          onClick={() => {
            if (!current) return;
            void copyText(current.html).then((ok) =>
              notify(ok ? 'Source copied' : 'Clipboard is unavailable', ok ? 'info' : 'error'),
            );
          }}
        >
          <Copy size={14} /> Copy
        </button>
        <button
          type="button"
          className="v-btn"
          disabled={!current || !tab}
          onClick={() => {
            if (!current || !tab) return;
            const fileName = suggestFilename(tab.url, 'page.html').replace(/\.[a-z0-9]+$/i, '') + `.${mode}.html`;
            void getEngine()
              .savePageSource({ fileName, content: current.html })
              .then((result) => notify(`Saved to ${result.uri}`))
              .catch((error: unknown) =>
                notify(error instanceof Error ? error.message : 'Could not save the source', 'error'),
              );
          }}
        >
          <Download size={14} /> Save
        </button>
      </div>

      {current ? (
        <>
          {truncated ? (
            <Note>
              Showing the first {DISPLAY_LIMIT.toLocaleString()} characters of{' '}
              {current.html.length.toLocaleString()}. Copy or save to get the full document.
            </Note>
          ) : null}
          <div className="v-code" style={{ minHeight: 0, flex: 1 }}>
            <CodeEditor
              value={current.html.slice(0, DISPLAY_LIMIT)}
              language="html"
              readOnly
              ariaLabel="Page source"
              testId="source-editor"
              searchSignal={searchSignal}
            />
          </div>
          <p className="v-hint" style={{ margin: 0 }}>
            Captured {formatDateTime(current.capturedAt)} · {current.html.length.toLocaleString()} characters ·{' '}
            {source?.result.mode === 'dom' ? 'rendered DOM' : 'original response'}
          </p>
        </>
      ) : (
        <div style={{ padding: '24px 4px', color: 'var(--v-text-3)', fontSize: 13 }}>
          {tab && tab.url !== ''
            ? 'Choose a source type, then load it. Large pages can take a moment.'
            : 'No page is loaded in the active tab.'}
        </div>
      )}

      {!capabilities.pageSource ? (
        <Note tone="info">Page source requires the Android app; the web preview cannot read cross-origin pages.</Note>
      ) : null}
      {current && source && source.tabId !== tab?.id ? (
        <button type="button" className="v-btn" onClick={() => setSource(null)}>
          Clear stale source
        </button>
      ) : null}
    </div>
  );
}
