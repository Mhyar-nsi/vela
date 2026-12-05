# Architecture

## Layers

```
React 19 + Framework7                 Kotlin (Capacitor plugin)
┌──────────────────────────┐          ┌──────────────────────────────┐
│ screens, sheets, toolbar │          │ BrowserEnginePlugin          │
│ Zustand stores           │  typed   │  ├─ BrowserSession           │
│ engine interface  ◄──────┼──────────┼─►│   ├─ BrowserTab          │
│ Capacitor adapter (Zod)  │  bridge  │   ├─ BrowserViewHost        │
│ Dexie repositories       │          │   ├─ WebViewClient/Chrome   │
└──────────────────────────┘          │   ├─ downloads, uploads      │
                                      │   └─ permissions, capture    │
                                      └──────────────────────────────┘
```

Responsibilities are strict:

- **React** owns presentation and interaction state. It never touches a `WebView`.
- **Zustand** is the single source of UI truth (`browser`, `settings`, `devtools`, `downloads`,
  `navigation`). Stores call the engine; they do not talk to Capacitor directly.
- **Dexie** persists bookmarks, history, download metadata, session tabs, site permissions and
  preferences. Private sessions never write to it.
- **Kotlin** owns `WebView` lifecycle, navigation policy, cookies, TLS, permissions, downloads,
  uploads and all page callbacks.

## The bridge

`src/schemas/native.ts` is the contract, written with Zod and parsed in **both** directions:

- Commands are validated before they are sent and again by defensive parsing in Kotlin
  (`TabSettings.fromJson`, explicit `call.getString` checks). A malformed command is rejected with a
  readable error instead of reaching a `WebView`.
- Events arrive on a single Capacitor listener (`velaNativeEvent`) discriminated by `type`, and are
  parsed by `NativeEventSchema`. Unknown event types are ignored with a warning, so an older bundle
  cannot crash on a newer native build.

Adding a feature means adding a schema entry, an engine method, a plugin method and an event — in
that order. The web adapter must implement the same interface or declare the capability absent.

## Tab lifecycle

1. **Create (React).** `createTab` inserts metadata immediately with `suspended: true`; no `WebView`
   exists yet, which keeps opening a tab instant.
2. **Materialise.** The first navigation sends `createTab` to Kotlin, which builds the `WebView`
   (settings, clients, geometry) and attaches it behind the React surface.
3. **Suspend.** Beyond `LIVE_TAB_LIMIT` (active + 3), the least recently used tabs are destroyed and
   marked `suspended`. Metadata and history survive; scroll position and form state do not.
4. **Activate.** Suspended tab + activation recreates the `WebView` at the stored URL.
5. **Close.** Kotlin destroys the `WebView`, emits `tab:closed`, React removes metadata, pushes the
   tab into recently closed and activates the neighbour. Closing the last tab creates an empty one.
6. **Renderer crash.** `onRenderProcessGone` destroys the unusable `WebView`, keeps the tab and
   reports `tab:renderer`; the UI offers reload. Unresponsive renderers are reported separately.
7. **Activity destruction.** The plugin tears down downloads, file chooser state and every
   `WebView`. The React tab session is restored from Dexie on next start unless private mode or
   `keepTabsOnExit` is off.

## Geometry

React measures the page surface in CSS pixels (`useSurfaceRect`) and sends
`{visible, x, y, width, height}`. Kotlin converts to physical pixels using display density and
offsets by the bridge `WebView`'s location on screen, then positions the native `WebView` exactly
over the measured rectangle. Insets (status bar, navigation bar, keyboard) come from the platform
and are mirrored into the React store so chrome and page never overlap.

This is why the interface does not use the Framework7 router: a deterministic screen stack makes
overlay visibility explicit (tabs, sheets and devtools hide the native surface on purpose).

## Storage schema (Dexie `vela-browser`, version 1)

