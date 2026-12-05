import { BUILT_IN_ENGINES, type SearchEngine } from '@/schemas/settings';

/**
 * URL parsing, normalisation and search detection.
 *
 * Design notes
 * - "HTTPS-first": a bare host is upgraded to https when the preference is on. An explicit
 *   `http://` is preserved only when the user allowed cleartext; otherwise it is upgraded
 *   and reported so the UI can explain what happened.
 * - Navigating to `javascript:`, `data:`, `file:` or `content:` from the address bar is
 *   refused: those are only reachable through page-initiated navigation, which the native
 *   client handles separately.
 */

export const BLOCKED_ADDRESS_SCHEMES = ['javascript', 'data', 'file', 'content', 'blob', 'about'] as const;

export type AddressResolution =
  | { kind: 'url'; url: string; upgradedFromHttp: boolean }
  | { kind: 'search'; url: string; query: string }
  | { kind: 'external'; url: string; scheme: string }
  | { kind: 'invalid'; reason: string };

const URL_SCHEME = /^([a-z][a-z0-9+.-]*):/i;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const HAS_SPACE = /\s/;

const isProbablyHost = (value: string): boolean => {
  // Only the authority matters; a path or query cannot make something a host.
  const authority = value.split(/[/?#]/)[0] ?? '';
  if (authority.length === 0) return false;
  const hostname = authority.replace(/:\d+$/, '');
  if (hostname === 'localhost') return true;
  if (IPV4.test(hostname)) return true;
  if (!hostname.includes('.')) return false;
  return /^[a-z0-9.-]+$/i.test(hostname) && !hostname.startsWith('.') && !hostname.endsWith('..');
};

/**
 * `localhost:8080` and `example.com:443/path` are host:port, not custom schemes. A scheme is
 * only taken literally when it is a known non-web scheme or has no dot and no numeric port.
 */
const looksLikeHostWithPort = (scheme: string, rest: string): boolean =>
  scheme.includes('.') || /^\d+(?:[/?#]|$)/.test(rest);

export function buildSearchUrl(engine: SearchEngine, query: string): string {
  const trimmed = query.trim();
  if (trimmed.length === 0) throw new Error('Cannot build a search URL for an empty query');
  return engine.template.replace('%s', encodeURIComponent(trimmed));
}

/**
 * Resolves address-bar input into a navigable target.
 * @param input Raw text from the address bar.
 * @param engine Search engine used for non-URL input.
 * @param options.httpsFirst Upgrade bare hosts to https.
 * @param options.allowCleartext Keep an explicit `http://` instead of upgrading it.
 */
export function resolveAddressInput(
  input: string,
  engine: SearchEngine,
  options: { httpsFirst: boolean; allowCleartext: boolean } = { httpsFirst: true, allowCleartext: false },
): AddressResolution {
  const raw = input.trim();
  if (raw.length === 0) return { kind: 'invalid', reason: 'Enter an address or search term' };

  const schemeMatch = URL_SCHEME.exec(raw);
  if (schemeMatch) {
    const scheme = (schemeMatch[1] ?? '').toLowerCase();
    const rest = raw.slice(schemeMatch[0].length);
    if (scheme !== 'http' && scheme !== 'https' && looksLikeHostWithPort(scheme, rest)) {
      // Fall through to host parsing below.
    } else if (scheme === 'http' || scheme === 'https') {
      const parsed = safeParseUrl(raw);
      if (!parsed) return { kind: 'invalid', reason: 'That address is not a valid URL' };
      const upgraded = scheme === 'http' && options.httpsFirst && !options.allowCleartext;
      if (upgraded) {
        parsed.protocol = 'https:';
        return { kind: 'url', url: parsed.toString(), upgradedFromHttp: true };
      }
      return { kind: 'url', url: parsed.toString(), upgradedFromHttp: false };
    } else {
      if ((BLOCKED_ADDRESS_SCHEMES as readonly string[]).includes(scheme)) {
        return { kind: 'invalid', reason: `The ${scheme}: scheme cannot be opened from the address bar` };
      }
      return { kind: 'external', url: raw, scheme };
    }
  }

  if (HAS_SPACE.test(raw)) {
    return { kind: 'search', url: buildSearchUrl(engine, raw), query: raw };
  }

  if (isProbablyHost(raw)) {
    const withScheme = `https://${raw}`;
    const parsed = safeParseUrl(withScheme);
    if (!parsed) return { kind: 'search', url: buildSearchUrl(engine, raw), query: raw };
    return { kind: 'url', url: parsed.toString(), upgradedFromHttp: false };
  }

  return { kind: 'search', url: buildSearchUrl(engine, raw), query: raw };
}

export function safeParseUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.hostname.length === 0) return null;
    return url;
  } catch {
    return null;
  }
}

export function isHttpUrl(value: string): boolean {
  return safeParseUrl(value) !== null;
}

export function isSecureUrl(value: string): boolean {
  const parsed = safeParseUrl(value);
  return parsed !== null && parsed.protocol === 'https:';
}

export function getOrigin(value: string): string | null {
  const parsed = safeParseUrl(value);
  return parsed ? parsed.origin : null;
}

/** Host without `www.`, used for per-site keys and UI labels. */
export function getSiteKey(value: string): string | null {
  const parsed = safeParseUrl(value);
  if (!parsed) return null;
  return parsed.hostname.replace(/^www\./, '');
}

export function getDisplayHost(value: string): string {
  const parsed = safeParseUrl(value);
  if (!parsed) return value;
  return parsed.hostname.replace(/^www\./, '') + (parsed.port ? `:${parsed.port}` : '');
}

/** Address-bar text: keep the path but hide a trivial trailing slash. */
export function getAddressBarValue(value: string): string {
  if (value === '' || value === 'about:blank') return '';
  const parsed = safeParseUrl(value);
  if (!parsed) return value;
  const path = parsed.pathname === '/' ? '' : parsed.pathname;
  return `${parsed.hostname}${parsed.port ? `:${parsed.port}` : ''}${path}${parsed.search}${parsed.hash}`;
}

export function stripHashAndTrailingSlash(value: string): string {
  try {
    const url = new URL(value);
    url.hash = '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return value;
  }
}

export function suggestFilename(value: string, fallback = 'page.html'): string {
  try {
    const url = new URL(value);
    const last = url.pathname.split('/').filter(Boolean).pop();
    if (!last) return `${url.hostname}.html`;
    return decodeURIComponent(last).replace(/[\\/:*?"<>|]/g, '_');
  } catch {
    return fallback;
  }
}

export function searchEnginesForValidation(): readonly SearchEngine[] {
  return BUILT_IN_ENGINES;
}

export function isLikelySearchTerm(input: string): boolean {
  return HAS_SPACE.test(input.trim()) || !input.includes('.');
}
