const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const xcode = require("xcode");
const {
  configureWatchTarget,
  configureWatchWidgets,
  writeWatchSources,
  writeWatchScheme,
  appGroupFor,
} = require("./with-watch-companion");

function projectFixture({ dependencySections = true } = {}) {
  const project = xcode.project("fixture.pbxproj");
  const sections = {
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
  };
  // The Expo template ships without these; xcode's addTargetDependency is a
  // silent no-op in that state. Keep both shapes available to test that path.
  if (dependencySections) {
    sections.PBXContainerItemProxy = {};
    sections.PBXTargetDependency = {};
  }
  project.hash = {
    project: {
      archiveVersion: 1,
      classes: {},
      objectVersion: 54,
      objects: sections,
      rootObject: "A00000000000000000000002",
    },
  };
  project.addTarget("Amble", "application", "Amble", "net.lyrestudio.lyre.debug");
  return project;
}
const options = {
  bundleIdentifier: "net.lyrestudio.lyre.debug",
  version: "0.1.8",
  buildNumber: "57",
};
const configs = (project, target) => {
  const listId = project.pbxNativeTargetSection()[target].buildConfigurationList;
  const list = project.pbxXCConfigurationList()[listId];
  return list.buildConfigurations.map(
    ({ value }) => project.pbxXCBuildConfigurationSection()[value].buildSettings,
  );
};

test("creates one native watch application and embeds its exact product in the iPhone app", () => {
  const project = projectFixture();
  const watch = configureWatchTarget(project, options);
  assert.equal(configureWatchTarget(project, options), watch);
  assert.equal(
    Object.keys(project.pbxNativeTargetSection()).filter((id) => !id.endsWith("_comment")).length,
    2,
  );
  const phases = project.hash.project.objects.PBXCopyFilesBuildPhase;
  const embed = Object.values(phases).filter((value) => typeof value === "object");
  assert.equal(embed.length, 1);
  assert.equal(embed[0].dstPath, '"$(CONTENTS_FOLDER_PATH)/Watch"');
  assert.equal(embed[0].files.length, 1);
  const file = project.pbxBuildFileSection()[embed[0].files[0].value];
  assert.equal(file.fileRef, project.pbxNativeTargetSection()[watch].productReference);
  for (const settings of configs(project, watch)) {
    assert.equal(settings.SDKROOT, "watchos");
    assert.equal(settings.TARGETED_DEVICE_FAMILY, "4");
    assert.equal(
      settings.INFOPLIST_KEY_WKCompanionAppBundleIdentifier,
      '"net.lyrestudio.lyre.debug"',
    );
    assert.equal(settings.INFOPLIST_KEY_WKRunsIndependentlyOfCompanionApp, "NO");
    assert.equal(settings.INFOPLIST_FILE, undefined);
    assert.match(settings.INFOPLIST_KEY_NSMicrophoneUsageDescription, /voice note/);
  }
  const watchTarget = project.pbxNativeTargetSection()[watch];
  const watchSources = watchTarget.buildPhases
    .map(({ value }) => project.hash.project.objects.PBXSourcesBuildPhase[value])
    .find(Boolean);
  assert.equal(watchSources.files.length, 24);
  // App Review 2.5.4: no background mode, push entitlement or VoIP capability by default.
  const projectText = project.writeSync();
  assert.doesNotMatch(projectText, /UIBackgroundModes|aps-environment|voip/i);
});

test("keeps Debug/production identities separate and updates versions without duplicating targets", () => {
  const project = projectFixture();
  const watch = configureWatchTarget(project, options);
  configureWatchTarget(project, {
    ...options,
    bundleIdentifier: "net.lyrestudio.lyre",
    version: "0.1.9",
    buildNumber: "58",
  });
  for (const settings of configs(project, watch)) {
    assert.equal(settings.PRODUCT_BUNDLE_IDENTIFIER, '"net.lyrestudio.lyre.watchkitapp"');
    assert.equal(settings.MARKETING_VERSION, '"0.1.9"');
    assert.equal(settings.CURRENT_PROJECT_VERSION, '"58"');
  }
  assert.throws(
    () => configureWatchTarget(project, { ...options, bundleIdentifier: 'bad"value' }),
    /WATCH_BUILD_CONFIGURATION/,
  );
});

