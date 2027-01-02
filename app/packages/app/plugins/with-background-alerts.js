const fs = require("node:fs");
const path = require("node:path");
const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
} = require("expo/config-plugins");

// Registers the notification receiver that keeps a push and a background-connection alert from
// both showing. Added only to builds that have expo-notifications (so not to F-Droid).
const PACKAGE = "net.lyrestudio.amble.backgroundalerts";
const SOURCE = "AmbleAlertsNotificationsService.kt";
const RECEIVER = `${PACKAGE}.AmbleAlertsNotificationsService`;
const NOTIFICATION_EVENT = "expo.modules.notifications.NOTIFICATION_EVENT";
// A supertype of expo-notifications' behaviour record that expo-modules-core does not re-export.
// The receiver names that record, so the app module has to see it to compile.
const DEPENDENCY = 'implementation("io.github.lukmccall.pika:pika-api:0.3.2")';

function applyDependency(contents) {
  if (contents.includes(DEPENDENCY)) return contents;
  return `${contents.trimEnd()}\n\ndependencies {\n    ${DEPENDENCY}\n}\n`;
}

/** Ahead of Expo's receiver (priority -1), behind the Bot picture one (priority 1). */
function applyReceiver(manifest) {
  const application = manifest.manifest.application?.[0];
  if (!application)
    throw new Error("BACKGROUND_ALERTS_CONFIGURATION: The Android manifest has no application.");
  const receivers = (application.receiver ?? []).filter(
    (receiver) => receiver.$?.["android:name"] !== RECEIVER,
  );
  receivers.push({
    $: { "android:name": RECEIVER, "android:enabled": "true", "android:exported": "false" },
    "intent-filter": [
      { $: { "android:priority": "0" }, action: [{ $: { "android:name": NOTIFICATION_EVENT } }] },
    ],
  });
  application.receiver = receivers;
  return manifest;
}

function writeSource(androidRoot, appRoot) {
  const destination = path.join(androidRoot, "app", "src", "main", "java", ...PACKAGE.split("."));
  fs.mkdirSync(destination, { recursive: true });
  fs.copyFileSync(
    path.join(appRoot, "android-background-alerts", SOURCE),
    path.join(destination, SOURCE),
  );
}

module.exports = function withBackgroundAlerts(config) {
  let next = withAndroidManifest(config, (mod) => {
    mod.modResults = applyReceiver(mod.modResults);
    return mod;
  });
  next = withAppBuildGradle(next, (mod) => {
    mod.modResults.contents = applyDependency(mod.modResults.contents);
    return mod;
  });
  return withDangerousMod(next, [
    "android",
    (mod) => {
      writeSource(mod.modRequest.platformProjectRoot, mod.modRequest.projectRoot);
      return mod;
    },
  ]);
};
module.exports.RECEIVER = RECEIVER;
module.exports.applyDependency = applyDependency;
module.exports.applyReceiver = applyReceiver;
module.exports.writeSource = writeSource;
