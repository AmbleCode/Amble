const fs = require("node:fs");
const path = require("node:path");
const { withXcodeProject, withInfoPlist } = require("expo/config-plugins");

// Siri "Call a Bot" and the Focus filter that holds Bot calls, for the iPhone app. Added only when LYRE_BOT_CALLS=1; the CallKit layer
// (system call screen and Phone Recents) only when LYRE_BOT_CALLKIT=1 as well, because it
// declares the voip and audio background modes. See docs/implementation/bot-calls-v023.md.

const GROUP = "AmbleBotCalls";
const CALL_INTENT = "INStartCallIntent";
const BACKGROUND_MODES = ["voip", "audio"];

const sourcesFor = (callKit) => [
  { from: "AmbleCallBotIntent.swift", name: "AmbleCallBotIntent.swift" },
  { from: "AmbleFocusFilter.swift", name: "AmbleFocusFilter.swift" },
  { from: "AmbleFocusWatch.m", name: "AmbleFocusWatch.m" },
  {
    from: `${callKit ? "callkit" : "plain"}/AmbleBotCallStarter.swift`,
    name: "AmbleBotCallStarter.swift",
  },
];
const unquote = (value) => String(value ?? "").replace(/^"|"$/g, "");

function configureBotCallSources(project) {
  const first = project.getFirstTarget().uuid;
  const groups = project.hash.project.objects.PBXGroup;
  const existing = Object.entries(groups).find(
    ([id, value]) => !id.endsWith("_comment") && unquote(value.name) === GROUP,
  );
  if (existing) return existing[0];
  const group = project.addPbxGroup([], GROUP, GROUP);
  project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup);
  // Both builds use the same two file names, so switching CallKit changes contents only.
  for (const source of sourcesFor(false))
    project.addSourceFile(source.name, { target: first }, group.uuid);
  return group.uuid;
}

function writeBotCallSources(iosRoot, appRoot, { callKit }) {
  const destination = path.join(iosRoot, GROUP);
  fs.mkdirSync(destination, { recursive: true });
  for (const source of sourcesFor(callKit))
    fs.copyFileSync(
      path.join(appRoot, "ios-bot-calls", source.from),
      path.join(destination, source.name),
    );
}

function applyCallKitInfo(plist, { callKit }) {
  if (!callKit) return plist;
  const add = (key, values) => {
    plist[key] = [...new Set([...(Array.isArray(plist[key]) ? plist[key] : []), ...values])];
  };
  add("UIBackgroundModes", BACKGROUND_MODES);
  add("NSUserActivityTypes", [CALL_INTENT]);
  return plist;
}

module.exports = function withBotCalls(config, { callKit = false } = {}) {
  const withSources = withXcodeProject(config, (mod) => {
    writeBotCallSources(mod.modRequest.platformProjectRoot, mod.modRequest.projectRoot, {
      callKit,
    });
    configureBotCallSources(mod.modResults);
    return mod;
  });
  if (!callKit) return withSources;
  return withInfoPlist(withSources, (mod) => {
    applyCallKitInfo(mod.modResults, { callKit });
    return mod;
  });
};
module.exports.configureBotCallSources = configureBotCallSources;
module.exports.writeBotCallSources = writeBotCallSources;
module.exports.applyCallKitInfo = applyCallKitInfo;
