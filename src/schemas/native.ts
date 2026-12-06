import { z } from 'zod';

/**
 * Wire contract between the React UI and the Kotlin `VelaBrowser` Capacitor plugin.
 *
 * Every payload that crosses the bridge is described here and validated at runtime:
 * commands are parsed before they are handed to Capacitor, and every native event is
 * parsed before it reaches a store. If the native side ever drifts from this file the
 * failure is a visible, logged validation error rather than a silent `undefined`.
 */

export const BROWSER_PLUGIN_NAME = 'VelaBrowser' as const;
export const NATIVE_EVENT_NAME = 'velaNativeEvent' as const;

/** CSS-pixel rectangle of the region the native WebView may occupy. */
export const ViewRectSchema = z.object({
  x: z.number().min(0),
  y: z.number().min(0),
  width: z.number().min(0),
  height: z.number().min(0),
});
export type ViewRect = z.infer<typeof ViewRectSchema>;

export const MixedContentPolicySchema = z.enum(['block', 'compatibility', 'allow']);
export type MixedContentPolicy = z.infer<typeof MixedContentPolicySchema>;

/**
 * Settings that Android applies to a WebView instance at creation time. Changing any of
 * these on an existing tab is applied incrementally by the native layer.
 */
export const TabSettingsSchema = z.object({
  javaScriptEnabled: z.boolean(),
  desktopMode: z.boolean(),
  /** Explicit UA override; `null` means "derive from desktopMode / system default". */
  userAgent: z.string().min(1).max(1024).nullable(),
  mixedContentPolicy: MixedContentPolicySchema,
  safeBrowsingEnabled: z.boolean(),
  thirdPartyCookiesEnabled: z.boolean(),
  saveFormData: z.boolean(),
  /** WebView text zoom percentage (100 = default). */
  textZoom: z.number().int().min(50).max(200),
  /** Allow main-frame http:// navigations. Enforced natively, not just in the UI. */
  allowCleartext: z.boolean(),
});
export type TabSettings = z.infer<typeof TabSettingsSchema>;

export const TabStatePatchSchema = z.object({
  url: z.string().max(8192).optional(),
  title: z.string().max(4096).optional(),
  faviconUrl: z.string().max(8192).nullable().optional(),
  progress: z.number().min(0).max(100).optional(),
  loading: z.boolean().optional(),
  canGoBack: z.boolean().optional(),
  canGoForward: z.boolean().optional(),
  secure: z.boolean().optional(),
  /** Non-null while the tab shows a browser error page. */
  error: z
    .object({
      kind: z.enum(['ssl', 'network', 'http', 'blocked', 'renderer']),
      message: z.string().max(2048),
      failingUrl: z.string().max(8192).nullable(),
    })
    .nullable()
    .optional(),
  desktopMode: z.boolean().optional(),
  /** True once the page has painted its first frame; the native surface stays hidden until then. */
  painted: z.boolean().optional(),
});
export type TabStatePatch = z.infer<typeof TabStatePatchSchema>;

export const ConsoleLevelSchema = z.enum(['log', 'info', 'warning', 'error', 'debug']);
export type ConsoleLevel = z.infer<typeof ConsoleLevelSchema>;

export const NetworkEntrySchema = z.object({
  id: z.string().min(1).max(64),
  url: z.string().max(8192),
  method: z.string().max(16),
  /** Derived from the request's Accept / destination heuristics; WebView exposes no resource type. */
  resourceType: z.enum(['document', 'script', 'stylesheet', 'image', 'font', 'xhr', 'media', 'other']),
  /** Request headers only. Android WebView never exposes response headers to the app. */
  requestHeaders: z.record(z.string(), z.string()).nullable(),
  startedAt: z.number().int().nonnegative(),
  tabId: z.string().min(1).max(64),
});
export type NetworkEntry = z.infer<typeof NetworkEntrySchema>;

export const PermissionKindSchema = z.enum(['camera', 'microphone', 'cameraAndMicrophone', 'geolocation', 'protectedMedia']);
export type PermissionKind = z.infer<typeof PermissionKindSchema>;

export const DownloadStatusSchema = z.enum([
  'pending',
  'running',
  'paused',
  'successful',
  'failed',
  'canceled',
]);
export type DownloadStatus = z.infer<typeof DownloadStatusSchema>;

