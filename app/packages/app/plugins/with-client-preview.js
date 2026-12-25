const { withMainApplication, withAppBuildGradle } = require("@expo/config-plugins");

// The private viewer process hosts one native WebView, never a second React runtime.
module.exports = function withClientPreview(config) {
  config = withAppBuildGradle(config, (result) => {
    const marker = "// Amble preview cryptography license notices";
    if (!result.modResults.contents.includes(marker)) {
      result.modResults.contents += `\n${marker}\nandroid.packagingOptions.resources.merges += ['META-INF/LICENSE.md']\n`;
    }
    const osgi =
      "android.packagingOptions.resources.excludes += ['META-INF/versions/9/OSGI-INF/MANIFEST.MF']";
    if (!result.modResults.contents.includes(osgi)) result.modResults.contents += `${osgi}\n`;
    return result;
  });
  return withMainApplication(config, (result) => {
    let source = result.modResults.contents;
    const guard = 'if (android.app.Application.getProcessName().endsWith(":amble_preview")) return';
    if (!source.includes(guard)) {
      if (!source.includes("super.onCreate()")) {
        throw new Error("Private preview requires the Android application startup boundary");
      }
      const eagerHost =
        /(override val reactNativeHost: ReactNativeHost) = (ReactNativeHostWrapper\([\s\S]*?\n  \))(?=\s+override val reactHost)/;
      // Older templates built the host eagerly and are rewritten; the current one is already lazy.
      const alreadyLazy = /override val reactHost: ReactHost by lazy/.test(source);
      if (!eagerHost.test(source) && !alreadyLazy)
        throw new Error("Private preview requires lazy Android React host construction");
      if (!alreadyLazy) source = source.replace(eagerHost, "$1 by lazy { $2\n  }");
      source = source.replace(
        "super.onConfigurationChanged(newConfig)",
        `super.onConfigurationChanged(newConfig)\n    ${guard}`,
      );
      result.modResults.contents = source.replace(
        "super.onCreate()",
        `super.onCreate()\n    ${guard}`,
      );
    }
    return result;
  });
};
