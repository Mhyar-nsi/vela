import { getEngine } from '@/services/native-browser/runtime';

/**
 * Page-inspection primitives used by the built-in extensions and the developer tools.
 *
 * Everything here runs inside the page through `WebView.evaluateJavascript` and returns plain
 * JSON. The page never gets a bridge back into the app: each call is a one-shot expression.
 */

export interface Point {
  /** CSS pixels inside the page viewport. */
  x: number;
  y: number;
  /** Pixel coordinates inside the captured screenshot. */
  imageX: number;
  imageY: number;
  /** Colour of the rendered pixel, as #rrggbb (or #rrggbbaa below full opacity). */
  color: string;
}

export interface ElementInfo {
  ok: boolean;
  error?: string;
  tag?: string;
  id?: string;
  classes?: string;
  text?: string;
  selector?: string;
  rect?: { x: number; y: number; width: number; height: number };
  font?: { family: string; size: string; weight: string; lineHeight: string };
  colors?: {
    color: string;
    background: string;
    border: string;
    borderWidth: string;
    borderRadius: string;
    opacity: string;
  };
  attrs?: [string, string][];
  html?: string;
}

export interface FontReport {
  total: number;
  fonts: { family: string; count: number; sizes: { size: string; count: number }[] }[];
}

export interface ImageReport {
  total: number;
  images: { src: string; alt: string; width: number; height: number; rendered: number }[];
}

export interface StorageReport {
  origin: string;
  local: { key: string; value: string }[];
  session: { key: string; value: string }[];
  cookie: string;
}

export interface TimingReport {
  nav: {
    ttfb: number;
    domContentLoaded: number;
    load: number;
    transfer: number;
    encoded: number;
    decoded: number;
    type: string;
  } | null;
  counts: Record<string, number>;
  total: number;
  slowest: { name: string; type: string; duration: number; transfer: number }[];
  memory: { used: number; total: number; limit: number } | null;
  connection: { type: string; downlink: number; rtt: number; saveData: boolean } | null;
  viewport: { w: number; h: number; dpr: number };
}

export class PageScriptError extends Error {}

async function run<T>(tabId: string, expression: string): Promise<T> {
  const result = await getEngine().evaluateJavaScript(tabId, expression);
  if (result.exception) throw new PageScriptError(result.exception);
  const raw = result.value;
  if (raw === '' || raw === 'undefined' || raw === 'null') {
    throw new PageScriptError('The page returned no data. Reload it and try again.');
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new PageScriptError('The page returned an unexpected value.');
  }
}

const SELECTOR_HELPER = `
  function velaSelector(node) {
    var parts = [];
    while (node && node.nodeType === 1 && parts.length < 6) {
      var piece = node.nodeName.toLowerCase();
      if (node.id) { parts.unshift(piece + '#' + node.id); break; }
      var classes = (typeof node.className === 'string' ? node.className : '').trim().split(/\\s+/).filter(Boolean).slice(0, 2);
      if (classes.length) piece += '.' + classes.join('.');
      var parent = node.parentElement;
      if (parent) {
        var sameTag = [];
        for (var i = 0; i < parent.children.length; i++) {
          if (parent.children[i].nodeName === node.nodeName) sameTag.push(parent.children[i]);
        }
        if (sameTag.length > 1) piece += ':nth-of-type(' + (sameTag.indexOf(node) + 1) + ')';
      }
      parts.unshift(piece);
      node = parent;
    }
    return parts.join(' > ');
  }
`;

export async function elementAt(tabId: string, x: number, y: number): Promise<ElementInfo> {
  const expression = `(function(){
    try {
      ${SELECTOR_HELPER}
      var el = document.elementFromPoint(${Math.round(x)}, ${Math.round(y)});
      if (!el) return { ok: false, error: 'Nothing is painted at that point.' };
      var cs = getComputedStyle(el);
      var box = el.getBoundingClientRect();
      var attrs = [];
      for (var i = 0; i < el.attributes.length && i < 24; i++) attrs.push([el.attributes[i].name, el.attributes[i].value]);
      return {
        ok: true,
        tag: el.tagName.toLowerCase(),
        id: el.id || '',
        classes: typeof el.className === 'string' ? el.className : '',
        text: (el.innerText || el.textContent || '').trim().slice(0, 240),
        selector: velaSelector(el),
        rect: { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) },
        font: { family: cs.fontFamily, size: cs.fontSize, weight: cs.fontWeight, lineHeight: cs.lineHeight },
        colors: {
          color: cs.color,
          background: cs.backgroundColor,
          border: cs.borderTopColor,
          borderWidth: cs.borderTopWidth,
          borderRadius: cs.borderRadius,
          opacity: cs.opacity
        },
        attrs: attrs,
        html: el.outerHTML.slice(0, 4000)
      };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  })()`;
  const info = await run<ElementInfo>(tabId, expression);
  if (!info.ok) throw new PageScriptError(info.error ?? 'Could not inspect that point.');
  return info;
}

