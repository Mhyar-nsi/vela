import { describe, expect, it } from 'vitest';
import {
  BrowserInfoSchema,
  CreateTabCommandSchema,
  NativeEventSchema,
  TabSettingsSchema,
} from './native';

const settings = {
  javaScriptEnabled: true,
  desktopMode: false,
  userAgent: null,
  mixedContentPolicy: 'block' as const,
  safeBrowsingEnabled: true,
  thirdPartyCookiesEnabled: false,
  saveFormData: false,
  textZoom: 100,
  allowCleartext: false,
};

describe('native contract', () => {
  it('accepts a well-formed createTab command', () => {
    const parsed = CreateTabCommandSchema.safeParse({
      tabId: 'tab_1',
      url: 'https://example.com/',
      settings,
      activate: true,
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects a tab command without settings', () => {
    const parsed = CreateTabCommandSchema.safeParse({ tabId: 'tab_1', url: 'https://example.com' });
    expect(parsed.success).toBe(false);
  });

  it('requires the cleartext flag so native and UI cannot disagree', () => {
    const { allowCleartext: _omitted, ...withoutFlag } = settings;
    const parsed = TabSettingsSchema.safeParse(withoutFlag);
    expect(parsed.success).toBe(false);
  });

  it('rejects unknown mixed-content policies', () => {
    const parsed = TabSettingsSchema.safeParse({ ...settings, mixedContentPolicy: 'whatever' });
    expect(parsed.success).toBe(false);
  });

  it('parses console events and rejects unknown levels', () => {
    const ok = NativeEventSchema.safeParse({
      type: 'console',
      tabId: 'tab_1',
      level: 'warning',
      message: 'careful',
      timestamp: 1,
      sourceUrl: null,
      line: null,
    });
    expect(ok.success).toBe(true);

    const bad = NativeEventSchema.safeParse({
      type: 'console',
      tabId: 'tab_1',
      level: 'verbose',
      message: 'careful',
      timestamp: 1,
      sourceUrl: null,
      line: null,
    });
    expect(bad.success).toBe(false);
  });

  it('rejects events from an older or unknown native build', () => {
    expect(NativeEventSchema.safeParse({ type: 'tab:everything' }).success).toBe(false);
    expect(NativeEventSchema.safeParse({ type: 'tab:suspended', tabId: 'tab_1' }).success).toBe(true);
    expect(NativeEventSchema.safeParse({ type: 'external:url', url: 'https://example.com' }).success).toBe(
      true,
    );
  });

  it('validates browser info including insets', () => {
    const parsed = BrowserInfoSchema.safeParse({
      url: 'https://example.com/',
      title: 'Example',
      userAgent: 'Mozilla/5.0',
      screenWidth: 1080,
      screenHeight: 2400,
      screenDensity: 2.75,
      viewportWidth: 400,
      viewportHeight: 700,
      devicePixelRatio: 2.75,
      webViewVersion: 'WebView 141',
      javaScriptEnabled: true,
      secure: true,
      isPrivate: false,
      processName: 'dev.vela.browser',
      androidSdk: 36,
      remoteDebugging: true,
      fullscreen: false,
      insets: { top: 24, bottom: 48, left: 0, right: 0, keyboard: 0 },
    });
    expect(parsed.success).toBe(true);
  });
});
