import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Capacitor hosts the React interface. The websites themselves are rendered by the Kotlin
 * `VelaBrowser` plugin's own WebViews, never by this bridge WebView.
 */
const config: CapacitorConfig = {
  appId: 'dev.vela.browser',
  appName: 'Vela',
  webDir: 'dist',
  android: {
    // Never allow http content inside the https-served app shell.
    allowMixedContent: false,
    backgroundColor: '#080a0d',
    // Debugging the app shell is opt-in: `CAP_SHELL_DEBUG=1 npm run android:sync`.
    webContentsDebuggingEnabled: process.env['CAP_SHELL_DEBUG'] === '1',
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