export const DownloadRecordSchema = z.object({
  id: z.string().min(1),
  url: z.string(),
  fileName: z.string(),
  mimeType: z.string().nullable(),
  bytesDownloaded: z.number().nonnegative(),
  bytesTotal: z.number().nonnegative(),
  status: DownloadStatusSchema,
  reason: z.string().nullable(),
  localUri: z.string().nullable(),
  startedAt: z.number().int().nonnegative(),
  tabId: z.string().nullable(),
});

/* ------------------------------------------------------------------ */
/* Commands (React -> Kotlin)                                          */
/* ------------------------------------------------------------------ */

export const CreateTabCommandSchema = z.object({
  tabId: z.string().min(1).max(64),
  url: z.string().max(8192),
  settings: TabSettingsSchema,
  activate: z.boolean(),
});
export type CreateTabCommand = z.infer<typeof CreateTabCommandSchema>;

export const TabRefCommandSchema = z.object({ tabId: z.string().min(1).max(64) });

export const NavigateCommandSchema = z.object({
  tabId: z.string().min(1).max(64),
  url: z.string().min(1).max(8192),
});

export const SetViewportCommandSchema = z.object({
  visible: z.boolean(),
  rect: ViewRectSchema,
});

export const UpdateTabSettingsCommandSchema = z.object({
  tabId: z.string().min(1).max(64),
  settings: TabSettingsSchema,
});

export const PageSourceModeSchema = z.enum(['dom', 'original']);
export type PageSourceMode = z.infer<typeof PageSourceModeSchema>;

export const PageSourceCommandSchema = z.object({
  tabId: z.string().min(1).max(64),
  mode: PageSourceModeSchema,
});

export const PageSourceResultSchema = z.object({
  html: z.string(),
  mode: PageSourceModeSchema,
  capturedAt: z.number().int().nonnegative(),
  /** Byte length of the DOM / document as captured, useful when the UI truncates. */
  byteLength: z.number().int().nonnegative(),
});
export type PageSourceResult = z.infer<typeof PageSourceResultSchema>;

export const EvaluateCommandSchema = z.object({
  tabId: z.string().min(1).max(64),
  code: z.string().min(1).max(20000),
});

export const EvaluateResultSchema = z.object({
  /** JSON-encoded value returned by the page, as produced by `WebView.evaluateJavascript`. */
  value: z.string(),
  exception: z.string().nullable(),
});
export type EvaluateResult = z.infer<typeof EvaluateResultSchema>;

export const PreviewResultSchema = z.object({
  dataUrl: z.string().nullable(),
  width: z.number().int().nonnegative(),
  height: z.number().int().nonnegative(),
});
export type PreviewResult = z.infer<typeof PreviewResultSchema>;

/** Full-resolution PNG of the visible page, used by the colour picker and element picker. */
export const ScreenshotResultSchema = z.object({
  dataUrl: z.string().nullable(),
  width: z.number().int().nonnegative(),
  height: z.number().int().nonnegative(),
});
export type ScreenshotResult = z.infer<typeof ScreenshotResultSchema>;

export const RemoteDebuggingStateSchema = z.object({
  enabled: z.boolean(),
  debuggable: z.boolean(),
});
export type RemoteDebuggingState = z.infer<typeof RemoteDebuggingStateSchema>;

export const BrowserInfoSchema = z.object({
  url: z.string(),
  title: z.string(),
  userAgent: z.string(),
  screenWidth: z.number().int(),
  screenHeight: z.number().int(),
  screenDensity: z.number(),
  viewportWidth: z.number().int(),
  viewportHeight: z.number().int(),
  devicePixelRatio: z.number(),
  webViewVersion: z.string(),
  javaScriptEnabled: z.boolean(),
  secure: z.boolean(),
  isPrivate: z.boolean(),
  processName: z.string(),
  androidSdk: z.number().int(),
  remoteDebugging: z.boolean(),
  fullscreen: z.boolean(),
  insets: z.object({
    top: z.number(),
    bottom: z.number(),
    left: z.number(),
    right: z.number(),
    keyboard: z.number(),
  }),
});
export type BrowserInfo = z.infer<typeof BrowserInfoSchema>;

export const ClearDataCommandSchema = z.object({
  history: z.boolean(),
  cookies: z.boolean(),
  cache: z.boolean(),
  webStorage: z.boolean(),
  formData: z.boolean(),
});
export type ClearDataCommand = z.infer<typeof ClearDataCommandSchema>;

export const ClearSiteDataCommandSchema = z.object({
  origin: z.string().min(1).max(512),
});

