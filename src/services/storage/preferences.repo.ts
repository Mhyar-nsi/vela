import { DEFAULT_PREFERENCES, BrowserPreferencesSchema, type BrowserPreferences } from '@/schemas/settings';
import type { VelaDatabase } from './db';

const KEY = 'preferences';

/**
 * Preferences are stored as one JSON document so a partially-written update can never leave
 * two conflicting settings behind. Reads validate with Zod and fall back to defaults if the
 * document was written by an older/incompatible build.
 */
export class PreferencesRepository {
  constructor(private readonly database: VelaDatabase) {}

  async read(): Promise<BrowserPreferences> {
    const row = await this.database.preferences.get(KEY);
    if (!row) return DEFAULT_PREFERENCES;
    try {
      const parsed = BrowserPreferencesSchema.safeParse(JSON.parse(row.value));
      if (!parsed.success) {
        console.warn('[preferences] invalid stored document, falling back to defaults', parsed.error.message);
        return DEFAULT_PREFERENCES;
      }
      return { ...DEFAULT_PREFERENCES, ...parsed.data };
    } catch {
      return DEFAULT_PREFERENCES;
    }
  }

  async write(preferences: BrowserPreferences): Promise<void> {
    const validated = BrowserPreferencesSchema.parse(preferences);
    await this.database.preferences.put({ key: KEY, value: JSON.stringify(validated) });
  }

  async reset(): Promise<BrowserPreferences> {
    await this.database.preferences.delete(KEY);
    return DEFAULT_PREFERENCES;
  }
}
