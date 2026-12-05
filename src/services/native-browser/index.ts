import type { BrowserEngine } from './engine';
import { isNativePlatform, NativeBrowserEngine } from './capacitor-engine';
import { WebBrowserEngine } from './web-engine';

/**
 * On Android the native engine is used, always. `vite dev` / Playwright get the iframe
 * preview engine. The choice is not user-configurable: a browser must not accidentally ship
 * with the wrong rendering engine.
 */
export function createBrowserEngine(): BrowserEngine {
  return isNativePlatform() ? new NativeBrowserEngine() : new WebBrowserEngine();
}

export type { BrowserEngine, EngineCapabilities } from './engine';
export { NativeBrowserEngine, isNativePlatform } from './capacitor-engine';
export { WebBrowserEngine } from './web-engine';
