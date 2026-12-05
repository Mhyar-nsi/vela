import { describe, expect, it } from 'vitest';
import { BUILT_IN_ENGINES, type SearchEngine } from '@/schemas/settings';
import {
  getAddressBarValue,
  getDisplayHost,
  getSiteKey,
  isHttpUrl,
  isSecureUrl,
  resolveAddressInput,
  suggestFilename,
} from './url';

const google = BUILT_IN_ENGINES[0] as SearchEngine;
const defaults = { httpsFirst: true, allowCleartext: false };

describe('resolveAddressInput', () => {
  it('treats bare hosts as https URLs', () => {
    const result = resolveAddressInput('example.com/docs', google, defaults);
    expect(result).toEqual({ kind: 'url', url: 'https://example.com/docs', upgradedFromHttp: false });
  });

  it('keeps an explicit https URL untouched', () => {
    const result = resolveAddressInput('https://developer.mozilla.org/en-US/', google, defaults);
    expect(result.kind).toBe('url');
    if (result.kind === 'url') {
      expect(result.url).toBe('https://developer.mozilla.org/en-US/');
      expect(result.upgradedFromHttp).toBe(false);
    }
  });

  it('upgrades http to https when HTTPS-first is enabled', () => {
    const result = resolveAddressInput('http://example.com/a', google, defaults);
    expect(result.kind).toBe('url');
    if (result.kind === 'url') {
      expect(result.url).toBe('https://example.com/a');
      expect(result.upgradedFromHttp).toBe(true);
    }
  });

  it('keeps http when the user allowed cleartext', () => {
    const result = resolveAddressInput('http://localhost:5173/', google, {
      httpsFirst: true,
      allowCleartext: true,
    });
    expect(result.kind).toBe('url');
    if (result.kind === 'url') expect(result.url).toBe('http://localhost:5173/');
  });

  it('routes words to the configured search engine', () => {
    const result = resolveAddressInput('kotlin coroutines', google, defaults);
    expect(result.kind).toBe('search');
    if (result.kind === 'search') {
      expect(result.url).toBe('https://www.google.com/search?q=kotlin%20coroutines');
      expect(result.query).toBe('kotlin coroutines');
    }
  });

  it('searches for unknown single words instead of guessing a host', () => {
    const result = resolveAddressInput('webview', google, defaults);
    expect(result.kind).toBe('search');
  });

  it('supports localhost and IPv4 hosts', () => {
    expect(resolveAddressInput('localhost:8080', google, defaults).kind).toBe('url');
    expect(resolveAddressInput('192.168.1.10:3000/app', google, defaults).kind).toBe('url');
  });

  it('refuses dangerous address-bar schemes', () => {
    for (const scheme of ['javascript:alert(1)', 'data:text/html,<h1>x</h1>', 'file:///etc/passwd']) {
      const result = resolveAddressInput(scheme, google, defaults);
      expect(result.kind).toBe('invalid');
    }
  });

  it('reports non-web schemes as external intents', () => {
    const result = resolveAddressInput('mailto:dev@example.com', google, defaults);
    expect(result).toEqual({ kind: 'external', url: 'mailto:dev@example.com', scheme: 'mailto' });
  });

  it('rejects empty input', () => {
    expect(resolveAddressInput('   ', google, defaults).kind).toBe('invalid');
  });
});

describe('url helpers', () => {
  it('hides the trivial trailing slash in the address bar', () => {
    expect(getAddressBarValue('https://example.com/')).toBe('example.com');
    expect(getAddressBarValue('https://example.com/a?b=1#c')).toBe('example.com/a?b=1#c');
  });

  it('normalises the site key for per-site settings', () => {
    expect(getSiteKey('https://www.example.com/a')).toBe('example.com');
    expect(getSiteKey('not a url')).toBeNull();
  });

  it('detects security and validity', () => {
    expect(isSecureUrl('https://example.com')).toBe(true);
    expect(isSecureUrl('http://example.com')).toBe(false);
    expect(isHttpUrl('mailto:a@b.c')).toBe(false);
  });

  it('formats a display host with a port', () => {
    expect(getDisplayHost('https://www.example.com:8443/x')).toBe('example.com:8443');
  });

  it('derives a safe filename from a URL', () => {
    expect(suggestFilename('https://example.com/files/report.pdf')).toBe('report.pdf');
    expect(suggestFilename('https://example.com/')).toBe('example.com.html');
    expect(suggestFilename('https://example.com/a%20b.txt')).toBe('a b.txt');
  });
});
