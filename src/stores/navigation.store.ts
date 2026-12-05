import { create } from 'zustand';
import type { ScreenId } from '@/services/native-browser/engine';

interface NavigationState {
  stack: ScreenId[];
  siteOrigin: string | null;
  push: (screen: ScreenId) => void;
  pop: () => void;
  reset: (screen: ScreenId) => void;
  openSiteSettings: (origin: string) => void;
}

/**
 * A deliberately small screen stack instead of a full router: the browser is a single
 * activity with a handful of full-screen surfaces, and the native WebView overlay has to be
 * told exactly when the browser surface is visible. An explicit stack makes that
 * deterministic (and avoids a router cache holding WebView-sized pages around).
 */
export const useNavigationStore = create<NavigationState>((set, get) => ({
  stack: ['browser'],
  siteOrigin: null,

  push: (screen) => {
    const { stack } = get();
    if (stack[stack.length - 1] === screen) return;
    set({ stack: [...stack, screen] });
  },

  pop: () => {
    const { stack } = get();
    if (stack.length <= 1) return;
    set({ stack: stack.slice(0, -1) });
  },

  reset: (screen) => set({ stack: [screen], siteOrigin: null }),

  openSiteSettings: (origin) => set({ siteOrigin: origin, stack: [...get().stack, 'site-settings'] }),
}));

export const selectCurrentScreen = (state: NavigationState): ScreenId =>
  state.stack[state.stack.length - 1] ?? 'browser';
