import { useCallback, useEffect, useState } from 'react';
import {
  Cookie,
  Database,
  Eraser,
  HardDrive,
  ShieldCheck,
  ShieldOff,
  Trash2,
} from 'lucide-react';
import { IconButton, Note, Row, Screen, SectionLabel, ToggleRow } from '@/components/ui';
import { getEngine } from '@/services/native-browser/runtime';
import { repositories } from '@/services/storage';
import { useSitePermissions } from '@/hooks/useData';
import { selectActiveTab, useBrowserStore } from '@/stores/browser.store';
import { useNavigationStore } from '@/stores/navigation.store';
import { formatBytes } from '@/utils/format';
import { getOrigin, getDisplayHost } from '@/utils/url';

/**
 * Privacy and data controls. Every destructive action names exactly what it clears, and the
 * private-browsing section states the guarantee and its limits instead of implying more.
 */
export function PrivacyScreen() {
  const pop = useNavigationStore((state) => state.pop);
  const openSiteSettings = useNavigationStore((state) => state.openSiteSettings);
  const capabilities = useBrowserStore((state) => state.capabilities);
  const isPrivate = useBrowserStore((state) => state.isPrivate);
  const startPrivate = useBrowserStore((state) => state.startPrivateSession);
  const endPrivate = useBrowserStore((state) => state.endPrivateSession);
  const notify = useBrowserStore((state) => state.notify);
  const clearSiteData = useBrowserStore((state) => state.clearSiteData);
  const tab = useBrowserStore(selectActiveTab);
  const sites = useSitePermissions();
  const [scope, setScope] = useState({
    history: true,
    cookies: true,
    cache: true,
    webStorage: true,
    formData: false,
  });
  const [busy, setBusy] = useState(false);
  const [storage, setStorage] = useState<{ origin: string; usage: number; quota: number } | null>(null);
  const origin = tab ? getOrigin(tab.url) : null;

  const loadStorage = useCallback(async () => {
    if (!origin || !capabilities.pageSource) return;
    try {
      setStorage(await getEngine().getStorageInfo(origin));
    } catch {
      setStorage(null);
    }
  }, [origin, capabilities.pageSource]);

  useEffect(() => {
    void loadStorage();
  }, [loadStorage]);

  const clearSelected = async (): Promise<void> => {
    setBusy(true);
    try {
      await getEngine().clearBrowsingData({
        history: false,
        cookies: scope.cookies,
        cache: scope.cache,
        webStorage: scope.webStorage,
        formData: scope.formData,
      });
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not clear browsing data', 'error');
      setBusy(false);
      return;
    }
    if (scope.history) {
      await repositories.history.clear();
      await repositories.session.clearClosed();
    }
    setBusy(false);
    notify('Browsing data cleared');
  };

  return (
    <Screen
      title="Privacy & data"
      subtitle={isPrivate ? 'Private session' : 'On-device only'}
      onBack={pop}
      actions={
        <IconButton label="Clear selected data" onClick={() => void clearSelected()} disabled={busy}>
          <Eraser size={19} />
        </IconButton>
      }
    >
      <SectionLabel>Private browsing</SectionLabel>
      {isPrivate ? (
        <div className="v-list">
          <Row
            icon={<ShieldOff size={17} />}
            title="You are in a private session"
            subtitle="History, cookies and storage are discarded when this session ends"
            staticRow
          />
          <div style={{ padding: '0 14px 14px' }}>
            <button
              type="button"
              className="v-btn v-btn--danger v-btn--block"
              onClick={() => void endPrivate()}
            >
              Close private session and erase data
            </button>
          </div>
        </div>
      ) : (
        <div className="v-list">
          <Row
            icon={<ShieldCheck size={17} />}
            title="Open a private session"
            subtitle={
              capabilities.privateBrowsing
                ? 'Runs in a separate Android process with its own WebView data directory'
                : 'Available in the Android build only'
            }
            onClick={() => void startPrivate()}
            after={capabilities.privateBrowsing ? <span>Open</span> : <span>—</span>}
          />
        </div>
      )}
      <Note>
        The private session runs in a dedicated process with `setDataDirectorySuffix`, so cookies,
        localStorage, IndexedDB, HTTP cache and session state are separate from normal browsing and
        are deleted when the session ends. Limits: traffic still uses the device network (visible to
        the OS, VPN or network operator), and files you explicitly download or upload are saved
        outside the private profile.
      </Note>

      <SectionLabel>Clear browsing data</SectionLabel>
      <div className="v-list">
        <ToggleRow
          title="Browsing history"
          subtitle="Recorded visits and recently closed tabs"
          checked={scope.history}
          onChange={(history) => setScope({ ...scope, history })}
        />
        <ToggleRow
          title="Cookies"
          subtitle="Signs you out of websites"
          checked={scope.cookies}
          onChange={(cookies) => setScope({ ...scope, cookies })}
        />
        <ToggleRow
          title="Cached files"
          subtitle="Offline copies of pages and images"
          checked={scope.cache}
          onChange={(cache) => setScope({ ...scope, cache })}
        />
        <ToggleRow
          title="Website storage"
          subtitle="localStorage, IndexedDB and service workers"
          checked={scope.webStorage}
          onChange={(webStorage) => setScope({ ...scope, webStorage })}
        />
        <ToggleRow
          title="Saved form data"
          subtitle="Autofill entries from forms"
          checked={scope.formData}
          onChange={(formData) => setScope({ ...scope, formData })}
        />
        <div style={{ padding: '12px 14px' }}>
          <button
            type="button"
            className="v-btn v-btn--danger v-btn--block"
            disabled={busy || !Object.values(scope).some(Boolean)}
            onClick={() => void clearSelected()}
          >
            <Trash2 size={15} /> {busy ? 'Clearing…' : 'Clear selected data'}
          </button>
        </div>
      </div>

      <SectionLabel>Site permissions</SectionLabel>
      {sites && sites.length > 0 ? (
        <>
          <div className="v-list">
            {sites.map((site) => (
              <Row
                key={site.origin}
                icon={<ShieldCheck size={16} />}
                title={getDisplayHost(site.origin)}
                subtitle={`camera ${site.camera} · mic ${site.microphone} · location ${site.geolocation}`}
                onClick={() => openSiteSettings(site.origin)}
                after={<span>Edit</span>}
              />
            ))}
          </div>
          <button
            type="button"
            className="v-btn v-btn--ghost v-btn--block"
            style={{ marginTop: 8 }}
            onClick={() => {
              void repositories.permissions.clear().then(() => notify('Site permissions reset'));
            }}
          >
            Reset every site permission
          </button>
        </>
      ) : (
        <div className="v-list">
          <Row
            icon={<ShieldCheck size={16} />}
            title="No site permissions stored"
            subtitle="Prompts appear here after a site asks for camera, microphone or location"
            staticRow
          />
        </div>
      )}

      <SectionLabel>Storage for this site</SectionLabel>
      <div className="v-list">
        <Row
          icon={<Database size={16} />}
          title={origin ? getDisplayHost(origin) : 'No site loaded'}
          subtitle={
            storage
              ? `${formatBytes(storage.usage)} used of ${formatBytes(storage.quota)} allowed`
              : 'Storage usage requires the Android app'
          }
          staticRow
        />
        <Row
          icon={<HardDrive size={16} />}
          title="Clear this site's storage"
          subtitle="Removes localStorage, IndexedDB and caches for the origin"
          onClick={() => {
            if (!origin) {
              notify('Open a site first', 'warning');
              return;
            }
            void clearSiteData(origin)
              .then(() => {
                notify('Site storage cleared');
                void loadStorage();
              })
              .catch((error: unknown) =>
                notify(error instanceof Error ? error.message : 'Could not clear site storage', 'error'),
              );
          }}
        />
        <Row
          icon={<Cookie size={16} />}
          title="Cookies are cleared app-wide"
          subtitle="WebView cannot delete cookies for one origin only"
          staticRow
        />
      </div>
    </Screen>
  );
}
