# Testing

Three layers, each with a different job. None of them is a substitute for the others.

## Unit and component tests (Vitest)

```bash
npm test          # or: npm run test:watch
```

Runs in jsdom with `fake-indexeddb`. Covered:

- `src/utils/url.test.ts` — URL detection, HTTPS upgrade, search fallback, host display, dangerous
  schemes.
- `src/utils/code-tools.test.ts` — JSON/HTML/URL/Base64/JWT/colour/header utilities.
- `src/schemas/native.test.ts` — the bridge contract: missing settings, unknown policies, unknown
  events, browser info.
- `src/services/storage/repositories.test.ts` — preferences corruption fallback, bookmark
  deduplication and folder deletion, history coalescing/pruning/ranking, closed-tab cap, per-site
  permissions.
- `src/stores/browser.store.test.ts` — tab lifecycle against a fake engine: lazy materialisation,
  HTTPS upgrade, search routing, `javascript:` refusal, suspended-tab metadata, history recording,
  external schemes, per-site JS overrides, private mode not persisting.
- `src/features/browser/AddressBar.test.tsx` — draft/submit/blur behaviour and the security
  indicator.

The fake engine (`src/test/fake-engine.ts`) implements the real `BrowserEngine` interface, so a
change to the interface breaks the test build instead of silently drifting.

## Native unit tests (JVM)

```bash
npm run android:test
```

- `BrowserUserAgentTest` — desktop UA keeps the device's Chrome version, custom UA precedence.
- `FileNamesTest` — path traversal flattening, reserved characters, truncation, fallbacks.
- `SslErrorsTest` — the messages users see for expired, mismatched and untrusted certificates.

These cover pure policy code. They do not exercise `WebView`.

## End-to-end (Playwright)

```bash
npx playwright install chromium   # first run
npm run test:e2e
```

The config starts the Vite dev server on `127.0.0.1:5173` and drives the web preview with a Pixel 7
profile. Covered: boot, engine banner, address-bar navigation, search routing, tab creation and
closing, and bookmark persistence across a reload through IndexedDB.

The preview uses the iframe adapter, so these tests prove the controller, stores and UI wiring — not
the native browser. That distinction is deliberate.

## Device smoke test (Maestro)

```bash
cd android && ./gradlew installDebug
maestro test .maestro/smoke.yaml
```

Covers launching the app, typing into the address bar, loading a page and opening the tab switcher
on a real device or emulator. It requires Maestro installed and a running device; it is not part of
CI here.

## What is intentionally not automated

- TLS failure handling, mixed content, Safe Browsing and permission prompts need a device and a
  hostile server; they are verified manually (see the release checklist).
- Download/upload flows depend on system pickers and notifications.
- Private-session isolation is verified by inspecting the `:private` process and its data directory
  on a device.

## CI suggestion

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run test:e2e
cd android && ./gradlew testDebugUnitTest assembleDebug
```

Playwright needs `npx playwright install --with-deps chromium` on a fresh runner.
