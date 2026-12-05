import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Database, RotateCcw, Save } from 'lucide-react';
import { Choice, IconButton, Note, Row, Screen, SectionLabel, ToggleRow } from '@/components/ui';
import { getEngine } from '@/services/native-browser/runtime';
import { repositories } from '@/services/storage';
import { useSitePermission } from '@/hooks/useData';
import { useBrowserStore } from '@/stores/browser.store';
import { useNavigationStore } from '@/stores/navigation.store';
import { formatBytes } from '@/utils/format';
import { getDisplayHost } from '@/utils/url';
import type { SitePermissionDecision } from '@/services/native-browser/engine';

/** Per-origin JavaScript, layout, user agent and permission decisions. */
export function SiteSettingsScreen() {
  const pop = useNavigationStore((state) => state.pop);
  const origin = useNavigationStore((state) => state.siteOrigin);
  const record = useSitePermission(origin);
  const applySiteSettings = useBrowserStore((state) => state.applySiteSettings);
  const clearSiteData = useBrowserStore((state) => state.clearSiteData);
  const notify = useBrowserStore((state) => state.notify);
  const capabilities = useBrowserStore((state) => state.capabilities);
  const [uaDraft, setUaDraft] = useState('');
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);

  useEffect(() => {
    if (record) setUaDraft(record.userAgent ?? '');
  }, [record]);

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

  if (!origin) {
    return (
      <Screen title="Site settings" onBack={pop}>
        <Note>Open a website first, then choose site settings from the menu.</Note>
      </Screen>
    );
  }

  const patch = async (
    changes: Parameters<typeof repositories.permissions.update>[1],
    message?: string,
  ): Promise<void> => {
    await repositories.permissions.update(origin, changes);
    await applySiteSettings(origin);
    if (message) notify(message);
  };

  const decisionOptions: { value: SitePermissionDecision; label: string }[] = [
    { value: 'ask', label: 'Ask' },
    { value: 'allow', label: 'Allow' },
    { value: 'block', label: 'Block' },
  ];

  const javaScriptOff = record?.javaScriptEnabled === false;

  return (
    <Screen
      title="Site settings"
      subtitle={getDisplayHost(origin)}
      onBack={pop}
      actions={
        <IconButton
          label="Reset site settings"
          onClick={() => {
            void repositories.permissions
              .remove(origin)
              .then(() => applySiteSettings(origin))
              .then(() => {
                notify('Site settings reset');
                pop();
              });
          }}
        >
          <RotateCcw size={18} />
        </IconButton>
      }
    >
      <SectionLabel>Page behaviour</SectionLabel>
      <div className="v-list">
        <ToggleRow
          title="JavaScript"
          subtitle={
            record?.javaScriptEnabled === null
              ? 'Following the global setting'
              : record?.javaScriptEnabled
                ? 'Enabled for this site'
                : 'Disabled for this site'
          }
          checked={record?.javaScriptEnabled ?? true}
          onChange={(enabled) =>
            void patch({ javaScriptEnabled: enabled }, enabled ? 'JavaScript enabled' : 'JavaScript disabled')
          }
        />
        <ToggleRow
          title="Desktop site"
          subtitle="Request the desktop layout from this site"
          checked={record?.desktopMode ?? false}
          onChange={(desktop) => void patch({ desktopMode: desktop }, desktop ? 'Desktop layout' : 'Mobile layout')}
        />
        <div className="v-row v-row--static" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
          <span className="v-row__title">Custom user agent</span>
          <div className="v-field">
            <input
              type="text"
              value={uaDraft}
              onChange={(event) => setUaDraft(event.target.value)}
              placeholder="Leave empty to use the global user agent"
              aria-label="Site user agent override"
              spellCheck={false}
              autoCapitalize="none"
            />
            <button
              type="button"
              className="v-btn"
              style={{ minHeight: 32 }}
              onClick={() => {
                void patch({ userAgent: uaDraft.trim() === '' ? null : uaDraft.trim() }, 'User agent updated');
              }}
            >
              <Save size={14} /> Save
            </button>
          </div>
        </div>
      </div>

      {javaScriptOff ? (
        <Note>
          JavaScript is disabled for this site. Most modern websites will not render or work
          correctly — sign-in, video and interactive apps will fail. Re-enable it here or in Settings
          if the page appears broken.
        </Note>
      ) : null}

      <SectionLabel>Permissions</SectionLabel>
      <div className="v-list">
        {(
          [
            { key: 'camera', title: 'Camera', value: record?.camera ?? 'ask', description: 'Video capture and camera input' },
            { key: 'microphone', title: 'Microphone', value: record?.microphone ?? 'ask', description: 'Audio capture' },
            { key: 'geolocation', title: 'Location', value: record?.geolocation ?? 'ask', description: 'Precise location' },
          ] as const
        ).map((item) => (
          <div key={item.key} className="v-row v-row--static" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
            <span>
              <span className="v-row__title">{item.title}</span>
              <span className="v-row__sub">{item.description}</span>
            </span>
            <Choice
              label={item.title}
              value={item.value}
              options={decisionOptions}
              onChange={(value) => void patch({ [item.key]: value }, `${item.title} set to ${value}`)}
            />
          </div>
        ))}
      </div>

      <SectionLabel>Storage</SectionLabel>
      <div className="v-list">
        <Row
          icon={<Database size={16} />}
          title="Site storage"
          subtitle={
            storage ? `${formatBytes(storage.usage)} of ${formatBytes(storage.quota)}` : 'Unavailable without Android WebView'
          }
          staticRow
        />
        <Row
          title="Clear site storage"
          subtitle="Removes this origin's localStorage, IndexedDB and caches"
          onClick={() => {
            void clearSiteData(origin)
              .then(() => {
                notify('Site storage cleared');
                void loadStorage();
              })
              .catch((error: unknown) =>
                notify(error instanceof Error ? error.message : 'Could not clear storage', 'error'),
              );
          }}
        />
        <Row
          title="Cookies"
          subtitle="Cookies are only cleared for the whole browser, not per site"
          staticRow
        />
      </div>

      <button type="button" className="v-btn v-btn--block" style={{ marginTop: 14 }} onClick={pop}>
        <ArrowLeft size={15} /> Back to browsing
      </button>
    </Screen>
  );
}
