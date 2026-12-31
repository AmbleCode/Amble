const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const xcode = require("xcode");
const {
  configureBotCallSources,
  writeBotCallSources,
  applyCallKitInfo,
} = require("./with-bot-calls");

const appRoot = path.resolve(__dirname, "..");
const source = (name) => fs.readFileSync(path.join(appRoot, "ios-bot-calls", name), "utf8");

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
  const app = project.addTarget("Amble", "application", "Amble", "net.lyrestudio.lyre.debug");
  project.addBuildPhase([], "PBXSourcesBuildPhase", "Sources", app.uuid);
  return project;
}

test("adds the intent and one starter to the iPhone app target, once", () => {
  const project = projectFixture();
  configureBotCallSources(project);
  configureBotCallSources(project);
  const compiled = project
    .pbxSourcesBuildPhaseObj(project.getFirstTarget().uuid)
    .files.map(({ value }) => project.pbxBuildFileSection()[`${value}_comment`]);
  assert.deepEqual(compiled.sort(), [
    "AmbleBotCallStarter.swift in Sources",
    "AmbleCallBotIntent.swift in Sources",
    "AmbleFocusFilter.swift in Sources",
    "AmbleFocusWatch.m in Sources",
  ]);
});

test("copies the CallKit starter only for a CallKit build", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "amble-bot-calls-"));
  try {
    for (const callKit of [false, true]) {
      writeBotCallSources(directory, appRoot, { callKit });
      const starter = fs.readFileSync(
        path.join(directory, "AmbleBotCalls", "AmbleBotCallStarter.swift"),
        "utf8",
      );
      assert.equal(/import CallKit/.test(starter), callKit);
    }
  } finally {
    assert.equal(path.dirname(fs.realpathSync(directory)), fs.realpathSync(os.tmpdir()));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("declares background modes only for a CallKit build", () => {
  assert.deepEqual(applyCallKitInfo({}, { callKit: false }), {});
  assert.deepEqual(applyCallKitInfo({ UIBackgroundModes: ["fetch"] }, { callKit: true }), {
    UIBackgroundModes: ["fetch", "voip", "audio"],
    NSUserActivityTypes: ["INStartCallIntent"],
  });
});

test("is not part of a build unless asked for", () => {
  const { applyAmbleIdentity } = require("../amble-product.cjs");
  const withBotCalls = require("./with-bot-calls");
  const withCallPlatform = require("./with-call-platform");
  const withoutCarPlay = (plugins) =>
    plugins.filter((entry) => !(Array.isArray(entry) && entry[0] === withCallPlatform));
  const input = () => ({
    expo: {
      name: "Amble",
      plugins: ["expo-router"],
      ios: {},
      android: {},
      extra: {},
    },
  });
  const plain = applyAmbleIdentity(input(), {}).expo;
  assert.deepEqual(withoutCarPlay(plain.plugins), ["expo-router"]);
  assert.equal(plain.extra.ambleBotCallsEnabled, false);
  const siri = applyAmbleIdentity(input(), { LYRE_BOT_CALLS: "1" }).expo;
  assert.deepEqual(withoutCarPlay(siri.plugins).at(-1), [withBotCalls, { callKit: false }]);
  assert.equal(siri.extra.ambleBotCallsEnabled, true);
  const callKit = applyAmbleIdentity(input(), { LYRE_BOT_CALLS: "1", LYRE_BOT_CALLKIT: "1" }).expo;
  assert.deepEqual(withoutCarPlay(callKit.plugins).at(-1), [withBotCalls, { callKit: true }]);
  // CallKit alone does nothing.
  assert.deepEqual(
    withoutCarPlay(applyAmbleIdentity(input(), { LYRE_BOT_CALLKIT: "1" }).expo.plugins),
    ["expo-router"],
  );
  // The default build links no CallKit.
  assert.doesNotMatch(source("AmbleCallBotIntent.swift"), /import CallKit/);
  assert.doesNotMatch(
    source("plain/AmbleBotCallStarter.swift"),
    /CallKit\b.*import|import CallKit/,
  );
});

test("requires an unlocked phone, keeps CallKit off in China and never fakes mute", () => {
  const intent = source("AmbleCallBotIntent.swift");
  assert.match(
    intent,
    /authenticationPolicy: IntentAuthenticationPolicy = \.requiresAuthentication/,
  );
  assert.match(intent, /openAppWhenRun: Bool = true/);
  const callKit = source("callkit/AmbleBotCallStarter.swift");
  assert.match(callKit, /countryCode != "CHN"/);
  assert.match(callKit, /CXSetMutedCallAction\) \{[\s\S]*?action\.fail\(\)/);
});

test("keeps Apple and device names out of the intent and shortcut strings", () => {
  const intent = source("AmbleCallBotIntent.swift");
  const phrases = [
    ...(intent.match(/phrases:\s*\[([^\]]+)\]/)?.[1] ?? "").matchAll(/"([^"]+)"/g),
  ].map((match) => match[1]);
  assert.ok(phrases.some((phrase) => phrase.startsWith("Ask ")));
  for (const phrase of phrases) assert.ok(phrase.includes("\\(.applicationName)"), phrase);
  const strings = `${intent}\n${source("AmbleFocusFilter.swift")}`
    .split("\n")
    .filter((line) =>
      /IntentDescription\(|LocalizedStringResource|shortTitle:|phrases:|requestValueDialog|TypeDisplayRepresentation|Summary\(/.test(
        line,
      ),
    );
  assert.ok(strings.length >= 5);
  for (const line of [...strings, ...phrases])
    assert.doesNotMatch(line, /apple|iphone|ipad|\bmac\b|\bwatch\b/i, line);
});

test("the intent refuses on a Mac, where an agent with computer use could run the shortcut", () => {
  const intent = source("AmbleCallBotIntent.swift");
  const perform = intent.slice(intent.indexOf("func perform()"));
  const refusal = perform.indexOf("ProcessInfo.processInfo.isiOSAppOnMac");
  assert.ok(refusal >= 0, "perform() checks for a Mac");
  assert.ok(refusal < perform.indexOf("AmbleBotCallStarter.start("), "before anything starts");
  assert.match(perform, /guard !ProcessInfo\.processInfo\.isiOSAppOnMac else \{\s*throw /);
});
