import { useEffect } from 'react';
import { Copy, RefreshCw } from 'lucide-react';
import { KeyValue } from '@/components/ui';
import { selectActiveTab, useBrowserStore } from '@/stores/browser.store';
import { useSettingsStore } from '@/stores/settings.store';
import { copyText } from '@/utils/clipboard';

export function InfoPanel() {
  const info = useBrowserStore((state) => state.info);
  const tab = useBrowserStore(selectActiveTab);
  const refresh = useBrowserStore((state) => state.refreshInfo);
  const notify = useBrowserStore((state) => state.notify);
  const prefs = useSettingsStore((state) => state.preferences);

  useEffect(() => {
    void refresh();
  }, [refresh, tab?.id]);

  return (
    <div style={{ padding: '0 14px 20px', overflowY: 'auto' }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button type="button" className="v-btn" onClick={() => void refresh()}>
          <RefreshCw size={14} /> Refresh
        </button>
        <button
          type="button"
          className="v-btn"
          onClick={() => {
            if (!info) return;
            void copyText(info.userAgent).then((ok) =>
              notify(ok ? 'User agent copied' : 'Clipboard is unavailable', ok ? 'info' : 'error'),
            );
          }}
          disabled={!info}
        >
          <Copy size={14} /> Copy UA
        </button>
      </div>

      {info ? (
        <div className="v-card">
          <p className="v-card__title">Page</p>
          <KeyValue
            rows={[
              { label: 'URL', value: info.url || tab?.url || '—' },
              { label: 'Title', value: info.title || tab?.title || '—' },
              {
                label: 'Security',
                value: info.secure ? (
                  <span style={{ color: 'var(--v-success)' }}>HTTPS, certificate valid</span>
                ) : (
                  <span style={{ color: 'var(--v-warn)' }}>Not a secure HTTPS page</span>
                ),
              },
              {
                label: 'JavaScript',
                value: prefs.javaScriptEnabled ? 'enabled (global)' : 'disabled (global)',
              },
            ]}
          />
        </div>
      ) : null}

      <div className="v-card">
        <p className="v-card__title">Engine</p>
        <KeyValue
          rows={[
            { label: 'Engine', value: info?.webViewVersion ?? 'n/a' },
            { label: 'Process', value: info?.processName ?? 'n/a' },
            { label: 'Android SDK', value: info?.androidSdk ? String(info.androidSdk) : 'n/a (preview)' },
            {
              label: 'Viewport',
              value: info ? `${info.viewportWidth} × ${info.viewportHeight} CSS px` : 'measuring…',
            },
            {
              label: 'Screen',
              value: info ? `${info.screenWidth} × ${info.screenHeight} px` : 'n/a',
            },
            { label: 'Pixel ratio', value: info ? String(info.devicePixelRatio) : 'n/a' },
            {
              label: 'Insets',
              value: info
                ? `top ${info.insets.top} · bottom ${info.insets.bottom} · keyboard ${info.insets.keyboard}`
                : 'n/a',
            },
          ]}
        />
      </div>

      <div className="v-card">
        <p className="v-card__title">User agent</p>
        <pre className="v-code__output" style={{ margin: 0 }}>
          {info?.userAgent ?? 'Unavailable'}
        </pre>
      </div>

      <p className="v-hint">
        Values come from the native layer for the active tab. Device-independent values such as the
        user agent are read from the live WebView, not cached.
      </p>
    </div>
  );
}
