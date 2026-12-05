import { Clipboard, Globe, Lock, RotateCw, Settings2, ShieldAlert, TriangleAlert } from 'lucide-react';
import { KeyValue, Sheet } from '@/components/ui';
import { useBrowserStore, type TabMeta } from '@/stores/browser.store';
import { useNavigationStore } from '@/stores/navigation.store';
import { getDisplayHost, getOrigin } from '@/utils/url';

const ERROR_LABELS: Record<string, string> = {
  ssl: 'Certificate error',
  network: 'Network error',
  http: 'Server error',
  blocked: 'Blocked by Safe Browsing',
  renderer: 'Page renderer crashed',
};

type SecurityState = 'secure' | 'insecure' | 'error';

function securityState(tab: TabMeta | null): SecurityState {
  if (tab?.error) return 'error';
  if (tab?.secure) return 'secure';
  return 'insecure';
}

/**
 * The panel behind the icon in the address bar, in the spirit of Chrome's page-info bubble:
 * what origin is loaded, whether the connection is encrypted, and — when the page failed —
 * the exact error the WebView reported, with a retry.
 */
export function SiteInfoSheet({
  open,
  tab,
  onClose,
}: {
  open: boolean;
  tab: TabMeta | null;
  onClose: () => void;
}) {
  const reload = useBrowserStore((state) => state.reload);
  const notify = useBrowserStore((state) => state.notify);
  const openSiteSettings = useNavigationStore((state) => state.openSiteSettings);

  const state = securityState(tab);
  const host = tab ? getDisplayHost(tab.url) : '';
  const origin = tab ? getOrigin(tab.url) : null;

  const headline =
    state === 'secure'
      ? 'Connection is secure'
      : state === 'error'
        ? 'This page has an error'
        : 'Connection is not secure';

  const description =
    state === 'secure'
      ? 'Traffic to this site is encrypted with HTTPS and the certificate was verified.'
      : state === 'error'
        ? 'The page failed to load. The details below come from Android WebView.'
        : 'This page was loaded over plain HTTP, so anything typed here can be read on the network.';

  const copyAddress = async (): Promise<void> => {
    if (!tab) return;
    try {
      await navigator.clipboard.writeText(tab.url);
      notify('Address copied');
    } catch {
      notify('Could not copy the address', 'error');
    }
  };

  return (
    <Sheet open={open} title={host || 'Page info'} onClose={onClose} testId="site-info-sheet">
      <div className={`v-siteinfo v-siteinfo--${state}`}>
        <span className="v-siteinfo__icon" aria-hidden="true">
          {state === 'secure' ? (
            <Lock size={18} strokeWidth={2.2} />
          ) : state === 'error' ? (
            <TriangleAlert size={18} strokeWidth={2.2} />
          ) : (
            <ShieldAlert size={18} strokeWidth={2.2} />
          )}
        </span>
        <div className="v-siteinfo__text">
          <strong>{headline}</strong>
          <span>{description}</span>
        </div>
      </div>

      {tab?.error ? (
        <div className="v-siteinfo__error" data-testid="site-info-error">
          <span className="v-siteinfo__error-kind">{ERROR_LABELS[tab.error.kind] ?? 'Page error'}</span>
          <code>{tab.error.message}</code>
          {tab.error.failingUrl && tab.error.failingUrl !== tab.url ? (
            <span className="v-siteinfo__error-url">{tab.error.failingUrl}</span>
          ) : null}
        </div>
      ) : null}

      <KeyValue
        rows={[
          { label: 'Address', value: <span className="v-siteinfo__url">{tab?.url || '—'}</span> },
          {
            label: 'Protocol',
            value: tab?.secure ? 'HTTPS (encrypted)' : tab?.url.startsWith('http://') ? 'HTTP (cleartext)' : '—',
          },
          { label: 'Cookies', value: 'Third-party cookies blocked' },
          { label: 'Rendering', value: tab?.desktopMode ? 'Desktop layout' : 'Mobile layout' },
        ]}
      />

      <div className="v-siteinfo__actions">
        <button type="button" className="v-btn v-btn--block" onClick={() => void copyAddress()} disabled={!tab}>
          <Clipboard size={15} /> Copy address
        </button>
        <button
          type="button"
          className="v-btn v-btn--primary v-btn--block"
          onClick={() => {
            onClose();
            void reload();
          }}
          disabled={!tab || tab.url === ''}
        >
          {tab?.error ? <RotateCw size={15} /> : <Globe size={15} />}
          {tab?.error ? 'Try again' : 'Reload'}
        </button>
      </div>

      <button
        type="button"
        className="v-btn v-btn--ghost v-btn--block"
        style={{ marginTop: 8 }}
        disabled={!origin}
        onClick={() => {
          if (!origin) return;
          onClose();
          openSiteSettings(origin);
        }}
      >
        <Settings2 size={15} /> Site settings
      </button>
    </Sheet>
  );
}
