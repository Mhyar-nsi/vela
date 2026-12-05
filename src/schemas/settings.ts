import { z } from 'zod';
import { MixedContentPolicySchema, TabSettingsSchema } from './native';

/** Search engines. `%s` is replaced with the encoded query. */
export const SearchEngineSchema = z.object({
  id: z.string().min(1).max(48),
  name: z.string().min(1).max(64),
  /** Must contain exactly one `%s` placeholder. */
  template: z
    .string()
    .min(8)
    .max(2048)
    .refine((value) => value.split('%s').length === 2, 'Template must contain exactly one %s'),
  host: z.string().min(1).max(255),
  builtIn: z.boolean(),
});
export type SearchEngine = z.infer<typeof SearchEngineSchema>;

export const BUILT_IN_ENGINES: readonly SearchEngine[] = [
  {
    id: 'google',
    name: 'Google',
    template: 'https://www.google.com/search?q=%s',
    host: 'www.google.com',
    builtIn: true,
  },
  {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    template: 'https://duckduckgo.com/?q=%s',
    host: 'duckduckgo.com',
    builtIn: true,
  },
  {
    id: 'brave',
    name: 'Brave Search',
    template: 'https://search.brave.com/search?q=%s',
    host: 'search.brave.com',
    builtIn: true,
  },
  {
    id: 'bing',
    name: 'Bing',
    template: 'https://www.bing.com/search?q=%s',
    host: 'www.bing.com',
    builtIn: true,
  },
  {
    id: 'startpage',
    name: 'Startpage',
    template: 'https://www.startpage.com/sp/search?query=%s',
    host: 'www.startpage.com',
    builtIn: true,
  },
  {
    id: 'ecosia',
    name: 'Ecosia',
    template: 'https://www.ecosia.org/search?q=%s',
    host: 'www.ecosia.org',
    builtIn: true,
  },
] as const;

export const ThemeModeSchema = z.enum(['dark', 'light', 'system']);
export type ThemeMode = z.infer<typeof ThemeModeSchema>;

export const UserAgentModeSchema = z.enum(['mobile', 'desktop', 'custom']);
export type UserAgentMode = z.infer<typeof UserAgentModeSchema>;

export const HistoryRetentionSchema = z.union([
  z.literal(7),
  z.literal(30),
  z.literal(90),
  z.literal(365),
  z.literal(0),
]);

export const BrowserPreferencesSchema = z.object({
  theme: ThemeModeSchema,
  defaultSearchEngineId: z.string().min(1).max(48),
  customSearchEngines: z.array(SearchEngineSchema).max(10),
  /** Empty means the new-tab (search) page, which is the default. */
  homePage: z.string().max(8192),
  maxTabs: z.number().int().min(1).max(50),
  historyRetentionDays: HistoryRetentionSchema,
  javaScriptEnabled: z.boolean(),
  desktopMode: z.boolean(),
  userAgentMode: UserAgentModeSchema,
  customUserAgent: z.string().max(1024),
  safeBrowsingEnabled: z.boolean(),
  mixedContentPolicy: MixedContentPolicySchema,
  thirdPartyCookiesEnabled: z.boolean(),
  saveFormData: z.boolean(),
  textZoom: z.number().int().min(50).max(200),
  /** Record page loads into local history (never in private mode). */
  recordHistory: z.boolean(),
  httpsFirst: z.boolean(),
  /** Allow cleartext http:// navigations. Off by default. */
  allowCleartext: z.boolean(),
  devToolsEnabled: z.boolean(),
  consoleCaptureEnabled: z.boolean(),
  networkCaptureEnabled: z.boolean(),
  /** Max console entries retained per tab in memory. */
  consoleBufferSize: z.number().int().min(50).max(5000),
  keepTabsOnExit: z.boolean(),
});
export type BrowserPreferences = z.infer<typeof BrowserPreferencesSchema>;

export const DEFAULT_PREFERENCES: BrowserPreferences = {
  theme: 'dark',
  defaultSearchEngineId: 'google',
  customSearchEngines: [],
  homePage: '',
  maxTabs: 20,
  historyRetentionDays: 90,
  javaScriptEnabled: true,
  desktopMode: false,
  userAgentMode: 'mobile',
  customUserAgent: '',
  safeBrowsingEnabled: true,
  mixedContentPolicy: 'block',
  thirdPartyCookiesEnabled: false,
  saveFormData: false,
  textZoom: 100,
  recordHistory: true,
  httpsFirst: true,
  allowCleartext: false,
  devToolsEnabled: true,
  consoleCaptureEnabled: true,
  networkCaptureEnabled: true,
  consoleBufferSize: 500,
  keepTabsOnExit: true,
};

/** Derives the WebView settings for a tab from preferences plus per-site overrides. */
export const SiteOverridesSchema = z.object({
  javaScriptEnabled: z.boolean().optional(),
  desktopMode: z.boolean().optional(),
  userAgent: z.string().max(1024).optional(),
});
export type SiteOverrides = z.infer<typeof SiteOverridesSchema>;

export function buildTabSettings(
  preferences: BrowserPreferences,
  overrides: SiteOverrides = {},
  resolvedUserAgent: string | null = null,
): z.infer<typeof TabSettingsSchema> {
  const desktop = overrides.desktopMode ?? preferences.desktopMode;
  return TabSettingsSchema.parse({
    javaScriptEnabled: overrides.javaScriptEnabled ?? preferences.javaScriptEnabled,
    desktopMode: desktop,
    userAgent: overrides.userAgent ?? resolvedUserAgent,
    mixedContentPolicy: preferences.mixedContentPolicy,
    safeBrowsingEnabled: preferences.safeBrowsingEnabled,
    thirdPartyCookiesEnabled: preferences.thirdPartyCookiesEnabled,
    saveFormData: preferences.saveFormData,
    textZoom: preferences.textZoom,
    allowCleartext: preferences.allowCleartext,
  });
}

export const resolveSearchEngine = (
  preferences: BrowserPreferences,
): SearchEngine => {
  const all = [...BUILT_IN_ENGINES, ...preferences.customSearchEngines];
  const found = all.find((engine) => engine.id === preferences.defaultSearchEngineId);
  return found ?? (BUILT_IN_ENGINES[0] as SearchEngine);
};
