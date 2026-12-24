const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const xcode = require("xcode");
const {
  TARGET,
  ANDROID_RECEIVER,
  applyAndroidReceiver,
  configureExtensionTarget,
  withEasAppExtension,
  writeAndroidSources,
  writeExtensionSources,
} = require("./with-widgets");

const appRoot = path.join(__dirname, "..");
const options = {
  bundleIdentifier: "net.lyrestudio.lyre.debug",
  version: "0.2.6",
  buildNumber: "9",
};

function projectFixture() {
  const project = xcode.project("fixture.pbxproj");
  project.hash = {
    project: {
      archiveVersion: 1,
      classes: {},
      objectVersion: 54,
      objects: {
        PBXBuildFile: {},
        PBXFileReference: {},
        PBXNativeTarget: {},
        PBXGroup: {
          A00000000000000000000001: { isa: "PBXGroup", children: [], sourceTree: '"<group>"' },
        },
        PBXProject: {
          A00000000000000000000002: {
            isa: "PBXProject",
            mainGroup: "A00000000000000000000001",
            targets: [],
            attributes: {},
          },
        },
        XCConfigurationList: {},
        XCBuildConfiguration: {},
      },
      rootObject: "A00000000000000000000002",
    },
  };
  project.addTarget("Amble", "application", "Amble", options.bundleIdentifier);
  return project;
}

const configs = (project, target) => {
  const list =
    project.pbxXCConfigurationList()[
      project.pbxNativeTargetSection()[target].buildConfigurationList
    ];
  return list.buildConfigurations.map(
    ({ value }) => project.pbxXCBuildConfigurationSection()[value].buildSettings,
  );
};

test("adds one widget extension, built once however often prebuild runs", () => {
  const project = projectFixture();
  const target = configureExtensionTarget(project, options);
  assert.equal(configureExtensionTarget(project, options), target);
  const names = Object.values(project.pbxNativeTargetSection())
    .map((entry) => entry.name)
    .filter(Boolean);
  assert.equal(names.filter((name) => name.replaceAll('"', "") === TARGET).length, 1);
  for (const settings of configs(project, target)) {
    assert.equal(settings.PRODUCT_BUNDLE_IDENTIFIER, '"net.lyrestudio.lyre.debug.widgets"');
    assert.equal(settings.IPHONEOS_DEPLOYMENT_TARGET, "17.0");
    assert.equal(settings.CODE_SIGN_ENTITLEMENTS, '"AmbleWidgets/AmbleWidgets.entitlements"');
  }
});

test("lists the extension for EAS beside any other extension", () => {
  const config = withEasAppExtension({
    ios: { bundleIdentifier: options.bundleIdentifier },
    extra: {
      eas: { build: { experimental: { ios: { appExtensions: [{ targetName: "Other" }] } } } },
    },
  });
  assert.deepEqual(
    config.extra.eas.build.experimental.ios.appExtensions.map((entry) => entry.targetName),
    ["Other", TARGET],
  );
  assert.deepEqual(config.extra.eas.build.experimental.ios.appExtensions[1].entitlements, {
    "com.apple.security.application-groups": ["group.net.lyrestudio.lyre.debug"],
  });
});

test("writes the extension sources with every language compiled in", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "amble-widgets-ios-"));
  writeExtensionSources(root, appRoot, options.bundleIdentifier);
  const strings = fs.readFileSync(path.join(root, TARGET, "WidgetStrings.swift"), "utf8");
  assert.match(strings, /"zh-CN": \["newChat": /);
  assert.match(strings, /"planLimits": "Plan limits"/);
  assert.match(strings, /static var newChat: String/);
  assert.match(strings, /static var planLimits: String/);
  assert.ok(fs.existsSync(path.join(root, TARGET, "AmbleReplyAttributes.swift")));
  assert.ok(fs.existsSync(path.join(root, TARGET, "PlanLimitsWidget.swift")));
  const entitlements = fs.readFileSync(
    path.join(root, TARGET, "AmbleWidgets.entitlements"),
    "utf8",
  );
  assert.match(entitlements, /group\.net\.lyrestudio\.amble\.debug/);
  fs.rmSync(root, { recursive: true, force: true });
});

test("declares the Android widget once and writes its resources", () => {
  const manifest = { manifest: { application: [{}] } };
  applyAndroidReceiver(applyAndroidReceiver(manifest));
  assert.deepEqual(
    manifest.manifest.application[0].receiver.map((entry) => entry.$["android:name"]),
    [ANDROID_RECEIVER],
  );
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "amble-widgets-android-"));
  writeAndroidSources(root, appRoot, "net.lyrestudio.lyre.debug");
  const read = (file) => fs.readFileSync(path.join(root, "app/src/main", file), "utf8");
  assert.match(
    read("java/org/amble/widgets/AmbleHomeWidget.kt"),
    /import net\.lyrestudio\.amble\.debug\.R\n/,
  );
  assert.match(read("res/values-fr/amble_widget_strings.xml"), /Démarrez un chat/);
  assert.match(read("res/values-pt-rBR/amble_widget_strings.xml"), /Nova conversa/);
  assert.match(read("res/layout/amble_widget.xml"), /@\+id\/amble_widget_bots/);
  fs.rmSync(root, { recursive: true, force: true });
});