test("keeps its own privacy manifest when another extension already references that file name", () => {
  const project = projectFixture();
  // The share extension adds a PrivacyInfo.xcprivacy to the project before the watch app does.
  project.addFile("PrivacyInfo.xcprivacy", project.getFirstProject().firstProject.mainGroup);
  const watch = configureWatchTarget(project, options);
  const references = Object.values(project.pbxFileReferenceSection()).filter(
    (entry) => entry && String(entry.path).replaceAll('"', "") === "PrivacyInfo.xcprivacy",
  );
  assert.equal(references.length >= 2, true);
  const phase = project.pbxResourcesBuildPhaseObj(watch);
  assert.equal(
    phase.files.some((entry) => entry.comment.startsWith("PrivacyInfo.xcprivacy")),
    true,
  );
});

test("refuses to replace a pre-existing target it does not own", () => {
  const project = projectFixture();
  project.addTarget("AmbleWatch", "application", "AmbleWatch", "other.identifier");
  assert.throws(() => configureWatchTarget(project, options), /unmanaged AmbleWatch/);
});

test("generated sources, resources and Xcode project survive a write/parse round trip", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "amble-watch-plugin-"));
  try {
    writeWatchSources(directory, path.resolve(__dirname, ".."));
    for (const source of [
      "AmbleWatchApp.swift",
      "WatchAppDelegate.swift",
      "WatchClient.swift",
      "WatchModels.swift",
      "WatchGlance.swift",
      "WatchTheme.swift",
      "WatchMarkdown.swift",
      "WatchMarkdownView.swift",
      "WatchIntents.swift",
      "WatchOpenIntent.swift",
      "WatchVoiceRecorder.swift",
      "WatchSpeaker.swift",
      "WatchAudioSession.swift",
      "WatchProblemLog.swift",
      "WatchJobStarts.swift",
      "WatchCallMemoryAccess.swift",
      "BotsView.swift",
      "BotView.swift",
      "RequestsView.swift",
      "RequestDetailView.swift",
      "BotPictures.swift",
      "QuickAsksView.swift",
      "RoutineView.swift",
      "CallView.swift",
      "PrivacyInfo.xcprivacy",
      "AmbleWatchAssets.xcassets/AppIcon.appiconset/icon.png",
    ])
      assert.ok(fs.statSync(path.join(directory, "AmbleWatch", source)).size > 0);
    const project = projectFixture();
    const watch = configureWatchTarget(project, { ...options, appGroup: true });
    const widgets = configureWatchWidgets(project, watch, { ...options, appGroup: true });
    const pbxPath = path.join(directory, "project.pbxproj");
    fs.writeFileSync(pbxPath, project.writeSync());
    const parsed = xcode.project(pbxPath);
    parsed.parseSync();
    assert.equal(
      Object.keys(parsed.pbxNativeTargetSection()).filter((id) => !id.endsWith("_comment")).length,
      3,
    );
    // The watch app and the widget each ship their own privacy manifest.
    for (const target of [watch, widgets])
      assert.ok(
        parsed
          .pbxResourcesBuildPhaseObj(target)
          .files.some(
            ({ value }) =>
              parsed.pbxBuildFileSection()[`${value}_comment`] ===
              "PrivacyInfo.xcprivacy in Resources",
          ),
        "the target bundles a privacy manifest",
      );
  } finally {
    assert.equal(path.dirname(fs.realpathSync(directory)), fs.realpathSync(os.tmpdir()));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("shares the exact watch runnable for preview and preserves a customized scheme", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "amble-watch-scheme-"));
  try {
    const projectFile = path.join(directory, "Amble.xcodeproj", "project.pbxproj");
    const targetId = "A".repeat(24);
    writeWatchScheme(projectFile, targetId);
    const file = path.join(
      directory,
      "Amble.xcodeproj",
      "xcshareddata",
      "xcschemes",
      "AmbleWatch.xcscheme",
    );
    const scheme = fs.readFileSync(file, "utf8");
    assert.match(scheme, /LaunchAction buildConfiguration="Debug"/);
    assert.match(scheme, /BuildableProductRunnable runnableDebuggingMode="0"/);
    assert.ok(scheme.includes(`BlueprintIdentifier="${targetId}"`));
    assert.ok(scheme.includes('ReferencedContainer="container:Amble.xcodeproj"'));
    writeWatchScheme(projectFile, targetId);
    assert.equal(fs.readFileSync(file, "utf8"), scheme);
    fs.writeFileSync(file, "custom scheme");
    writeWatchScheme(projectFile, targetId);
    assert.equal(fs.readFileSync(file, "utf8"), "custom scheme");
  } finally {
    assert.equal(path.dirname(fs.realpathSync(directory)), fs.realpathSync(os.tmpdir()));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("adds a widget extension that only the watch app embeds and depends on", () => {
  const project = projectFixture();
  const watch = configureWatchTarget(project, options);
  const iphone = project.getFirstTarget().uuid;
  const dependenciesBefore = project.pbxNativeTargetSection()[iphone].dependencies.length;
  const widgets = configureWatchWidgets(project, watch, options);
  const targets = project.pbxNativeTargetSection();
  assert.equal(targets[widgets].productType, '"com.apple.product-type.app-extension"');
  assert.equal(
    project.pbxFileReferenceSection()[targets[widgets].productReference].path,
    '"AmbleWatchWidgets.appex"',
  );
  // The iPhone app gains no dependency on the widget extension.
  assert.equal(targets[iphone].dependencies.length, dependenciesBefore);
  assert.ok(targets[watch].dependencies.length >= 1);
  const phases = targets[watch].buildPhases.map(
    ({ value }) => project.hash.project.objects.PBXCopyFilesBuildPhase[value],
  );
  const embed = phases.find((phase) => phase?.name === '"Embed Foundation Extensions"');
  assert.ok(embed, "watch app embeds the extension");
  assert.equal(embed.dstSubfolderSpec, 13);
  assert.equal(embed.files.length, 1);
  const widgetSettings = project.pbxXCConfigurationList()[targets[widgets].buildConfigurationList];
  for (const { value } of widgetSettings.buildConfigurations) {
    const settings = project.pbxXCBuildConfigurationSection()[value].buildSettings;
    assert.equal(
      settings.PRODUCT_BUNDLE_IDENTIFIER,
      `"${options.bundleIdentifier}.watchkitapp.widgets"`,
    );
    assert.equal(settings.SDKROOT, "watchos");
    assert.equal(settings.IPHONEOS_DEPLOYMENT_TARGET, undefined);
  }
  // The widget compiles the shared intent too; a missing build file leaves OpenAmbleIntent undefined.
  const compiled = project
    .pbxSourcesBuildPhaseObj(widgets)
    .files.map(({ value }) => project.pbxBuildFileSection()[`${value}_comment`]);
  assert.deepEqual(compiled.sort(), [
    "AmbleWatchWidgets.swift in Sources",
    "WatchGlance.swift in Sources",
    "WatchOpenIntent.swift in Sources",
  ]);
  // The widget carries its own privacy manifest.
  const resources = project
    .pbxResourcesBuildPhaseObj(widgets)
    .files.map(({ value }) => project.pbxBuildFileSection()[`${value}_comment`]);
  assert.deepEqual(resources, ["PrivacyInfo.xcprivacy in Resources"]);
  // Re-running updates instead of duplicating.
  assert.equal(configureWatchWidgets(project, watch, options), widgets);
  assert.equal(
    Object.values(project.pbxNativeTargetSection()).filter(
      (value) => typeof value === "object" && value.name === '"AmbleWatchWidgets"',
    ).length,
    1,
  );
});

test("adds the phone→watch and watch→widget dependencies when the template has none", () => {
  // The Expo template ships without PBXTargetDependency/PBXContainerItemProxy, and
  // xcode's addTargetDependency silently ignores the call in that state.
  const project = projectFixture({ dependencySections: false });
  assert.equal(project.hash.project.objects.PBXTargetDependency, undefined);
  const watch = configureWatchTarget(project, options);
  const iphone = project.getFirstTarget().uuid;
  const widgets = configureWatchWidgets(project, watch, options);
  const dependencies = (target) =>
    (project.pbxNativeTargetSection()[target].dependencies ?? []).map(
      ({ value }) => project.hash.project.objects.PBXTargetDependency[value].target,
    );
  assert.deepEqual(dependencies(iphone), [watch]);
  assert.deepEqual(dependencies(watch), [widgets]);
  // Re-running keeps one edge per dependency instead of duplicating.
  configureWatchTarget(project, options);
  configureWatchWidgets(project, watch, options);
  assert.deepEqual(dependencies(iphone), [watch]);
  assert.deepEqual(dependencies(watch), [widgets]);
});

test("writes the widget sources, shared intent and extension Info.plist", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "amble-watch-widgets-"));
  try {
    writeWatchSources(directory, path.resolve(__dirname, ".."));
    for (const file of [
      "AmbleWatchWidgets.swift",
      "WatchOpenIntent.swift",
      "WatchGlance.swift",
      "Info.plist",
      "PrivacyInfo.xcprivacy",
    ])
      assert.ok(fs.statSync(path.join(directory, "AmbleWatchWidgets", file)).size > 0);
    assert.match(
      fs.readFileSync(path.join(directory, "AmbleWatchWidgets", "Info.plist"), "utf8"),
      /com\.apple\.widgetkit-extension/,
    );
    // The Siri shortcuts provider belongs to the app only.
    assert.equal(
      fs.existsSync(path.join(directory, "AmbleWatchWidgets", "WatchIntents.swift")),
      false,
    );
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("refuses to replace an unmanaged widget target", () => {
  const project = projectFixture();
  const watch = configureWatchTarget(project, options);
  project.addTarget("AmbleWatchWidgets", "application", "AmbleWatchWidgets", "x.y");
  assert.throws(
    () => configureWatchWidgets(project, watch, options),
    /unmanaged AmbleWatchWidgets/,
  );
});

test("shares an app group between the watch app and widget only when asked", () => {
  const group = appGroupFor(options.bundleIdentifier);
  assert.equal(group, "group.net.lyrestudio.lyre.debug.watchkitapp");
  for (const appGroup of [false, true]) {
    const project = projectFixture();
    const watch = configureWatchTarget(project, { ...options, appGroup });
    const widgets = configureWatchWidgets(project, watch, { ...options, appGroup });
    for (const [target, file] of [
      [watch, '"AmbleWatch/AmbleWatch.entitlements"'],
      [widgets, '"AmbleWatchWidgets/AmbleWatchWidgets.entitlements"'],
    ])
      for (const settings of configs(project, target))
        assert.equal(settings.CODE_SIGN_ENTITLEMENTS, appGroup ? file : undefined);
    // The iPhone app target is left alone.
    for (const settings of configs(project, project.getFirstTarget().uuid))
      assert.equal(settings.CODE_SIGN_ENTITLEMENTS, undefined);
  }
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "amble-watch-group-"));
  try {
    const appRoot = path.resolve(__dirname, "..");
    const files = [
      path.join(directory, "AmbleWatch", "AmbleWatch.entitlements"),
      path.join(directory, "AmbleWatchWidgets", "AmbleWatchWidgets.entitlements"),
    ];
    writeWatchSources(directory, appRoot, { appGroup: group });
    for (const file of files) {
      const entitlements = fs.readFileSync(file, "utf8");
      assert.ok(entitlements.includes(`<string>${group}</string>`));
      // Nothing else is requested: no push, no background or VoIP entitlement.
      assert.equal(entitlements.match(/<key>/g).length, 1);
    }
    // The release step expects the files at these paths, whether or not a target uses them.
    const ruby = fs.readFileSync(
      path.resolve(appRoot, "..", "..", "..", "config", "apple", "configure-ios.rb"),
      "utf8",
    );
    assert.ok(ruby.includes('"#{item.name}/#{item.name}.entitlements"'));
    assert.ok(ruby.includes("'watch-app-group'"));
    // Without a group identifier nothing is left behind.
    writeWatchSources(directory, appRoot);
    for (const file of files) assert.equal(fs.existsSync(file), false);
    assert.throws(
      () => writeWatchSources(directory, appRoot, { appGroup: "group.bad<value" }),
      /WATCH_BUILD_CONFIGURATION/,
    );
  } finally {
    assert.equal(path.dirname(fs.realpathSync(directory)), fs.realpathSync(os.tmpdir()));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("matches the Swift app group name to the one the build declares", () => {
  const swift = fs.readFileSync(
    path.resolve(__dirname, "..", "watchos", "WatchGlance.swift"),
    "utf8",
  );
  assert.ok(swift.includes('return "group.\\(base)"'));
  assert.ok(swift.includes('guard base.hasSuffix(".watchkitapp")'));
});

const watchSwiftFiles = () => {
  const watchos = path.resolve(__dirname, "..", "watchos");
  return [watchos, path.join(watchos, "widgets")].flatMap((directory) =>
    fs
      .readdirSync(directory)
      .filter((name) => name.endsWith(".swift"))
      .map((name) => ({ name, text: fs.readFileSync(path.join(directory, name), "utf8") })),
  );
};

test("lists every watch Swift file in the generated targets", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "amble-watch-files-"));
  try {
    writeWatchSources(directory, path.resolve(__dirname, ".."));
    for (const { name } of watchSwiftFiles().filter((file) => file.name !== "Package.swift"))
      assert.ok(
        ["AmbleWatch", "AmbleWatchWidgets"].some((target) =>
          fs.existsSync(path.join(directory, target, name)),
        ),
        `${name} is not part of a watch target`,
      );
  } finally {
    assert.equal(path.dirname(fs.realpathSync(directory)), fs.realpathSync(os.tmpdir()));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("never converts a time to a 32-bit Int in watch Swift", () => {
  // Int is 32 bits on arm64_32 watches. A millisecond timestamp, or a NaN or infinite
  // duration, traps there. Times go through watchMilliseconds and watchDurationText.
  const helper = /^\s*(return Int\(min\(max\(seconds \* 1000|let whole = Int\(min\(max\(seconds)/;
  const unsafe =
    /\b(U?Int|U?Int32)\([^)\n]*(\* ?1000|timeInterval|duration|elapsed|Date\(|updatedAt|expiresAt|startedAt)/i;
  const found = [];
  for (const { name, text } of watchSwiftFiles())
    text.split("\n").forEach((line, index) => {
      if (unsafe.test(line) && !helper.test(line))
        found.push(`${name}:${index + 1} ${line.trim()}`);
    });
  assert.deepEqual(found, []);
  // The scan sees the patterns that crashed or could crash before.
  for (const line of [
    "problem(durationMs: Int(duration * 1000))",
    "let at = Int(at.timeIntervalSince1970 * 1000)",
    "let seconds = max(1, Int(duration.rounded()))",
  ])
    assert.match(line, unsafe);
});

test("sends a note only from an explicit action, never from ending a call", () => {
  const client = fs.readFileSync(
    path.resolve(__dirname, "..", "watchos", "WatchClient.swift"),
    "utf8",
  );
  const start = client.indexOf("func endCall()");
  const end = client.indexOf("func dismissEndedCall()", start);
  assert.ok(start > 0 && end > start);
  assert.doesNotMatch(client.slice(start, end), /\bsend\(|queueSend\(/);
});

test("records and speaks through one headset-capable watch audio session", () => {
  const read = (name) => fs.readFileSync(path.resolve(__dirname, "..", "watchos", name), "utf8");
  assert.match(read("WatchAudioSession.swift"), /allowBluetoothHFP/);
  for (const name of ["WatchVoiceRecorder.swift", "WatchSpeaker.swift"]) {
    assert.match(read(name), /setWatchVoiceCategory\(fallback:/);
    // A second category choice would move one direction back to the watch's own hardware.
    assert.doesNotMatch(read(name), /\.setCategory\(/);
  }
});

test("keeps the word Apple out of every watch App Intent and App Shortcut string", () => {
  // App Store Connect rejects a binary whose App Intent description names Apple
  // (ITMS-90626). Scan every string Apple renders or indexes: intent descriptions,
  // titles, short titles, phrases, parameter titles and enum display names, plus any
  // watch localisation that overrides one of them.
  const watchos = path.resolve(__dirname, "..", "watchos");
  const metadata =
    /IntentDescription\(|LocalizedStringResource|shortTitle:|phrases:|@Parameter\(title:|TypeDisplayRepresentation|caseDisplayRepresentations/;
  const entries = [];
  for (const file of ["WatchIntents.swift", "WatchOpenIntent.swift"]) {
    for (const line of fs.readFileSync(path.join(watchos, file), "utf8").split("\n")) {
      if (metadata.test(line)) entries.push(`${file}: ${line.trim()}`);
    }
  }
  for (const file of fs
    .readdirSync(watchos)
    .filter((name) => /\.(strings|xcstrings)$/.test(name))) {
    entries.push(`${file}: ${fs.readFileSync(path.join(watchos, file), "utf8")}`);
  }
  assert.ok(entries.length >= 6, "the intent metadata scan found the declarations");
  for (const entry of entries) {
    // App Store Connect has also refused a device name in these strings.
    assert.doesNotMatch(
      entry.slice(entry.indexOf(":") + 1),
      /apple|iphone|ipad|\bmac\b/i,
      `App Intent string names Apple or a device: ${entry}`,
    );
  }
});

test("keeps the largest voice message inside the iPhone's message limit", () => {
  const read = (...parts) => fs.readFileSync(path.join(__dirname, "..", ...parts), "utf8");
  const number = (text, pattern) => Number(pattern.exec(text)[1].replaceAll("_", ""));
  const largest = number(
    read("watchos", "WatchClient.swift"),
    /WatchVoiceRecorder\.chunkBytes, ([\d_]+)\)/,
  );
  const limit = number(
    read("modules", "amble-watch-companion", "ios", "AmbleWatchCompanionModule.swift"),
    /request\.utf8\.count <= ([\d_]+)/,
  );
  // Without this option Swift writes "/" as two bytes, and quiet audio is mostly "/".
  assert.match(read("watchos", "WatchClient.swift"), /options: \[\.withoutEscapingSlashes\]/);
  const audio = Buffer.alloc(largest, 0xff).toString("base64");
  const message = JSON.stringify({
    version: 1,
    action: "voiceChunk",
    sessionId: "00000000-0000-4000-8000-000000000000",
    voiceId: "00000000-0000-4000-8000-000000000000",
    seq: 149,
    audio,
  });
  assert.ok(message.length <= limit);
  const escaped = message.replaceAll("/", String.raw`\/`);
  assert.ok(escaped.length > limit);
});
