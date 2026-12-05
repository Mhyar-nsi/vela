import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES } from '@/schemas/settings';
import { createRepositories, createTestDatabase, type Repositories, type VelaDatabase } from './index';

let database: VelaDatabase;
let repositories: Repositories;

beforeEach(async () => {
  database = createTestDatabase();
  await database.open();
  repositories = createRepositories(database);
});

describe('preferences repository', () => {
  it('returns defaults when nothing is stored', async () => {
    expect(await repositories.preferences.read()).toEqual(DEFAULT_PREFERENCES);
  });

  it('round-trips a validated document', async () => {
    await repositories.preferences.write({ ...DEFAULT_PREFERENCES, maxTabs: 7, theme: 'light' });
    const loaded = await repositories.preferences.read();
    expect(loaded.maxTabs).toBe(7);
    expect(loaded.theme).toBe('light');
  });

  it('falls back to defaults when the stored document is corrupt', async () => {
    await database.preferences.put({ key: 'preferences', value: '{"maxTabs":"not a number"}' });
    expect(await repositories.preferences.read()).toEqual(DEFAULT_PREFERENCES);
  });
});

describe('bookmarks repository', () => {
  it('adds, finds and updates bookmarks', async () => {
    const created = await repositories.bookmarks.add({
      url: 'https://developer.android.com/',
      title: 'Android Developers',
    });
    expect(await repositories.bookmarks.count()).toBe(1);
    const found = await repositories.bookmarks.findByUrl('https://developer.android.com/');
    expect(found?.id).toBe(created.id);

    await repositories.bookmarks.update(created.id, { title: 'Android Docs' });
    const updated = await repositories.bookmarks.findByUrl('https://developer.android.com/');
    expect(updated?.title).toBe('Android Docs');
  });

  it('does not duplicate a URL, it updates the existing bookmark', async () => {
    await repositories.bookmarks.add({ url: 'https://example.com/', title: 'One' });
    await repositories.bookmarks.add({ url: 'https://example.com/', title: 'Two' });
    expect(await repositories.bookmarks.count()).toBe(1);
    expect((await repositories.bookmarks.list())[0]?.title).toBe('Two');
  });

  it('searches titles and URLs case-insensitively', async () => {
    await repositories.bookmarks.add({ url: 'https://kotlinlang.org/', title: 'Kotlin' });
    await repositories.bookmarks.add({ url: 'https://example.com/', title: 'Other' });
    expect(await repositories.bookmarks.search('KOTLIN')).toHaveLength(1);
  });

  it('deleting a folder keeps its bookmarks and unfiles them', async () => {
    const folder = await repositories.bookmarks.createFolder('Reading');
    const bookmark = await repositories.bookmarks.add({
      url: 'https://example.com/a',
      title: 'A',
      folderId: folder.id,
    });
    await repositories.bookmarks.deleteFolder(folder.id);
    const list = await repositories.bookmarks.list();
    expect(list.find((entry) => entry.id === bookmark.id)?.folderId).toBeNull();
  });
});

describe('history repository', () => {
  it('coalesces repeat visits inside the dedupe window', async () => {
    const first = await repositories.history.record('https://example.com/', 'Example', 1_000);
    const second = await repositories.history.record('https://example.com/', 'Example 2', 30_000);
    expect(second?.id).toBe(first?.id);
    expect(second?.visitCount).toBe(2);
    expect(await repositories.history.list()).toHaveLength(1);
  });

  it('creates a new entry after the dedupe window', async () => {
    await repositories.history.record('https://example.com/', 'Example', 1_000);
    await repositories.history.record('https://example.com/', 'Example', 120_000);
    expect(await repositories.history.list()).toHaveLength(2);
  });

  it('prunes entries older than the retention window', async () => {
    const now = 10 * 86_400_000;
    await repositories.history.record('https://old.example/', 'Old', now - 40 * 86_400_000);
    await repositories.history.record('https://new.example/', 'New', now);
    await repositories.history.prune(30, now);
    const entries = await repositories.history.list();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.host).toBe('new.example');
  });

  it('aggregates top hosts by visits', async () => {
    await repositories.history.record('https://a.example/1', 'A1', 1000);
    await repositories.history.record('https://a.example/2', 'A2', 2000);
    await repositories.history.record('https://b.example/1', 'B1', 3000);
    const top = await repositories.history.topHosts();
    expect(top[0]?.host).toBe('a.example');
    expect(top[0]?.visits).toBe(2);
  });

  it('rejects non-http URLs', async () => {
    expect(await repositories.history.record('mailto:dev@example.com', 'Mail')).toBeNull();
  });
});

describe('session repository', () => {
  it('saves and restores tab metadata', async () => {
    await repositories.session.saveTabs([
      {
        id: 'tab_1',
        url: 'https://example.com/',
        title: 'Example',
        faviconUrl: null,
        createdAt: 1,
        lastActiveAt: 2,
      },
    ]);
    const restored = await repositories.session.loadTabs();
    expect(restored).toHaveLength(1);
    expect(restored[0]?.id).toBe('tab_1');
  });

  it('caps recently closed tabs at 25', async () => {
    for (let index = 0; index < 30; index += 1) {
      await repositories.session.pushClosed({
        id: `closed_${index}`,
        url: `https://example.com/${index}`,
        title: `Page ${index}`,
        faviconUrl: null,
        closedAt: index,
      });
    }
    const closed = await repositories.session.listClosed();
    expect(closed).toHaveLength(25);
    expect(closed[0]?.id).toBe('closed_29');
  });
});

describe('site permission repository', () => {
  it('defaults to asking for every permission', async () => {
    const record = await repositories.permissions.get('https://example.com');
    expect(record.camera).toBe('ask');
    expect(record.geolocation).toBe('ask');
    expect(record.javaScriptEnabled).toBeNull();
  });

  it('stores per-site overrides', async () => {
    await repositories.permissions.update('https://example.com', {
      camera: 'block',
      javaScriptEnabled: false,
    });
    const record = await repositories.permissions.get('https://example.com');
    expect(record.camera).toBe('block');
    expect(record.javaScriptEnabled).toBe(false);
    expect(await repositories.permissions.list()).toHaveLength(1);
  });
});
