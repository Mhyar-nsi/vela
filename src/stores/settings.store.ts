import { create } from 'zustand';
import { DEFAULT_PREFERENCES, BrowserPreferencesSchema, type BrowserPreferences } from '@/schemas/settings';
import { repositories } from '@/services/storage';

interface SettingsState {
  preferences: BrowserPreferences;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  update: (patch: Partial<BrowserPreferences>) => Promise<void>;
  reset: () => Promise<void>;
}

/**
 * Preferences live in IndexedDB (Dexie) and are validated on write and on read. The store is
 * the only writer, so every consumer sees the same, already-validated object.
 */
export const useSettingsStore = create<SettingsState>((set, get) => ({
  preferences: DEFAULT_PREFERENCES,
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    const preferences = await repositories.preferences.read();
    set({ preferences, hydrated: true });
  },

  update: async (patch) => {
    const next = BrowserPreferencesSchema.parse({ ...get().preferences, ...patch });
    set({ preferences: next });
    await repositories.preferences.write(next);
  },

  reset: async () => {
    const preferences = await repositories.preferences.reset();
    set({ preferences });
  },
}));

export const selectPreferences = (state: SettingsState): BrowserPreferences => state.preferences;
