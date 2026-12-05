import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '@/schemas/settings';
import { setEngineForTests } from '@/services/native-browser/runtime';
import { db } from '@/services/storage';
import { FakeEngine } from '@/test/fake-engine';
import { useBrowserStore } from './browser.store';
import { useSettingsStore } from './settings.store';

let engine: FakeEngine;

async function boot(): Promise<void> {
  engine = new FakeEngine();
  setEngineForTests(engine);
  await useBrowserStore.getState().initialize();
}

beforeEach(async () => {
  setEngineForTests(null);
  db.close();
  await db.delete();
  await db.open();
  useSettingsStore.setState({ preferences: DEFAULT_PREFERENCES, hydrated: false });
  useBrowserStore.setState(useBrowserStore.getInitialState(), true);
});

describe('browser controller', () => {
  it('starts with one empty tab and no native WebView', async () => {
    await boot();
    const state = useBrowserStore.getState();
    expect(state.initialized).toBe(true);
    expect(state.tabs).toHaveLength(1);
    expect(state.tabs[0]?.url).toBe('');
    expect(engine.callsOf('createTab')).toHaveLength(0);
  });

  it('materialises a native tab on the first navigation and upgrades to https', async () => {
    await boot();
    await useBrowserStore.getState().navigate('example.com/docs');
    const created = engine.callsOf('createTab') as { url: string; settings: { allowCleartext: boolean } }[];
    expect(created).toHaveLength(1);
    expect(created[0]?.url).toBe('https://example.com/docs');
    expect(created[0]?.settings.allowCleartext).toBe(false);
    expect(useBrowserStore.getState().tabs[0]?.suspended).toBe(false);
  });

  it('routes a phrase to the configured search engine', async () => {
    await boot();
    await useBrowserStore.getState().navigate('kotlin flows');
    const created = engine.callsOf('createTab') as { url: string }[];
    expect(created[0]?.url).toContain('google.com/search?q=kotlin%20flows');
  });

  it('refuses address-bar javascript: URLs', async () => {
    await boot();
    await useBrowserStore.getState().navigate('javascript:alert(1)');
    expect(engine.callsOf('createTab')).toHaveLength(0);
    expect(useBrowserStore.getState().notice?.tone).toBe('warning');
  });

  it('leaves the browser empty when the last tab is closed', async () => {
    await boot();
    const tabId = useBrowserStore.getState().tabs[0]?.id;
    expect(tabId).toBeDefined();
    await useBrowserStore.getState().closeTab(tabId as string);
    const state = useBrowserStore.getState();
    // No replacement tab is invented; the empty state offers a new tab instead.
    expect(state.tabs).toHaveLength(0);
    expect(state.activeTabId).toBeNull();
  });

  it('opens an empty tab and asks the address field for focus', async () => {
    await boot();
    const before = useBrowserStore.getState();
    await useBrowserStore.getState().openNewTab();
    const state = useBrowserStore.getState();
    expect(state.tabs).toHaveLength(before.tabs.length + 1);
    const opened = state.tabs.find((entry) => entry.id === state.activeTabId);
    expect(opened?.url).toBe('');
    expect(state.addressFocusToken).toBe(before.addressFocusToken + 1);
  });

  it('keeps tab metadata when the native side about:suspends it', async () => {
    await boot();
    await useBrowserStore.getState().navigate('https://example.com/');
    const tabId = useBrowserStore.getState().tabs[0]?.id as string;
    engine.emit({ type: 'tab:suspended', tabId });
    const tab = useBrowserStore.getState().tabs.find((entry) => entry.id === tabId);
    expect(tab?.suspended).toBe(true);
    expect(tab?.url).toBe('https://example.com/');
  });

  it('records history only for loaded https pages', async () => {
    await boot();
    await useBrowserStore.getState().navigate('https://example.com/article');
    const tabId = useBrowserStore.getState().tabs[0]?.id as string;
    engine.emit({
      type: 'tab:state',
      tabId,
      patch: { title: 'Article', loading: false, progress: 100 },
    });
    const { repositories } = await import('@/services/storage');
    await vi.waitFor(async () => {
      const entries = await repositories.history.list();
      expect(entries.some((entry) => entry.url === 'https://example.com/article')).toBe(true);
    });
  });

  it('opens external schemes instead of navigating', async () => {
    await boot();
    await useBrowserStore.getState().navigate('mailto:dev@example.com');
    expect(engine.callsOf('openExternal')).toEqual(['mailto:dev@example.com']);
  });

  it('applies the per-site JavaScript override when creating a tab', async () => {
    await boot();
    const { repositories } = await import('@/services/storage');
    await repositories.permissions.update('https://secure.example', { javaScriptEnabled: false });
    await useBrowserStore.getState().navigate('https://secure.example/login');
    const created = engine.callsOf('createTab') as { settings: { javaScriptEnabled: boolean } }[];
    expect(created[0]?.settings.javaScriptEnabled).toBe(false);
  });

  it('does not write history in a private session', async () => {
    const privateEngine = new FakeEngine();
    privateEngine.isPrivate = true;
    setEngineForTests(privateEngine);
    await useBrowserStore.getState().initialize();
    await useBrowserStore.getState().navigate('https://example.com/private');
    const tabId = useBrowserStore.getState().tabs[0]?.id as string;
    privateEngine.emit({
      type: 'tab:state',
      tabId,
      patch: { title: 'Private', loading: false },
    });
    const { repositories } = await import('@/services/storage');
    expect(await repositories.history.list()).toHaveLength(0);
    expect(await repositories.session.loadTabs()).toHaveLength(0);
  });
});