export async function scanFonts(tabId: string): Promise<FontReport> {
  return run<FontReport>(
    tabId,
    `(function(){
      try {
        var map = {};
        var elements = document.querySelectorAll('body *');
        var limit = Math.min(elements.length, 4000);
        for (var i = 0; i < limit; i++) {
          var cs = getComputedStyle(elements[i]);
          var key = cs.fontFamily;
          var entry = map[key] || (map[key] = { family: key, count: 0, sizes: {} });
          entry.count++;
          entry.sizes[cs.fontSize] = (entry.sizes[cs.fontSize] || 0) + 1;
        }
        var fonts = Object.keys(map).map(function(key){
          var entry = map[key];
          var sizes = Object.keys(entry.sizes).map(function(size){ return { size: size, count: entry.sizes[size] }; });
          sizes.sort(function(a, b){ return b.count - a.count; });
          return { family: entry.family, count: entry.count, sizes: sizes.slice(0, 4) };
        });
        fonts.sort(function(a, b){ return b.count - a.count; });
        return { total: elements.length, fonts: fonts.slice(0, 40) };
      } catch (error) {
        return { total: 0, fonts: [], error: String(error) };
      }
    })()`,
  );
}

export async function scanImages(tabId: string): Promise<ImageReport> {
  return run<ImageReport>(
    tabId,
    `(function(){
      try {
        var images = [];
        for (var i = 0; i < document.images.length && i < 250; i++) {
          var img = document.images[i];
          images.push({
            src: img.currentSrc || img.src,
            alt: img.alt || '',
            width: img.naturalWidth,
            height: img.naturalHeight,
            rendered: Math.round(img.getBoundingClientRect().width)
          });
        }
        return { total: document.images.length, images: images };
      } catch (error) {
        return { total: 0, images: [], error: String(error) };
      }
    })()`,
  );
}

export async function applyPageCss(tabId: string, css: string): Promise<void> {
  const expression = `(function(){
    try {
      var style = document.getElementById('vela-user-style');
      if (!style) {
        style = document.createElement('style');
        style.id = 'vela-user-style';
        (document.head || document.documentElement).appendChild(style);
      }
      style.textContent = ${JSON.stringify(css)};
      return { ok: true };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  })()`;
  const result = await run<{ ok: boolean; error?: string }>(tabId, expression);
  if (!result.ok) throw new PageScriptError(result.error ?? 'Could not inject the stylesheet.');
}

export async function clearPageCss(tabId: string): Promise<void> {
  await run<{ ok: boolean }>(
    tabId,
    `(function(){ var style = document.getElementById('vela-user-style'); if (style) style.remove(); return { ok: true }; })()`,
  );
}

export async function readStorage(tabId: string): Promise<StorageReport> {
  return run<StorageReport>(
    tabId,
    `(function(){
      function dump(store) {
        var output = [];
        try {
          for (var i = 0; i < store.length; i++) {
            var key = store.key(i);
            output.push({ key: key, value: (store.getItem(key) || '').slice(0, 2000) });
          }
        } catch (error) {
          output.push({ key: '(unavailable)', value: String(error) });
        }
        return output;
      }
      return {
        origin: location.origin,
        local: dump(window.localStorage),
        session: dump(window.sessionStorage),
        cookie: document.cookie || ''
      };
    })()`,
  );
}

export async function removeStorageKey(
  tabId: string,
  area: 'local' | 'session',
  key: string,
): Promise<void> {
  const store = area === 'local' ? 'localStorage' : 'sessionStorage';
  await run<{ ok: boolean }>(
    tabId,
    `(function(){ try { window.${store}.removeItem(${JSON.stringify(key)}); return { ok: true }; } catch (error) { return { ok: false, error: String(error) }; } })()`,
  );
}

export async function readTiming(tabId: string): Promise<TimingReport> {
  return run<TimingReport>(
    tabId,
    `(function(){
      try {
        var nav = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
        var resources = performance.getEntriesByType ? performance.getEntriesByType('resource') : [];
        var counts = {};
        for (var i = 0; i < resources.length; i++) {
          var type = resources[i].initiatorType || 'other';
          counts[type] = (counts[type] || 0) + 1;
        }
        var slowest = resources.slice().sort(function(a, b){ return b.duration - a.duration; }).slice(0, 12).map(function(entry){
          return { name: entry.name, type: entry.initiatorType || 'other', duration: Math.round(entry.duration), transfer: entry.transferSize || 0 };
        });
        var memory = performance.memory ? {
          used: performance.memory.usedJSHeapSize,
          total: performance.memory.totalJSHeapSize,
          limit: performance.memory.jsHeapSizeLimit
        } : null;
        var connection = navigator.connection ? {
          type: navigator.connection.effectiveType || 'unknown',
          downlink: navigator.connection.downlink || 0,
          rtt: navigator.connection.rtt || 0,
          saveData: Boolean(navigator.connection.saveData)
        } : null;
        return {
          nav: nav ? {
            ttfb: Math.round(nav.responseStart),
            domContentLoaded: Math.round(nav.domContentLoadedEventEnd),
            load: Math.round(nav.loadEventEnd),
            transfer: nav.transferSize || 0,
            encoded: nav.encodedBodySize || 0,
            decoded: nav.decodedBodySize || 0,
            type: nav.type || 'navigate'
          } : null,
          counts: counts,
          total: resources.length,
          slowest: slowest,
          memory: memory,
          connection: connection,
          viewport: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio }
        };
      } catch (error) {
        return { nav: null, counts: {}, total: 0, slowest: [], memory: null, connection: null, viewport: { w: 0, h: 0, dpr: 1 } };
      }
    })()`,
  );
}

/** Shared pagination guard: a page with thousands of images should not freeze the panel. */
export const IMAGE_LIMIT = 100;