| Table | Key | Notes |
| --- | --- | --- |
| `bookmarks` | `id` | indexed by `folderId`, `url`, `searchText` |
| `bookmarkFolders` | `id` | nested via `parentId` |
| `history` | `id` | deduped within 60 s, pruned by retention |
| `downloads` | `id` | mirrors native download records |
| `closedTabs` | `id` | capped at 25 |
| `sessionTabs` | `id` | restorable metadata only |
| `sitePermissions` | `origin` | per-site JS, UA, camera, microphone, geolocation, protected media |
| `preferences` | `key` | one validated document |
| `consoleArchive` | `id` | last N console entries per tab |

Corrupt or outdated preference documents are discarded and replaced with defaults rather than
crashing the app.

## Private browsing

A second activity (`PrivateMainActivity`) runs in `android:process=":private"`. In
`VelaApplication.onCreate`, before any `WebView` exists, the private process deletes leftover
`app_webview_private` data and calls `WebView.setDataDirectorySuffix("private")`, so it cannot read
or write the normal profile.

Exiting clears cookies, WebStorage, form data, HTTP auth and cache, finishes the activity, and kills
the private process. React detects private mode from `getBrowserInfo().isPrivate` and disables
history, session persistence and "reopen last tab".

Honest limits: traffic is still visible to the OS/VPN/carrier; files explicitly downloaded or
uploaded persist outside the profile; cookies cannot be deleted per origin, only wholesale.

## Downloads

Android's `DownloadManager` has no pause API, so Vela owns the transport:

- one thread per transfer, 64 KiB buffers, `Range: bytes=<received>-` for resume;
- records persisted in `SharedPreferences` and exposed through `listDownloads`;
- statuses: `pending`, `running`, `paused`, `successful`, `failed`, `canceled`;
- 206 responses append; 200 responses restart; a server that ignores Range therefore restarts;
- files live in app-specific external storage and are shared through the app's `FileProvider`;
- after process death a transfer is reported as `paused` with reason `Interrupted`.

Limitation: no system notification and no continuation while the process is dead. This is stated in
the download UI.

## Uploads

`onShowFileChooser` is intercepted by `BrowserFileChooser`, which builds an `ACTION_OPEN_DOCUMENT`
or `ACTION_GET_CONTENT` intent (with `EXTRA_ALLOW_MULTIPLE` and MIME types from
`accept`/`capture`). Results return through `onActivityResult` to the pending `ValueCallback`.
Camera capture uses the system camera intent, so no camera permission is requested for uploads;
a pending callback is cancelled if the activity is destroyed.

## Permissions

Camera, microphone, geolocation and protected media requests are intercepted in
`onPermissionRequest`/`onGeolocationPermissionsShowPrompt`. Per-site decisions are stored in
`sitePermissions` and previewed in the permission sheet; the Android runtime permission is requested
only after the user allows the site, through `RuntimePermissionBroker`. Denying at the OS level is
reported back to the page as a denied request.

## Decisions and rationale

| Decision | Why |
| --- | --- |
| Native `WebView` only | The product is a browser; Chromium-backed WebView gives real cookies, TLS, downloads and permissions. |
| Custom screen stack instead of F7 router | Native overlay visibility must be deterministic; the router also brings history semantics Vela does not need. |
| Zod on both sides | The bridge is the most failure-prone boundary; invalid data must fail loudly, not corrupt a tab. |
| Dexie over SQLite plugin | Pure web assets, no extra native dependency, typed queries; data sizes are small. |
| No TanStack Query | There is no remote API; state is local and event-driven. |
| CodeMirror 6 for HTML/JSON | Read-only highlighting plus search without shipping a second highlighter. |
| No terminal, no xterm.js | Out of scope; a fake terminal would be dishonest. |
| iframe adapter for the web preview | Lets the UI be developed without an emulator, while capabilities advertise what is missing. |
| One process per private session | The only way to guarantee a separate WebView data directory. |
| No page `JavascriptInterface` | Pages must not be able to invoke app code. |

## Error handling

- Engine failures during startup surface as a fatal screen with a retry, not a blank page.
- Native rejections are caught per action and shown as a notice; the UI never claims success.
- `page:error` distinguishes TLS, HTTP, network and Safe Browsing failures; the error page explains
  the cause and offers retry or back.
- Console, network and download pipelines drop malformed payloads with a console warning.
