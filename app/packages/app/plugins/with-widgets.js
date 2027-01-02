const fs = require("node:fs");
const path = require("node:path");
const {
  withAndroidManifest,
  withDangerousMod,
  withEntitlementsPlist,
  withInfoPlist,
  withXcodeProject,
} = require("expo/config-plugins");

const TARGET = "AmbleWidgets";
const IOS_DEPLOYMENT_TARGET = "17.0";
const ANDROID_RECEIVER = "org.amble.widgets.AmbleHomeWidget";
const APP_GROUPS = "com.apple.security.application-groups";
const SWIFT_SOURCES = [
  "AmbleWidgets.swift",
  "ReplyLiveActivity.swift",
  "PlanLimitsWidget.swift",
  "NeedsYouWidget.swift",
  "AmbleReplyAttributes.swift",
  "WidgetStrings.swift",
];
// The App Group already registered for the share extension and Watch (Apple Developer, 2026-12-03).
const appGroupFor = (bundleIdentifier) => `group.${bundleIdentifier}`;
const ANDROID_LOCALE_FOLDERS = { "pt-BR": "pt-rBR", "zh-CN": "zh-rCN" };
const unquote = (value) => String(value ?? "").replace(/^"|"$/g, "");
const extensionBundleFor = (bundleIdentifier) => `${bundleIdentifier}.widgets`;
const readStrings = (appRoot) =>
  JSON.parse(fs.readFileSync(path.join(appRoot, "widgets", "strings.json"), "utf8"));

function requireIdentifier(identifier) {
  if (!/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/.test(identifier ?? ""))
    throw new Error("WIDGETS_CONFIGURATION: An application identifier is required.");
  return identifier;
}

/** The extension has no string catalog; the words are compiled in and picked by language. */
function swiftStrings(strings) {
  const keys = Object.keys(strings.en);
  const literal = (text) => JSON.stringify(text);
  const tables = Object.entries(strings)
    .map(
      ([locale, table]) =>
        `    ${literal(locale)}: [${keys.map((key) => `${literal(key)}: ${literal(table[key] ?? strings.en[key])}`).join(", ")}],`,
    )
    .join("\n");
  const accessors = keys
    .map((key) => `  static var ${key}: String { text(${literal(key)}) }`)
    .join("\n");
  return `// Generated from widgets/strings.json by plugins/with-widgets.js.
import Foundation

enum WidgetStrings {
  private static let tables: [String: [String: String]] = [
${tables}
  ]

  private static func text(_ key: String) -> String {
    let language = Locale.preferredLanguages.first ?? "en"
    let code = String(language.prefix(2))
    let locale = tables.keys.first { $0.hasPrefix(code) } ?? "en"
    return tables[locale]?[key] ?? ""
  }

${accessors}
}
`;
}

function extensionInfoPlist() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>$(DEVELOPMENT_LANGUAGE)</string>
  <key>CFBundleDisplayName</key><string>Amble</string>
  <key>CFBundleExecutable</key><string>$(EXECUTABLE_NAME)</string>
  <key>CFBundleIdentifier</key><string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleName</key><string>$(PRODUCT_NAME)</string>
  <key>CFBundlePackageType</key><string>XPC!</string>
  <key>CFBundleShortVersionString</key><string>$(MARKETING_VERSION)</string>
  <key>CFBundleVersion</key><string>$(CURRENT_PROJECT_VERSION)</string>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionPointIdentifier</key><string>com.apple.widgetkit-extension</string>
  </dict>
</dict>
</plist>
`;
}

function extensionEntitlements(bundleIdentifier) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>${APP_GROUPS}</key>
\t<array>
\t\t<string>${appGroupFor(bundleIdentifier)}</string>
\t</array>
</dict>
</plist>
`;
}

