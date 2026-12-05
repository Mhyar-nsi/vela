import type { EvaluateResult, PageSourceResult } from '@/schemas/native';
import { getEngine } from '@/services/native-browser/runtime';
import { useBrowserStore } from '@/stores/browser.store';
import { useDevToolsStore } from '@/stores/devtools.store';
import { newConsoleId } from '@/utils/id';

/**
 * Developer-tools operations. They live here (not in components) so the panels stay
 * presentational and the same logic is testable against a fake engine.
 */

export async function loadPageSource(mode: 'dom' | 'original'): Promise<PageSourceResult> {
  const store = useDevToolsStore.getState();
  const tab = useBrowserStore.getState().tabs.find((entry) => entry.id === useBrowserStore.getState().activeTabId);
  if (!tab) throw new Error('Open a page first');
  store.setSourceLoading(true);
  try {
    const result = await useBrowserStore.getState().getPageSource(mode);
    useDevToolsStore.getState().setSource({ tabId: tab.id, result });
    return result;
  } finally {
    useDevToolsStore.getState().setSourceLoading(false);
  }
}

/**
 * Runs a snippet in the page and records the outcome in the console buffer, exactly like a
 * `WebChromeClient` message would appear. Only reachable from the developer-tools screen; the
 * page itself has no bridge to this function.
 */
export async function evaluateInPage(tabId: string, code: string, bufferSize: number): Promise<EvaluateResult> {
  const append = useDevToolsStore.getState().appendConsole;
  const engine = getEngine();
  let result: EvaluateResult;
  try {
    result = await engine.evaluateJavaScript(tabId, code);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not run the snippet';
    append(
      {
        id: newConsoleId(),
        tabId,
        level: 'error',
        message,
        timestamp: Date.now(),
        sourceUrl: null,
        line: null,
        synthetic: true,
      },
      bufferSize,
    );
    throw error;
  }
  const display = result.exception
    ? result.exception
    : result.value === 'undefined'
      ? 'undefined'
      : result.value;
  append(
    {
      id: newConsoleId(),
      tabId,
      level: result.exception ? 'error' : 'info',
      message: display,
      timestamp: Date.now(),
      sourceUrl: null,
      line: null,
      synthetic: true,
    },
    bufferSize,
  );
  return result;
}

export function clearConsoleForActiveTab(): void {
  const tabId = useBrowserStore.getState().activeTabId;
  if (tabId) useDevToolsStore.getState().clearConsole(tabId);
}
