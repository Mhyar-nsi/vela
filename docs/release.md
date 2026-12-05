# Release

## Versioning

`android/app/build.gradle` holds `versionCode` and `versionName`. Bump both for every upload;
`versionCode` must increase monotonically. The web bundle version lives in `package.json` and is
informational only.

## Signing

Create `android/keystore.properties` (ignored by git) and keep the keystore outside the repository
or in a password manager-backed location:

```properties
storeFile=/absolute/path/to/vela-release.jks
storePassword=…
keyAlias=vela
keyPassword=…
```

Generate one if needed:

```bash
keytool -genkeypair -v -keystore vela-release.jks -alias vela \
  -keyalg RSA -keysize 4096 -validity 10000
```

The Gradle build reads the file when present and signs `release` with it. Without the file, release
builds are unsigned instead of failing, so contributors can still build.

Never commit the keystore, the properties file or passwords. Back up the keystore: losing it means
losing the ability to update the app on Google Play.

## Building

```bash
npm run android:sync                              # web build + cap sync
cd android
./gradlew assembleRelease                         # APK
./gradlew bundleRelease                           # AAB for Play
./gradlew testDebugUnitTest                       # native unit tests
```

Outputs:

- `android/app/build/outputs/apk/release/app-release.apk`
- `android/app/build/outputs/bundle/release/app-release.aab`

R8 is enabled with `shrinkResources`. `proguard-rules.pro` keeps the Capacitor bridge, the plugin
class, the activities and `@JavascriptInterface` members. Verify a release build on a device before
shipping: shrinking is where bridge reflection breaks first.

## Manifest

- Permissions: `INTERNET`, `ACCESS_NETWORK_STATE`, `CAMERA`, `RECORD_AUDIO`,
  `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `POST_NOTIFICATIONS`.
- `usesCleartextTraffic="true"` is required for user-approved HTTP pages; the app still refuses
  main-frame cleartext unless the tab allows it (see `BrowserSession.handleNavigation`).
- `PrivateMainActivity` is `android:process=":private"` with its own task affinity.
- `FileProvider` authority `${applicationId}.fileprovider` covers cache, files and external files.

## Pre-release checklist

1. `npm run typecheck && npm test && npm run build`
2. `npm run test:e2e` against the preview.
3. `cd android && ./gradlew testDebugUnitTest assembleDebug`
4. Install the debug APK on a device: navigate to a real HTTPS site, open two tabs, download a file,
   pause and resume it, upload an image, open DevTools console/source/network, start and exit a
   private session, rotate the device, background and resume.
5. `./gradlew assembleRelease` and repeat step 4 on the release build.
6. Check TLS: visit `https://expired.badssl.com/` — it must be blocked with a readable error.
7. Check cleartext: `http://neverssl.com/` must be refused unless cleartext is enabled.

## Play Store notes

- The app is a browser: declare the `BROWSER` intent filter only if you intend to be a default
  browser candidate. Vela currently handles `VIEW` for http/https from other apps but does not
  register as a default browser.
- Data safety: no analytics, no telemetry, no account. Downloads and browsing data stay local.
- Private browsing must be described accurately: local isolation, not anonymity.
