# Vela

**A developer-first browser for Android, built on the real Android WebView.**

Vela is a small, fast, open-source browser that treats the device like a development machine: a
real WebView engine per tab, inspectable pages, honest TLS handling, private sessions in a separate
process, and developer tools that report what Android actually exposes instead of faking it.

[![Android](https://img.shields.io/badge/Android-8.0%2B-3DDC84?logo=android&logoColor=white)](https://developer.android.com/)
[![Kotlin](https://img.shields.io/badge/Kotlin-2.x-7F52FF?logo=kotlin&logoColor=white)](https://kotlinlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

<p align="center">
  <img src="docs/screenshots/start.png" width="30%" alt="Vela new tab page" />
  <img src="docs/screenshots/devtools.png" width="30%" alt="Vela developer tools" />
  <img src="docs/screenshots/settings.png" width="30%" alt="Vela settings" />
</p>

## Download

Install the latest signed APK from the [releases page](../../releases/latest), or use the
[project site](../../) which always serves the newest build.

- Android 8.0 (API 26) or newer
- Arm64 and x86_64 devices
- No account, no telemetry, no cloud sync

## Features

| Area | What you get |
| --- | --- |
| Engine | One native Android `WebView` per active tab. No iframe engine, no external browser hand-off. |
| Tabs | Up to 20 tabs, live previews via `PixelCopy`, swipe-to-close, suspend and restore, session recovery. |
| Address bar | URLs and search in one field, HTTPS-first, custom search engines, desktop mode per site. |
| Privacy | Private sessions run in a separate process with their own data directory and are wiped on exit. Per-site JavaScript, camera, microphone and location prompts. |
| Data | Bookmarks with folders, searchable history with retention rules, downloads with real pause/resume over HTTP Range. |
| Developer tools | Console capture, rendered DOM and original source, network log, viewport and engine info, JS evaluator, storage inspection and clearing. |
| UI | React 19 + Framework7, motion-based screen transitions, automatic light and dark themes, edge-to-edge safe areas. |

## Architecture

```
React UI (src/)  ──Capacitor bridge──▶  BrowserEnginePlugin (Kotlin)
      │                                        │
      │ Zustand stores, Dexie (IndexedDB)      ├─ BrowserSession  → one WebView per tab
      │                                        ├─ BrowserViewHost → pixel-perfect overlay rect
      └─ renderer for chrome only              ├─ BrowserDownloadManager (Range + resume)
                                               └─ PrivateProcess (isolated data dir)
```

The page surface is not React: React measures the rectangle reserved for content and the native
host positions the WebView exactly there, above the Capacitor view. Sheets, menus and permission
prompts detach the native view and leave the last frame as a still image, so nothing can paint over
the interface.

More detail: [docs/architecture.md](docs/architecture.md).

## Build from source

Requirements: Node 24+, JDK 21, Android SDK with platform 37 and build-tools 37.

```bash
npm install

# Type-check, unit tests and the web preview
npm run typecheck
npm test
npm run dev            # http://127.0.0.1:5173 — UI only, pages render in an iframe

# Android
echo "sdk.dir=$HOME/Android/Sdk" > android/local.properties
npm run android:build:debug     # debug APK
npm run android:build:release   # signed APK + AAB (needs android/keystore.properties)
```

The web preview exists for UI development. It is not the product: downloads, private tabs,
console capture and the native engine only exist in the Android build, and the preview says so.

### Release signing

Create `android/keystore.properties` (git-ignored) next to the Gradle project:

```properties
storeFile=vela-release.jks
storePassword=…
keyAlias=vela
keyPassword=…
```

CI does the same from repository secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_STORE_PASSWORD`,
`ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Pushing a `v*` tag builds and publishes a GitHub
Release; the Pages workflow copies the newest APK to the download page.

## Tests

```bash
npm test              # 70 unit tests (stores, URL parsing, schemas, downloads)
npm run test:e2e      # Playwright against the web preview
npm run android:test  # JVM tests for the Kotlin engine
```

## Project structure

```
src/                    React interface, stores, Dexie schema, native bridge client
android/                Capacitor host, browser engine, private process, downloads
assets/brand/           Logo and icon sources
site/                   GitHub Pages download page
docs/                   Architecture, testing and release notes
e2e/                    Playwright specs for the web preview
```

## Security

- TLS errors are never bypassed. A certificate failure on the main frame shows an error page; a
  failing subresource is blocked and reported in the console, the same way Chrome keeps the page.
- Cleartext HTTP is off by default and can be enabled explicitly in Settings.
- Safe Browsing is enabled, mixed content is blocked, and file access from pages is disabled.
- Private sessions use a separate Android process and data directory, so cookies and storage never
  touch the normal profile.

Report a vulnerability privately via the repository's security advisory form rather than a public
issue.

## Contributing

Issues and pull requests are welcome. Please run `npm run typecheck`, `npm test` and
`npm run android:test` before opening a PR, keep the code style of the surrounding files, and
describe user-visible changes with a screenshot from a real device when possible.

## License

[MIT](LICENSE) © Mahyar Nasiri
