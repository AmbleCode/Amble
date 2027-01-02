const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const {
  RECEIVER,
  applyDependency,
  applyReceiver,
  writeSource,
} = require("./with-background-alerts");

test("Android registers one receiver between Expo's and the Bot picture one", () => {
  const manifest = { manifest: { application: [{}] } };
  applyReceiver(applyReceiver(manifest));
  const receivers = manifest.manifest.application[0].receiver;
  assert.equal(receivers.length, 1);
  assert.equal(receivers[0].$["android:name"], RECEIVER);
  assert.equal(receivers[0].$["android:exported"], "false");
  assert.equal(receivers[0]["intent-filter"][0].$["android:priority"], "0");
});

test("adds the compile dependency the receiver needs once", () => {
  const gradle = applyDependency(applyDependency("android {}\n"));
  assert.equal(gradle.split("pika-api").length, 2);
});

test("writes the receiver source into its package", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "amble-background-alerts-"));
  try {
    writeSource(directory, path.join(__dirname, ".."));
    const written = path.join(
      directory,
      "app/src/main/java/net/lyrestudio/amble/backgroundalerts/AmbleAlertsNotificationsService.kt",
    );
    assert.match(fs.readFileSync(written, "utf8"), /class AmbleAlertsNotificationsService/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
