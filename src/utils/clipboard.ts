import { Clipboard } from '@capacitor/clipboard';

/**
 * Clipboard writes go through Capacitor's native bridge first (it works inside the Android
 * WebView without a user-gesture requirement) and fall back to the web API in `vite dev`.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await Clipboard.write({ string: text });
    return true;
  } catch {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
}