export const StorageInfoSchema = z.object({
  origin: z.string(),
  usage: z.number().nonnegative(),
  quota: z.number().nonnegative(),
});

export const SaveSourceCommandSchema = z.object({
  fileName: z.string().min(1).max(200),
  content: z.string(),
});

export const PermissionResponseCommandSchema = z.object({
  requestId: z.string().min(1).max(64),
  allow: z.boolean(),
  remember: z.boolean(),
});

export const DownloadRefCommandSchema = z.object({ id: z.string().min(1).max(128) });

export const RetryDownloadCommandSchema = z.object({
  url: z.string().min(1),
  fileName: z.string().min(1).max(200).nullable(),
  mimeType: z.string().min(1).max(200).nullable(),
  userAgent: z.string().max(1024),
});

export const OpenExternalCommandSchema = z.object({ url: z.string().min(1).max(8192) });
export const ShareCommandSchema = z.object({
  url: z.string().max(8192),
  title: z.string().max(512),
});
export const SetSafeBrowsingCommandSchema = z.object({ enabled: z.boolean() });
export const SuspendTabCommandSchema = TabRefCommandSchema;

/* ------------------------------------------------------------------ */
/* Events (Kotlin -> React)                                            */
/* ------------------------------------------------------------------ */

export const NativeEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('tab:created'), tabId: z.string(), isPrivate: z.boolean() }),
  z.object({ type: z.literal('tab:state'), tabId: z.string(), patch: TabStatePatchSchema }),
  z.object({
    type: z.literal('tab:closed'),
    tabId: z.string(),
    reason: z.enum(['user', 'rendererCrash', 'evicted', 'shutdown']),
  }),
  z.object({ type: z.literal('tab:activated'), tabId: z.string() }),
  z.object({
    type: z.literal('tab:preview'),
    tabId: z.string(),
    dataUrl: z.string(),
    width: z.number().int().nonnegative(),
    height: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal('tab:renderer'),
    tabId: z.string(),
    state: z.enum(['gone', 'unresponsive', 'responsive']),
  }),
  z.object({ type: z.literal('tab:suspended'), tabId: z.string() }),
  z.object({ type: z.literal('external:url'), url: z.string().max(8192) }),
  z.object({
    type: z.literal('console'),
    tabId: z.string(),
    level: ConsoleLevelSchema,
    message: z.string(),
    timestamp: z.number().int().nonnegative(),
    sourceUrl: z.string().nullable(),
    line: z.number().int().nullable(),
  }),
  z.object({ type: z.literal('network'), tabId: z.string(), entries: z.array(NetworkEntrySchema) }),
  z.object({
    type: z.literal('permission'),
    requestId: z.string(),
    kind: PermissionKindSchema,
    origin: z.string(),
    tabId: z.string(),
  }),
  z.object({
    type: z.literal('download'),
    record: DownloadRecordSchema,
  }),
  z.object({
    type: z.literal('download:event'),
    id: z.string(),
    status: DownloadStatusSchema,
    reason: z.string().nullable(),
    fileName: z.string(),
    localUri: z.string().nullable(),
  }),
  z.object({
    type: z.literal('page:window'),
    tabId: z.string(),
    url: z.string(),
    userGesture: z.boolean(),
  }),
  z.object({
    type: z.literal('page:link'),
    tabId: z.string(),
    url: z.string().nullable(),
    text: z.string().nullable(),
    imageUrl: z.string().nullable(),
  }),
  z.object({
    type: z.literal('page:error'),
    tabId: z.string(),
    kind: z.enum(['ssl', 'network', 'http', 'blocked']),
    message: z.string(),
    failingUrl: z.string().nullable(),
  }),
  z.object({ type: z.literal('page:fullscreen'), active: z.boolean() }),
  z.object({
    type: z.literal('insets'),
    top: z.number(),
    bottom: z.number(),
    left: z.number(),
    right: z.number(),
    keyboard: z.number(),
  }),
  z.object({ type: z.literal('lifecycle'), state: z.enum(['resumed', 'paused', 'trimMemory']) }),
  z.object({ type: z.literal('network:connectivity'), online: z.boolean(), metered: z.boolean() }),
]);
export type NativeEvent = z.infer<typeof NativeEventSchema>;

export const NativeEventEnvelopeSchema = z.object({ event: z.unknown() });

export type DownloadRecord = z.infer<typeof DownloadRecordSchema>;
export type StorageInfo = z.infer<typeof StorageInfoSchema>;
