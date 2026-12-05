import { create } from 'zustand';
import type {
  ConsoleEntry,
  EngineCapabilities,
  EngineKind,
  NetworkEntry,
  PageSourceResult,
} from '@/services/native-browser/engine';
import { newConsoleId } from '@/utils/id';

export type DevToolsPanel =
  | 'console'
  | 'elements'
  | 'source'
  | 'network'
  | 'storage'
  | 'timing'
  | 'info'
  | 'inspect'
  | 'utilities';

interface ConsoleFilter {
  levels: Record<ConsoleEntry['level'], boolean>;
  query: string;
}

interface DevToolsState {
  panel: DevToolsPanel;
  consoleByTab: Record<string, ConsoleEntry[]>;
  networkByTab: Record<string, NetworkEntry[]>;
  filter: ConsoleFilter;
  networkQuery: string;
  networkType: string;
  source: { tabId: string; result: PageSourceResult } | null;
  sourceLoading: boolean;
  capabilities: EngineCapabilities | null;
  engineKind: EngineKind;
  setPanel: (panel: DevToolsPanel) => void;
  setCapabilities: (capabilities: EngineCapabilities, engineKind: EngineKind) => void;
  appendConsole: (entry: ConsoleEntry, bufferSize: number) => void;
  appendNetwork: (tabId: string, entries: NetworkEntry[]) => void;
  clearConsole: (tabId: string) => void;
  dropTab: (tabId: string) => void;
  setLevelEnabled: (level: ConsoleEntry['level'], enabled: boolean) => void;
  setQuery: (query: string) => void;
  setNetworkQuery: (query: string) => void;
  setNetworkType: (type: string) => void;
  setSource: (source: { tabId: string; result: PageSourceResult } | null) => void;
  setSourceLoading: (loading: boolean) => void;
}

const emptyLevels: ConsoleFilter['levels'] = {
  log: true,
  info: true,
  warning: true,
  error: true,
  debug: true,
};

const NETWORK_LIMIT = 400;

/**
 * Developer-tools state. Console and network buffers are capped per tab and never persisted
 * for private tabs; they are diagnostic data, not browsing history.
 */
export const useDevToolsStore = create<DevToolsState>((set) => ({
  panel: 'console',
  consoleByTab: {},
  networkByTab: {},
  filter: { levels: emptyLevels, query: '' },
  networkQuery: '',
  networkType: 'all',
  source: null,
  sourceLoading: false,
  capabilities: null,
  engineKind: 'native',

  setPanel: (panel) => set({ panel }),

  setCapabilities: (capabilities, engineKind) => set({ capabilities, engineKind }),

  appendConsole: (entry, bufferSize) =>
    set((state) => {
      const existing = state.consoleByTab[entry.tabId] ?? [];
      const next = existing.length >= bufferSize ? existing.slice(existing.length - bufferSize + 1) : existing;
      return {
        consoleByTab: {
          ...state.consoleByTab,
          [entry.tabId]: [...next, entry],
        },
      };
    }),

  appendNetwork: (tabId, entries) =>
    set((state) => {
      const existing = state.networkByTab[tabId] ?? [];
      const merged = [...entries, ...existing].slice(0, NETWORK_LIMIT);
      return { networkByTab: { ...state.networkByTab, [tabId]: merged } };
    }),

  clearConsole: (tabId) =>
    set((state) => ({ consoleByTab: { ...state.consoleByTab, [tabId]: [] } })),

  dropTab: (tabId) =>
    set((state) => {
      const consoleByTab = { ...state.consoleByTab };
      const networkByTab = { ...state.networkByTab };
      delete consoleByTab[tabId];
      delete networkByTab[tabId];
      return {
        consoleByTab,
        networkByTab,
        source: state.source?.tabId === tabId ? null : state.source,
      };
    }),

  setLevelEnabled: (level, enabled) =>
    set((state) => ({ filter: { ...state.filter, levels: { ...state.filter.levels, [level]: enabled } } })),

  setQuery: (query) => set((state) => ({ filter: { ...state.filter, query } })),

  setNetworkQuery: (networkQuery) => set({ networkQuery }),

  setNetworkType: (networkType) => set({ networkType }),

  setSource: (source) => set({ source }),

  setSourceLoading: (sourceLoading) => set({ sourceLoading }),
}));

/** Entry point used by the browser store for `console` events. */
export function recordConsoleMessage(
  tabId: string,
  level: ConsoleEntry['level'],
  message: string,
  timestamp: number,
  sourceUrl: string | null,
  line: number | null,
  bufferSize: number,
): void {
  useDevToolsStore.getState().appendConsole(
    {
      id: newConsoleId(),
      tabId,
      level,
      message,
      timestamp,
      sourceUrl,
      line,
      synthetic: false,
    },
    bufferSize,
  );
}

export function recordNetworkEntries(tabId: string, entries: NetworkEntry[]): void {
  useDevToolsStore.getState().appendNetwork(tabId, entries);
}