function writeExtensionSources(iosRoot, appRoot, bundleIdentifier) {
  const destination = path.join(iosRoot, TARGET);
  fs.mkdirSync(destination, { recursive: true });
  for (const file of [
    "AmbleWidgets.swift",
    "ReplyLiveActivity.swift",
    "PlanLimitsWidget.swift",
    "NeedsYouWidget.swift",
  ])
    fs.copyFileSync(path.join(appRoot, "widgets", "ios", file), path.join(destination, file));
  fs.copyFileSync(
    path.join(appRoot, "modules", "amble-live-reply", "ios", "AmbleReplyAttributes.swift"),
    path.join(destination, "AmbleReplyAttributes.swift"),
  );
  fs.writeFileSync(
    path.join(destination, "WidgetStrings.swift"),
    swiftStrings(readStrings(appRoot)),
  );
  fs.writeFileSync(path.join(destination, "Info.plist"), extensionInfoPlist());
  if (bundleIdentifier)
    fs.writeFileSync(
      path.join(destination, `${TARGET}.entitlements`),
      extensionEntitlements(bundleIdentifier),
    );
}

function configsOf(project, nativeTarget) {
  const list = project.pbxXCConfigurationList()[nativeTarget.buildConfigurationList];
  return list.buildConfigurations.map(({ value, comment }) => ({
    comment,
    settings: project.pbxXCBuildConfigurationSection()[value].buildSettings,
  }));
}

/** Adds (or updates) the widget extension, embedded in the app and built before it. */
function configureExtensionTarget(project, { bundleIdentifier, version, buildNumber }) {
  requireIdentifier(bundleIdentifier);
  const objects = project.hash.project.objects;
  // xcode's addTargetDependency silently does nothing without these sections.
  objects.PBXTargetDependency ??= {};
  objects.PBXContainerItemProxy ??= {};
  let target = Object.entries(project.pbxNativeTargetSection()).find(
    ([id, value]) => !id.endsWith("_comment") && unquote(value.name) === TARGET,
  );
  if (target) {
    if (
      !configsOf(project, target[1]).every(
        ({ settings }) => settings.AMBLE_WIDGETS_TARGET === "YES",
      )
    )
      throw new Error(
        "WIDGETS_CONFIGURATION: Refusing to replace an unmanaged AmbleWidgets target.",
      );
  } else {
    const created = project.addTarget(
      TARGET,
      "app_extension",
      TARGET,
      extensionBundleFor(bundleIdentifier),
    );
    target = [created.uuid, created.pbxNativeTarget];
    project.addBuildPhase([], "PBXSourcesBuildPhase", "Sources", created.uuid);
    project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", created.uuid);
    project.addBuildPhase([], "PBXFrameworksBuildPhase", "Frameworks", created.uuid);
    const group = project.addPbxGroup([], TARGET, TARGET);
    project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup);
    for (const source of SWIFT_SOURCES)
      project.addSourceFile(source, { target: created.uuid }, group.uuid);
    project.addFile("Info.plist", group.uuid);
    project.addFile(`${TARGET}.entitlements`, group.uuid);
  }
  const parent = configsOf(project, project.getFirstTarget().firstTarget);
  for (const { comment, settings } of configsOf(project, target[1])) {
    const parentSettings = (parent.find((entry) => entry.comment === comment) ?? parent[0])
      .settings;
    Object.assign(settings, {
      AMBLE_WIDGETS_TARGET: "YES",
      PRODUCT_BUNDLE_IDENTIFIER: `"${extensionBundleFor(bundleIdentifier)}"`,
      PRODUCT_NAME: `"${TARGET}"`,
      PRODUCT_MODULE_NAME: TARGET,
      INFOPLIST_FILE: `"${TARGET}/Info.plist"`,
      CODE_SIGN_ENTITLEMENTS: `"${TARGET}/${TARGET}.entitlements"`,
      CODE_SIGN_STYLE: "Automatic",
      IPHONEOS_DEPLOYMENT_TARGET: IOS_DEPLOYMENT_TARGET,
      TARGETED_DEVICE_FAMILY: '"1,2"',
      SDKROOT: "iphoneos",
      SWIFT_VERSION: "5.0",
      MARKETING_VERSION: `"${version}"`,
      CURRENT_PROJECT_VERSION: `"${buildNumber}"`,
      SKIP_INSTALL: "YES",
      APPLICATION_EXTENSION_API_ONLY: "YES",
      LD_RUNPATH_SEARCH_PATHS:
        '"$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"',
      ...(parentSettings.DEVELOPMENT_TEAM
        ? { DEVELOPMENT_TEAM: parentSettings.DEVELOPMENT_TEAM }
        : {}),
    });
  }
  return target[0];
}

