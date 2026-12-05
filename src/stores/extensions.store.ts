import { create } from 'zustand';

/**
 * Enabled state for the built-in extensions. Stored in the app shell's localStorage: it is
 * interface state, not browsing data, and the settings database is deliberately reserved for
 * preferences that affect the engine.
 */
export const EXTENSION_IDS = [
  'color-picker',
  'element-inspector',
  'css-injector',
  'font-finder',
  'image-grabber',
  'remote-inspect',
] as const;

export type ExtensionId = (typeof EXTENSION_IDS)[number];

const STORAGE_KEY = 'vela.extensions.v1';

type EnabledMap = Record<string, boolean>;

function read(): EnabledMap {
  const defaults: EnabledMap = {};
  for (const id of EXTENSION_IDS) defaults[id] = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return defaults;
    return { ...defaults, ...(parsed as EnabledMap) };
  } catch {
    return defaults;
  }
}

interface ExtensionsState {
  enabled: EnabledMap;
  isEnabled: (id: ExtensionId) => boolean;
  toggle: (id: ExtensionId) => void;
}

export const useExtensionsStore = create<ExtensionsState>((set, get) => ({
  enabled: read(),
  isEnabled: (id) => get().enabled[id] !== false,
  toggle: (id) =>
    set((state) => {
      const next = { ...state.enabled, [id]: state.enabled[id] === false };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage may be unavailable in a private process; the toggle still works for this run.
      }
      return { enabled: next };
    }),
}));
