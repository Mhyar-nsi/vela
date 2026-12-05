import { useEffect } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { isNativePlatform } from '@/services/native-browser';
import { useNavigationStore } from '@/stores/navigation.store';

/**
 * Android back button: close the top screen, otherwise ask the browser to go back in history,
 * otherwise let Android handle it (leaving the app). Registered once in the app shell.
 */
export function useBackNavigation(handleBrowserBack: () => void): void {
  useEffect(() => {
    if (!isNativePlatform()) return;
    let remove: (() => void) | null = null;
    let disposed = false;

    void CapacitorApp.addListener('backButton', () => {
      const { stack, pop } = useNavigationStore.getState();
      if (stack.length > 1) {
        pop();
        return;
      }
      handleBrowserBack();
    }).then((handle) => {
      if (disposed) {
        void handle.remove();
        return;
      }
      remove = () => {
        void handle.remove();
      };
    });

    return () => {
      disposed = true;
      remove?.();
    };
  }, [handleBrowserBack]);
}