/** EAS signs the extension with its own profile when it is listed here. */
function withEasAppExtension(config) {
  const bundleIdentifier = requireIdentifier(config.ios?.bundleIdentifier);
  const extra = config.extra ?? {};
  const eas = extra.eas ?? {};
  const build = eas.build ?? {};
  const experimental = build.experimental ?? {};
  const ios = experimental.ios ?? {};
  const appExtensions = (ios.appExtensions ?? []).filter((entry) => entry.targetName !== TARGET);
  appExtensions.push({
    targetName: TARGET,
    bundleIdentifier: extensionBundleFor(bundleIdentifier),
    entitlements: {
      [APP_GROUPS]: [appGroupFor(bundleIdentifier)],
    },
  });
  return {
    ...config,
    extra: {
      ...extra,
      eas: {
        ...eas,
        build: { ...build, experimental: { ...experimental, ios: { ...ios, appExtensions } } },
      },
    },
  };
}

function applyAndroidReceiver(manifest) {
  const application = manifest.manifest.application?.[0];
  if (!application)
    throw new Error("WIDGETS_CONFIGURATION: The Android manifest has no application.");
  const receivers = (application.receiver ?? []).filter(
    (receiver) => receiver.$?.["android:name"] !== ANDROID_RECEIVER,
  );
  receivers.push({
    // Only the system's widget host sends APPWIDGET_UPDATE, which is a protected broadcast.
    $: { "android:name": ANDROID_RECEIVER, "android:exported": "false" },
    "intent-filter": [
      { action: [{ $: { "android:name": "android.appwidget.action.APPWIDGET_UPDATE" } }] },
    ],
    "meta-data": [
      {
        $: {
          "android:name": "android.appwidget.provider",
          "android:resource": "@xml/amble_widget_info",
        },
      },
    ],
  });
  application.receiver = receivers;
  return manifest;
}

