import { useEffect, useState } from 'react';
import { Copy, Image as ImageIcon, Loader2, Play, RotateCcw, ScanSearch, Terminal } from 'lucide-react';
import { KeyValue, Note } from '@/components/ui';
import { selectActiveTab, useBrowserStore } from '@/stores/browser.store';
import { copyText } from '@/utils/clipboard';
import { parseColor } from '@/utils/code-tools';
import { getOrigin } from '@/utils/url';
import { PagePicker } from './PagePicker';
import {
  applyPageCss,
  clearPageCss,
  elementAt,
  readTiming,
  scanFonts,
  scanImages,
  type ElementInfo,
  type FontReport,
  type ImageReport,
  type TimingReport,
} from './page-tools';

const NO_PAGE = 'Open a page in the active tab to use this tool.';

function useNotifier() {
  return useBrowserStore((state) => state.notify);
}

function PageMissing() {
  return (
    <p className="v-hint" style={{ margin: 0 }}>
      {NO_PAGE}
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* Colour picker                                                       */
/* ------------------------------------------------------------------ */

export function ColorPickerTool() {
  const tab = useBrowserStore(selectActiveTab);
  const notify = useNotifier();
  const [picked, setPicked] = useState<{ color: string; x: number; y: number } | null>(null);
  const [palette, setPalette] = useState<string[]>([]);

  if (!tab || tab.url === '') return <PageMissing />;
  const parsed = picked ? parseColor(picked.color) : null;

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <PagePicker
        tabId={tab.id}
        label="Capture page and pick"
        onPick={(point) => {
          if (!point.color) return;
          setPicked({ color: point.color, x: point.x, y: point.y });
          setPalette((current) => [point.color, ...current.filter((entry) => entry !== point.color)].slice(0, 16));
        }}
      />
      {picked ? (
        <>
          <div className="v-color-result">
            <span className="v-swatch" style={{ background: picked.color }} aria-hidden="true" />
            <code>{picked.color}</code>
            <button
              type="button"
              className="v-btn"
              style={{ minHeight: 32 }}
              onClick={() =>
                void copyText(picked.color).then((ok) =>
                  notify(ok ? 'Colour copied' : 'Clipboard is unavailable', ok ? 'info' : 'error'),
                )
              }
            >
              <Copy size={14} /> Copy
            </button>
          </div>
          {parsed?.ok ? (
            <pre className="v-code__output" style={{ margin: 0 }}>
              {[
                `hex    ${parsed.value.hex}`,
                `rgb    ${parsed.value.rgba.r}, ${parsed.value.rgba.g}, ${parsed.value.rgba.b} (alpha ${parsed.value.rgba.a})`,
                `hsl    ${parsed.value.hsl.h}°, ${parsed.value.hsl.s}%, ${parsed.value.hsl.l}%`,
                `on white ${parsed.value.contrastOnWhite}:1 · on black ${parsed.value.contrastOnBlack}:1`,
                `picked at ${picked.x}, ${picked.y} CSS px`,
              ].join('\n')}
            </pre>
          ) : null}
        </>
      ) : null}
      {palette.length > 0 ? (
        <>
          <p className="v-label" style={{ margin: '4px 0 0' }}>
            Palette
          </p>
          <div className="v-palette">
            {palette.map((color) => (
              <button
                key={color}
                type="button"
                className="v-palette__chip"
                style={{ background: color }}
                title={color}
                aria-label={`Copy ${color}`}
                onClick={() =>
                  void copyText(color).then((ok) => notify(ok ? `${color} copied` : 'Clipboard unavailable'))
                }
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Element inspector                                                   */
/* ------------------------------------------------------------------ */

function ColorRow({ value }: { value: string }) {
  const parsed = parseColor(value);
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      {parsed.ok ? (
        <span
          className="v-swatch"
          style={{ width: 14, height: 14, borderRadius: 4, background: parsed.value.hex }}
          aria-hidden="true"
        />
      ) : null}
      <span>{value}</span>
    </span>
  );
}

export function InspectorTool() {
  const tab = useBrowserStore(selectActiveTab);
  const notify = useNotifier();
  const [info, setInfo] = useState<ElementInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!tab || tab.url === '') return <PageMissing />;

  const inspect = async (x: number, y: number): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      setInfo(await elementAt(tab.id, x, y));
    } catch (caught) {
      setInfo(null);
      setError(caught instanceof Error ? caught.message : 'Could not inspect that element.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <PagePicker
        tabId={tab.id}
        label="Capture page and inspect"
        onPick={(point) => void inspect(point.x, point.y)}
      />
      {busy ? (
        <p className="v-hint" style={{ margin: 0 }}>
          <Loader2 size={13} className="spin" /> Inspecting…
        </p>
      ) : null}
      {error ? <p className="v-hint v-hint--danger">{error}</p> : null}
      {info ? (
        <div className="v-card" style={{ display: 'grid', gap: 10 }}>
          <div>
            <p className="v-card__title" style={{ margin: 0 }}>
              {info.tag}
              {info.id ? `#${info.id}` : ''}
            </p>
            <code className="v-row__sub" style={{ fontFamily: 'var(--v-mono)', wordBreak: 'break-all' }}>
              {info.selector}
            </code>
          </div>
          <KeyValue
            rows={[
              {
                label: 'Box',
                value: info.rect
                  ? `${info.rect.width} × ${info.rect.height} at ${info.rect.x}, ${info.rect.y}`
                  : '—',
              },
              ...(info.font
                ? [
                    { label: 'Font', value: `${info.font.size} / ${info.font.lineHeight} · ${info.font.weight}` },
                    { label: 'Family', value: info.font.family },
                  ]
                : []),
              ...(info.colors
                ? [
                    { label: 'Text', value: <ColorRow value={info.colors.color} /> },
                    { label: 'Background', value: <ColorRow value={info.colors.background} /> },
                    { label: 'Border', value: `${info.colors.borderWidth} ${info.colors.border}` },
                    { label: 'Radius', value: info.colors.borderRadius },
                    { label: 'Opacity', value: info.colors.opacity },
                  ]
                : []),
            ]}
          />
          {info.text ? <pre className="v-code__output" style={{ margin: 0 }}>{info.text}</pre> : null}
          {(info.attrs ?? []).length > 0 ? (
            <pre className="v-code__output" style={{ margin: 0 }}>
              {(info.attrs ?? []).map(([name, value]) => `${name}="${value}"`).join('\n')}
            </pre>
          ) : null}
          <div className="v-tool__row" style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              className="v-btn"
              onClick={() =>
                void copyText(info.selector ?? '').then((ok) =>
                  notify(ok ? 'Selector copied' : 'Clipboard is unavailable', ok ? 'info' : 'error'),
                )
              }
            >
              <Copy size={14} /> Selector
            </button>
            <button
              type="button"
              className="v-btn"
              disabled={!info.html}
              onClick={() =>
                void copyText(info.html ?? '').then((ok) =>
                  notify(ok ? 'HTML copied' : 'Clipboard is unavailable', ok ? 'info' : 'error'),
                )
              }
            >
              <Copy size={14} /> HTML
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* CSS injector                                                        */
/* ------------------------------------------------------------------ */

const cssKey = (origin: string): string => `vela.css.${origin}`;

export function CssInjectorTool() {
  const tab = useBrowserStore(selectActiveTab);
  const notify = useNotifier();
  const [css, setCss] = useState('');
  const [loaded, setLoaded] = useState(false);
  const origin = tab ? getOrigin(tab.url) : null;

  useEffect(() => {
    if (!origin) {
      setCss('');
      setLoaded(true);
      return;
    }
    try {
      setCss(localStorage.getItem(cssKey(origin)) ?? '');
    } catch {
      setCss('');
    }
    setLoaded(true);
  }, [origin]);

  if (!tab || tab.url === '') return <PageMissing />;

  const apply = async (): Promise<void> => {
    try {
      await applyPageCss(tab.id, css);
      window.localStorage.setItem(cssKey(origin ?? 'unknown'), css);
      notify(css.trim().length > 0 ? 'Stylesheet applied to this page' : 'Injected stylesheet cleared');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not inject CSS', 'error');
    }
  };

  const reset = async (): Promise<void> => {
    try {
      await clearPageCss(tab.id);
      window.localStorage.removeItem(cssKey(origin ?? 'unknown'));
      setCss('');
      notify('Injected styles removed');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not remove CSS', 'error');
    }
  };

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <textarea
        className="v-field"
        style={{ minHeight: 130, width: '100%', fontFamily: 'var(--v-mono)', fontSize: 12.5 }}
        value={css}
        onChange={(event) => setCss(event.target.value)}
        placeholder={'/* Example: hide cookie banners */\n[class*="cookie"] { display: none !important; }'}
        aria-label="CSS to inject"
        spellCheck={false}
        disabled={!loaded}
      />
      <div className="v-tool__row" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="v-btn v-btn--primary" onClick={() => void apply()}>
          <Play size={14} /> Apply
        </button>
        <button type="button" className="v-btn" onClick={() => void reset()}>
          <RotateCcw size={14} /> Reset
        </button>
      </div>
      <p className="v-hint" style={{ margin: 0 }}>
        Saved per site on this device. A page reload removes the style until you apply it again.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Fonts and images                                                    */
/* ------------------------------------------------------------------ */

export function FontFinderTool() {
  const tab = useBrowserStore(selectActiveTab);
  const [report, setReport] = useState<FontReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!tab || tab.url === '') return <PageMissing />;

  const scan = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      setReport(await scanFonts(tab.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not read the fonts.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <button type="button" className="v-btn" onClick={() => void scan()} disabled={busy}>
        {busy ? <Loader2 size={15} className="spin" /> : <ScanSearch size={15} />} Scan page fonts
      </button>
      {error ? <p className="v-hint v-hint--danger">{error}</p> : null}
      {report ? (
        <>
          <p className="v-hint" style={{ margin: 0 }}>
            {report.fonts.length} font stacks across {report.total} elements.
          </p>
          <div className="v-list">
            {report.fonts.map((font) => (
              <div key={font.family} className="v-row v-row--static">
                <span className="v-row__main">
                  <span className="v-row__title" style={{ fontFamily: font.family }}>
                    {font.family}
                  </span>
                  <span className="v-row__sub">
                    {font.sizes.map((size) => `${size.size} ×${size.count}`).join(' · ')}
                  </span>
                </span>
                <span className="v-row__after">{font.count}</span>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

export function ImageGrabberTool() {
  const tab = useBrowserStore(selectActiveTab);
  const navigateTo = useBrowserStore((state) => state.navigateTo);
  const notify = useNotifier();
  const [report, setReport] = useState<ImageReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!tab || tab.url === '') return <PageMissing />;

  const scan = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      setReport(await scanImages(tab.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not read the images.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <button type="button" className="v-btn" onClick={() => void scan()} disabled={busy}>
        {busy ? <Loader2 size={15} className="spin" /> : <ImageIcon size={15} />} Scan page images
      </button>
      {error ? <p className="v-hint v-hint--danger">{error}</p> : null}
      {report ? (
        <>
          <p className="v-hint" style={{ margin: 0 }}>
            {report.images.length} of {report.total} images listed.
          </p>
          <div className="v-list">
            {report.images.map((image, index) => (
              <button
                key={`${image.src}-${index}`}
                type="button"
                className="v-row"
                onClick={() => {
                  if (!image.src) {
                    notify('This image has no direct address', 'warning');
                    return;
                  }
                  void navigateTo(image.src, { newTab: true });
                }}
              >
                <span className="v-row__main">
                  <span className="v-row__title">{image.alt || 'Untitled image'}</span>
                  <span className="v-row__sub">
                    {image.width} × {image.height} · {image.src.split('/').pop()?.slice(0, 48) ?? image.src}
                  </span>
                </span>
                <span className="v-row__after">Open</span>
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Timing                                                              */
/* ------------------------------------------------------------------ */

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

export function TimingPanel() {
  const tab = useBrowserStore(selectActiveTab);
  const [report, setReport] = useState<TimingReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async (): Promise<void> => {
    if (!tab || tab.url === '') return;
    setBusy(true);
    setError(null);
    try {
      setReport(await readTiming(tab.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not read performance data.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
    // Re-read when the tab changes; the data itself is captured on demand.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab?.id, tab?.url]);

  if (!tab || tab.url === '') {
    return (
      <div style={{ padding: '0 14px' }}>
        <Note>Performance data is read from the live page. Open a page first.</Note>
      </div>
    );
  }

  return (
    <div style={{ padding: '0 14px 24px', overflowY: 'auto', display: 'grid', gap: 12 }}>
      <div className="v-tool__row">
        <button type="button" className="v-btn" onClick={() => void load()} disabled={busy}>
          {busy ? <Loader2 size={15} className="spin" /> : <RotateCcw size={15} />} Refresh
        </button>
      </div>
      {error ? <p className="v-hint v-hint--danger">{error}</p> : null}
      {report ? (
        <>
          <div className="v-card">
            <p className="v-card__title">Navigation</p>
            <KeyValue
              rows={[
                { label: 'Type', value: report.nav?.type ?? 'n/a' },
                { label: 'TTFB', value: `${report.nav?.ttfb ?? 0} ms` },
                { label: 'DOM ready', value: `${report.nav?.domContentLoaded ?? 0} ms` },
                { label: 'Load', value: `${report.nav?.load ?? 0} ms` },
                { label: 'Document', value: `${formatBytes(report.nav?.transfer ?? 0)} transferred · ${formatBytes(report.nav?.decoded ?? 0)} decoded` },
                { label: 'Viewport', value: `${report.viewport.w} × ${report.viewport.h} @ ${report.viewport.dpr}x` },
              ]}
            />
          </div>
          <div className="v-card">
            <p className="v-card__title">Resources ({report.total})</p>
            <div className="v-chiprow">
              {Object.entries(report.counts).map(([type, count]) => (
                <span key={type} className="v-chip">
                  {type} · {count}
                </span>
              ))}
            </div>
          </div>
          {report.connection ? (
            <div className="v-card">
              <p className="v-card__title">Network</p>
              <KeyValue
                rows={[
                  { label: 'Effective', value: report.connection.type },
                  { label: 'Downlink', value: `${report.connection.downlink} Mbps` },
                  { label: 'RTT', value: `${report.connection.rtt} ms` },
                  { label: 'Save-Data', value: report.connection.saveData ? 'on' : 'off' },
                ]}
              />
            </div>
          ) : null}
          {report.memory ? (
            <div className="v-card">
              <p className="v-card__title">JavaScript heap</p>
              <KeyValue
                rows={[
                  { label: 'Used', value: formatBytes(report.memory.used) },
                  { label: 'Allocated', value: formatBytes(report.memory.total) },
                  { label: 'Limit', value: formatBytes(report.memory.limit) },
                ]}
              />
            </div>
          ) : null}
          <div className="v-card">
            <p className="v-card__title">Slowest resources</p>
            <div className="v-list">
              {report.slowest.length === 0 ? (
                <div className="v-row v-row--static">
                  <span className="v-row__sub">No resource timings recorded.</span>
                </div>
              ) : null}
              {report.slowest.map((entry) => (
                <div key={entry.name} className="v-row v-row--static">
                  <span className="v-row__main">
                    <span className="v-row__title" style={{ fontFamily: 'var(--v-mono)', fontSize: 11.5, whiteSpace: 'normal', wordBreak: 'break-all' }}>
                      {entry.name}
                    </span>
                    <span className="v-row__sub">
                      {entry.type} · {formatBytes(entry.transfer)}
                    </span>
                  </span>
                  <span className="v-row__after">{entry.duration} ms</span>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : busy ? null : (
        <p className="v-hint">Reading the page…</p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Remote inspection                                                   */
/* ------------------------------------------------------------------ */

export function RemoteDebugTool() {
  const remoteDebugging = useBrowserStore((state) => state.remoteDebugging);
  const setRemoteDebugging = useBrowserStore((state) => state.setRemoteDebugging);
  const notify = useNotifier();
  const isNative = useBrowserStore((state) => state.engineKind) === 'native';

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div className="v-color-result">
        <span
          className="v-swatch"
          style={{ background: remoteDebugging ? 'var(--v-success)' : 'var(--v-text-3)' }}
          aria-hidden="true"
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="v-row__title" style={{ margin: 0 }}>
            {remoteDebugging ? 'Debugging is on' : 'Debugging is off'}
          </p>
          <p className="v-row__sub" style={{ margin: 0 }}>
            {isNative ? 'chrome://inspect can attach to every tab' : 'Android only'}
          </p>
        </div>
        <button
          type="button"
          className="v-btn"
          style={{ minHeight: 32 }}
          disabled={!isNative}
          onClick={() => void setRemoteDebugging(!remoteDebugging)}
        >
          {remoteDebugging ? 'Turn off' : 'Turn on'}
        </button>
      </div>

      <Note tone="info">
        <strong>How to inspect:</strong> enable USB debugging on the phone, connect it to a
        computer, then open <code>chrome://inspect</code> in desktop Chrome. Every Vela tab shows up
        under the device; select <em>Inspect</em> for a full DevTools window with the real DOM,
        network panel and console. When debugging is off, no WebView socket is exposed.
      </Note>

      <div className="v-tool__row" style={{ flexWrap: 'wrap' }}>
        <button
          type="button"
          className="v-btn"
          onClick={() =>
            void copyText('chrome://inspect').then((ok) =>
              notify(ok ? 'chrome://inspect copied' : 'Clipboard is unavailable', ok ? 'info' : 'error'),
            )
          }
        >
          <Copy size={14} /> Copy chrome://inspect
        </button>
        <button
          type="button"
          className="v-btn"
          onClick={() =>
            void copyText('adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>').then(
              (ok) => notify(ok ? 'adb template copied' : 'Clipboard is unavailable', ok ? 'info' : 'error'),
            )
          }
        >
          <Terminal size={14} /> adb template
        </button>
      </div>
      <p className="v-hint" style={{ margin: 0 }}>
        The adb command needs the process id shown in Chrome&apos;s inspect page. It is only for
        scripted DevTools clients; the Chrome UI discovers tabs on its own.
      </p>
    </div>
  );
}
