# Vela release rules.
#
# Capacitor's bridge is reflected over by name from JavaScript, and the plugin methods are
# annotated rather than referenced by Kotlin code, so the plugin surface must survive shrinking.

-keep class dev.vela.browser.browser.BrowserEnginePlugin { *; }
-keep class dev.vela.browser.MainActivity { *; }
-keep class dev.vela.browser.PrivateMainActivity { *; }
-keep class dev.vela.browser.VelaApplication { *; }

-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.PluginMethod class * { *; }

# WebView JavaScript bridge
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Keep line numbers so native crash reports stay useful, but hide the source file names.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