const androidText = (text) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/(['"\\])/g, "\\$1");

function androidStrings(table) {
  return `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <string name="amble_widget_new_chat">${androidText(table.newChat)}</string>
  <string name="amble_widget_open">${androidText(table.open)}</string>
  <string name="amble_widget_bots">${androidText(table.bots)}</string>
  <string name="amble_widget_description">${androidText(table.description)}</string>
</resources>
`;
}

function androidColors(background, button, text, accent) {
  return `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <color name="amble_widget_background">${background}</color>
  <color name="amble_widget_button">${button}</color>
  <color name="amble_widget_text">${text}</color>
  <color name="amble_widget_accent">${accent}</color>
</resources>
`;
}

const androidShape = (color, radius) => `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android">
  <solid android:color="@color/${color}" />
  <corners android:radius="${radius}dp" />
</shape>
`;

function androidButton(id) {
  const background = id === "new_chat" ? "primary" : "button";
  const foreground = id === "new_chat" ? "#FFFFFF" : "@color/amble_widget_text";
  return `  <TextView
      android:id="@+id/amble_widget_${id}"
      android:layout_width="0dp"
      android:layout_height="match_parent"
      android:layout_margin="3dp"
      android:layout_weight="1"
      android:background="@drawable/amble_widget_${background}"
      android:fontFamily="sans-serif-medium"
      android:gravity="center"
      android:maxLines="2"
      android:padding="6dp"
      android:text="@string/amble_widget_${id}"
      android:textColor="${foreground}"
      android:textSize="13sp" />`;
}

const androidLayout = () => `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/amble_widget_background"
    android:orientation="horizontal"
    android:padding="6dp">
${["new_chat", "open", "bots"].map(androidButton).join("\n")}
</LinearLayout>
`;

const androidInfo = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:description="@string/amble_widget_description"
    android:initialLayout="@layout/amble_widget"
    android:minWidth="250dp"
    android:minHeight="60dp"
    android:targetCellWidth="4"
    android:targetCellHeight="1"
    android:resizeMode="horizontal|vertical"
    android:updatePeriodMillis="0"
    android:widgetCategory="home_screen" />
`;

function writeAndroidSources(androidRoot, appRoot, packageName) {
  requireIdentifier(packageName);
  const main = path.join(androidRoot, "app", "src", "main");
  const write = (relative, contents) => {
    const file = path.join(main, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, contents);
  };
  const source = fs.readFileSync(
    path.join(appRoot, "widgets", "android", "AmbleHomeWidget.kt"),
    "utf8",
  );
  write(
    "java/org/amble/widgets/AmbleHomeWidget.kt",
    source.replace("__APP_PACKAGE__", packageName),
  );
  for (const [locale, table] of Object.entries(readStrings(appRoot))) {
    const folder =
      locale === "en" ? "values" : `values-${ANDROID_LOCALE_FOLDERS[locale] ?? locale}`;
    write(`res/${folder}/amble_widget_strings.xml`, androidStrings(table));
  }
  // RemoteViews resolves these theme resources against the launcher.
  write(
    "res/values/amble_widget_colors.xml",
    androidColors("#FFFFFF", "#F4F4F5", "#1A1A1E", "#326B9E"),
  );
  write(
    "res/values-night/amble_widget_colors.xml",
    androidColors("#141618", "#24282C", "#F2F2F0", "#326B9E"),
  );
  write("res/drawable/amble_widget_background.xml", androidShape("amble_widget_background", 20));
  write("res/drawable/amble_widget_button.xml", androidShape("amble_widget_button", 12));
  write("res/drawable/amble_widget_primary.xml", androidShape("amble_widget_accent", 12));
  write("res/layout/amble_widget.xml", androidLayout());
  write("res/xml/amble_widget_info.xml", androidInfo);
}

function withAndroidWidget(config) {
  const next = withAndroidManifest(config, (mod) => {
    mod.modResults = applyAndroidReceiver(mod.modResults);
    return mod;
  });
  return withDangerousMod(next, [
    "android",
    (mod) => {
      writeAndroidSources(
        mod.modRequest.platformProjectRoot,
        mod.modRequest.projectRoot,
        mod.android?.package,
      );
      return mod;
    },
  ]);
}

function withIosWidgets(config) {
  let next = withEasAppExtension(config);
  next = withInfoPlist(next, (mod) => {
    mod.modResults.NSSupportsLiveActivities = true;
    return mod;
  });
  next = withEntitlementsPlist(next, (mod) => {
    const bundleIdentifier = mod.ios?.bundleIdentifier;
    if (!bundleIdentifier) return mod;
    const groups = Array.isArray(mod.modResults[APP_GROUPS]) ? mod.modResults[APP_GROUPS] : [];
    mod.modResults[APP_GROUPS] = [...new Set([...groups, appGroupFor(bundleIdentifier)])];
    return mod;
  });
  return withXcodeProject(next, (mod) => {
    writeExtensionSources(
      mod.modRequest.platformProjectRoot,
      mod.modRequest.projectRoot,
      mod.ios?.bundleIdentifier,
    );
    configureExtensionTarget(mod.modResults, {
      bundleIdentifier: mod.ios?.bundleIdentifier,
      version: mod.version ?? "1.0.0",
      buildNumber: mod.ios?.buildNumber ?? "1",
    });
    return mod;
  });
}

module.exports = function withWidgets(config) {
  const next = withAndroidWidget(config);
  // The iOS extension needs its own App ID and provisioning profile.
  return process.env.LYRE_WIDGETS === "1" ? withIosWidgets(next) : next;
};
module.exports.TARGET = TARGET;
module.exports.ANDROID_RECEIVER = ANDROID_RECEIVER;
module.exports.applyAndroidReceiver = applyAndroidReceiver;
module.exports.configureExtensionTarget = configureExtensionTarget;
module.exports.withEasAppExtension = withEasAppExtension;
module.exports.writeAndroidSources = writeAndroidSources;
module.exports.writeExtensionSources = writeExtensionSources;
