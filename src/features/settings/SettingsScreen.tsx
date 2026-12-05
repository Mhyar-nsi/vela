import { useState } from 'react';
import {
  Code2,
  Database,
  Globe,
  Info,
  Monitor,
  Palette,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { Choice, IconButton, Note, Row, Screen, SectionLabel, SelectField, Sheet, ToggleRow } from '@/components/ui';
import { BUILT_IN_ENGINES, SearchEngineSchema, resolveSearchEngine } from '@/schemas/settings';
import { isHttpUrl } from '@/utils/url';
import { useBrowserStore } from '@/stores/browser.store';
import { useNavigationStore } from '@/stores/navigation.store';
import { useSettingsStore } from '@/stores/settings.store';
import { APP_ID, APP_VERSION } from '@/config';
import { Check } from 'lucide-react';

export function SettingsScreen() {
  const pop = useNavigationStore((state) => state.pop);
  const push = useNavigationStore((state) => state.push);
  const preferences = useSettingsStore((state) => state.preferences);
  const update = useSettingsStore((state) => state.update);
  const reset = useSettingsStore((state) => state.reset);
  const notify = useBrowserStore((state) => state.notify);
  const engineKind = useBrowserStore((state) => state.engineKind);
  const capabilities = useBrowserStore((state) => state.capabilities);
  const remoteDebugging = useBrowserStore((state) => state.remoteDebugging);
  const setRemoteDebugging = useBrowserStore((state) => state.setRemoteDebugging);
  const openHomeEditor = useBrowserStore((state) => state.openHomeEditor);
  const [homeDraft, setHomeDraft] = useState(preferences.homePage);
  const [uaDraft, setUaDraft] = useState(preferences.customUserAgent);
  const [engineSheet, setEngineSheet] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [newEngine, setNewEngine] = useState({ name: '', template: '' });

  const engines = [...BUILT_IN_ENGINES, ...preferences.customSearchEngines];
  const activeEngine = resolveSearchEngine(preferences);

  const saveHome = (): void => {
    const value = homeDraft.trim();
    // An empty home page is the start page; that is the default and a valid choice.
    if (value.length > 0 && !isHttpUrl(value)) {
      notify('Home page must be a valid http(s) URL, or empty for the start page', 'warning');
      return;
    }
    void update({ homePage: value });
    notify(value.length === 0 ? 'Home button now opens the start page' : 'Home page saved');
  };

  const addEngine = (): void => {
    const candidate = {
      id: `custom-${newEngine.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name: newEngine.name.trim(),
      template: newEngine.template.trim(),
      host: (() => {
        try {
          return new URL(newEngine.template.replace('%s', 'test')).hostname;
        } catch {
          return '';
        }
      })(),
      builtIn: false,
    };
    const parsed = SearchEngineSchema.safeParse(candidate);
    if (!parsed.success) {
      notify('Enter a name and a template containing %s', 'warning');
      return;
    }
    if (engines.some((engine) => engine.id === parsed.data.id)) {
      notify('An engine with that name already exists', 'warning');
      return;
    }
    void update({
      customSearchEngines: [...preferences.customSearchEngines, parsed.data],
      defaultSearchEngineId: parsed.data.id,
    });
    setNewEngine({ name: '', template: '' });
    setEngineSheet(false);
    notify(`${parsed.data.name} added and selected`);
  };

  return (
    <Screen
      title="Settings"
      subtitle={`${APP_ID} · v${APP_VERSION}`}
      onBack={pop}
      actions={
        <IconButton label="Reset settings" onClick={() => setConfirmReset(true)}>
          <Trash2 size={18} />
        </IconButton>
      }
    >
      <SectionLabel>Appearance</SectionLabel>
      <div className="v-list">
        <div className="v-row v-row--static" style={{ gap: 10, alignItems: 'flex-start' }}>
          <span className="v-row__icon">
            <Palette size={16} />
          </span>
          <div style={{ flex: 1 }}>
            <span className="v-row__title">Theme</span>
            <div style={{ marginTop: 8 }}>
              <Choice
                label="Theme"
                value={preferences.theme}
                options={[
                  { value: 'dark', label: 'Dark' },
                  { value: 'light', label: 'Light' },
                  { value: 'system', label: 'System' },
                ]}
                onChange={(theme) => void update({ theme })}
              />
            </div>
          </div>
        </div>
        <SelectField
          label="Text size on pages"
          value={preferences.textZoom}
          options={[
            { value: 85, label: '85%' },
            { value: 100, label: '100% (default)' },
            { value: 115, label: '115%' },
            { value: 130, label: '130%' },
            { value: 150, label: '150%' },
          ]}
          onChange={(textZoom) => void update({ textZoom })}
          hint="Applies to page text, not the browser interface."
        />
      </div>

      <SectionLabel>Search</SectionLabel>
      <div className="v-list">
        <Row
          icon={<Search size={16} />}
          title="Search engine"
          subtitle={`${activeEngine.name} — used when the address is not a URL`}
          after={<span style={{ fontSize: 12 }}>Change</span>}
          onClick={() => setEngineSheet(true)}
        />
        <Row
          icon={<Plus size={16} />}
          title="Add custom engine"
          subtitle="Any OpenSearch-style URL with %s as the query placeholder"
          onClick={() => setEngineSheet(true)}
        />
      </div>

      <SectionLabel>Browsing</SectionLabel>
      <div className="v-list">
        <div className="v-row v-row--static" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
          <span className="v-row__title">Home page</span>
          <div className="v-field">
            <input
              type="url"
              value={homeDraft}
              onChange={(event) => setHomeDraft(event.target.value)}
              onBlur={saveHome}
              placeholder="Empty = start page"
              aria-label="Home page"
              autoCapitalize="none"
              spellCheck={false}
            />
            <button type="button" className="v-btn" style={{ minHeight: 32 }} onClick={saveHome}>
              Save
            </button>
          </div>
          <span className="v-row__sub">
            Leave empty to use the search start page, or enter a site to open it with the home
            button.
          </span>
        </div>
        <Row
          icon={<Monitor size={16} />}
          title="Customize home page"
          subtitle="Shortcuts and folders on the new-tab screen"
          onClick={() => openHomeEditor('shortcuts')}
        />
        <SelectField
          label="Maximum open tabs"
          value={preferences.maxTabs}
          options={[5, 10, 15, 20, 30, 50].map((value) => ({ value, label: `${value} tabs` }))}
          onChange={(maxTabs) => void update({ maxTabs })}
          hint="Inactive tabs beyond four are suspended; older tabs are closed first when the limit is reached."
        />
        <ToggleRow
          title="Restore tabs on restart"
          subtitle="Reopens your last session (never in private mode)"
          checked={preferences.keepTabsOnExit}
          onChange={(keepTabsOnExit) => void update({ keepTabsOnExit })}
        />
        <ToggleRow
          title="JavaScript"
          subtitle="Global default for new sites"
          checked={preferences.javaScriptEnabled}
          onChange={(javaScriptEnabled) => void update({ javaScriptEnabled })}
        />
        <ToggleRow
          title="Desktop site by default"
          subtitle="Sites receive a desktop viewport and user agent"
          checked={preferences.desktopMode}
          onChange={(desktopMode) => void update({ desktopMode })}
        />
        <div className="v-row v-row--static" style={{ gap: 10, alignItems: 'flex-start' }}>
          <span className="v-row__icon">
            <Globe size={16} />
          </span>
          <div style={{ flex: 1 }}>
            <span className="v-row__title">User agent</span>
            <div style={{ marginTop: 8 }}>
              <Choice
                label="User agent mode"
                value={preferences.userAgentMode}
                options={[
                  { value: 'mobile', label: 'Mobile' },
                  { value: 'desktop', label: 'Desktop' },
                  { value: 'custom', label: 'Custom' },
                ]}
                onChange={(userAgentMode) => void update({ userAgentMode })}
              />
            </div>
            {preferences.userAgentMode === 'custom' ? (
              <div className="v-field" style={{ marginTop: 8 }}>
                <input
                  type="text"
                  value={uaDraft}
                  onChange={(event) => setUaDraft(event.target.value)}
                  onBlur={() => void update({ customUserAgent: uaDraft.trim() })}
                  placeholder="Mozilla/5.0 …"
                  aria-label="Custom user agent"
                  spellCheck={false}
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <SectionLabel>Privacy & security</SectionLabel>
      <div className="v-list">
        <ToggleRow
          title="HTTPS-first"
          subtitle="Upgrade typed addresses to HTTPS"
          checked={preferences.httpsFirst}
          onChange={(httpsFirst) => void update({ httpsFirst })}
        />
        <ToggleRow
          title="Allow insecure HTTP"
          subtitle="Off by default. Mixed content is still blocked."
          checked={preferences.allowCleartext}
          onChange={(allowCleartext) => void update({ allowCleartext })}
        />
        <ToggleRow
          title="Record history"
          subtitle="Private sessions never record history"
          checked={preferences.recordHistory}
          onChange={(recordHistory) => void update({ recordHistory })}
        />
        <SelectField
          label="Keep history for"
          value={preferences.historyRetentionDays}
          options={[
            { value: 7, label: '7 days' },
            { value: 30, label: '30 days' },
            { value: 90, label: '90 days' },
            { value: 365, label: '1 year' },
            { value: 0, label: 'Until I clear it' },
          ]}
          onChange={(value) =>
            void update({ historyRetentionDays: value as 7 | 30 | 90 | 365 | 0 })
          }
        />
        <ToggleRow
          title="Third-party cookies"
          subtitle="Blocked by default"
          checked={preferences.thirdPartyCookiesEnabled}
          onChange={(thirdPartyCookiesEnabled) => void update({ thirdPartyCookiesEnabled })}
        />
        <ToggleRow
          title="Save form data"
          subtitle="Lets sites autofill previous entries"
          checked={preferences.saveFormData}
          onChange={(saveFormData) => void update({ saveFormData })}
        />
        <Row
          icon={<ShieldCheck size={16} />}
          title="Privacy & data controls"
          subtitle="Cookies, site storage, cached files, permissions"
          onClick={() => push('privacy')}
        />
      </div>

      <SectionLabel>Developer</SectionLabel>
      <div className="v-list">
        <ToggleRow
          title="Developer tools"
          checked={preferences.devToolsEnabled}
          onChange={(devToolsEnabled) => void update({ devToolsEnabled })}
        />
        <ToggleRow
          title="Capture console messages"
          subtitle="WebChromeClient.onConsoleMessage"
          checked={preferences.consoleCaptureEnabled}
          onChange={(consoleCaptureEnabled) => void update({ consoleCaptureEnabled })}
          disabled={!preferences.devToolsEnabled}
        />
        <ToggleRow
          title="Capture network requests"
          subtitle="Request metadata only — never response bodies"
          checked={preferences.networkCaptureEnabled}
          onChange={(networkCaptureEnabled) => void update({ networkCaptureEnabled })}
          disabled={!preferences.devToolsEnabled}
        />
        <ToggleRow
          title="Remote debugging (chrome://inspect)"
          subtitle="Lets desktop Chrome attach to tabs over USB. Off is safer on shared devices."
          checked={remoteDebugging}
          onChange={(enabled) => void setRemoteDebugging(enabled)}
          disabled={engineKind !== 'native'}
        />
        <SelectField
          label="Console buffer per tab"
          value={preferences.consoleBufferSize}
          options={[100, 250, 500, 1000, 2000].map((value) => ({ value, label: `${value} entries` }))}
          onChange={(consoleBufferSize) => void update({ consoleBufferSize })}
        />
        <Row
          icon={<Code2 size={16} />}
          title="Open developer tools"
          subtitle="Console, page source, requests, utilities"
          onClick={() => push('devtools')}
        />
      </div>

      <SectionLabel>Data</SectionLabel>
      <div className="v-list">
        <Row
          icon={<Database size={16} />}
          title="Manage site data"
          subtitle="Clear cookies, storage and cache"
          onClick={() => push('privacy')}
        />
        <Row
          icon={<Trash2 size={16} />}
          title="Reset all settings"
          subtitle="Restores defaults; bookmarks and history are kept"
          danger
          onClick={() => setConfirmReset(true)}
        />
      </div>

      <SectionLabel>About</SectionLabel>
      <div className="v-list">
        <Row icon={<Info size={16} />} title="Version" after={`v${APP_VERSION}`} staticRow />
        <Row
          icon={<Globe size={16} />}
          title="Rendering engine"
          after={engineKind === 'native' ? 'Android WebView' : 'Web preview'}
          staticRow
        />
        <Row
          title="Console capture"
          after={capabilities.consoleCapture ? 'available' : 'unavailable'}
          staticRow
        />
        <Row
          title="Network diagnostics"
          after={capabilities.networkDiagnostics ? 'available' : 'unavailable'}
          staticRow
        />
        <Row
          title="Private browsing"
          after={capabilities.privateBrowsing ? 'isolated process' : 'unavailable'}
          staticRow
        />
      </div>

      <Note>
        Vela does not ship with analytics, telemetry or remote configuration. Everything you see in
        these settings is applied locally to Android WebView.
      </Note>

      <Sheet
        open={engineSheet}
        title="Search engine"
        subtitle="Used for anything that is not a URL"
        onClose={() => setEngineSheet(false)}
      >
        <div className="v-list" style={{ marginBottom: 12 }}>
          {engines.map((engine) => (
            <button
              key={engine.id}
              type="button"
              className="v-row"
              onClick={() => {
                void update({ defaultSearchEngineId: engine.id });
                setEngineSheet(false);
                notify(`${engine.name} selected`);
              }}
            >
              <span className="v-row__main">
                <span className="v-row__title">{engine.name}</span>
                <span className="v-row__sub">{engine.host}</span>
              </span>
              {engine.id === preferences.defaultSearchEngineId ? (
                <span className="v-row__after" style={{ color: 'var(--v-accent)' }}>
                  <Check size={16} />
                </span>
              ) : null}
            </button>
          ))}
        </div>
        <p className="v-label">Add an engine</p>
        <div style={{ display: 'grid', gap: 8 }}>
          <div className="v-field">
            <input
              type="text"
              value={newEngine.name}
              onChange={(event) => setNewEngine({ ...newEngine, name: event.target.value })}
              placeholder="Name"
              aria-label="Search engine name"
            />
          </div>
          <div className="v-field">
            <input
              type="url"
              value={newEngine.template}
              onChange={(event) => setNewEngine({ ...newEngine, template: event.target.value })}
              placeholder="https://example.com/search?q=%s"
              aria-label="Search engine URL template"
              autoCapitalize="none"
              spellCheck={false}
            />
          </div>
          <button type="button" className="v-btn v-btn--primary v-btn--block" onClick={addEngine}>
            Add engine
          </button>
        </div>
      </Sheet>

      <Sheet
        open={confirmReset}
        title="Reset all settings?"
        subtitle="Bookmarks, history and downloads are kept."
        onClose={() => setConfirmReset(false)}
        footer={
          <>
            <button type="button" className="v-btn v-btn--block" onClick={() => setConfirmReset(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="v-btn v-btn--danger v-btn--block"
              onClick={() => {
                void reset().then(() => {
                  setConfirmReset(false);
                  setHomeDraft(useSettingsStore.getState().preferences.homePage);
                  notify('Settings reset');
                });
              }}
            >
              Reset
            </button>
          </>
        }
      >
        <p className="v-hint">
          Every preference returns to its default, including search engine, user agent and developer
          tool options.
        </p>
      </Sheet>
    </Screen>
  );
}
