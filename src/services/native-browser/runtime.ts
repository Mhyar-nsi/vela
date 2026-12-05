import { createBrowserEngine, type BrowserEngine } from './index';

/**
 * Single engine instance for the whole application. Components never talk to the native
 * bridge directly; they call store actions, which call this runtime. Creating a second
 * engine would mean a second WebView host, so the instance is intentionally module-scoped.
 */
let engine: BrowserEngine | null = null;

export function getEngine(): BrowserEngine {
  if (!engine) engine = createBrowserEngine();
  return engine;
}

/** Test seam: swap the engine (for example with an in-memory fake). */
export function setEngineForTests(next: BrowserEngine | null): void {
  engine = next;
}
