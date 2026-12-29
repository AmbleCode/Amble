const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const wear = require("./with-wear-companion");
const { wearVersionCode } = require("../amble-product.cjs");

const root = path.join(__dirname, "..");

test("the watch module and Compose compiler are added once", () => {
  const settings = wear.addWearModule("include ':app'\n");
  assert.match(settings, /include ':wear'/);
  assert.equal(wear.addWearModule(settings), settings);
  const gradle = wear.addComposeCompiler(
    "buildscript {\n  dependencies {\n  }\n}\n"
  );
  assert.match(gradle, /compose-compiler-gradle-plugin/);
  assert.equal(wear.addComposeCompiler(gradle), gradle);
  assert.throws(() => wear.addComposeCompiler(""), /WEAR_CONFIGURATION/);
});

test("the watch release never reuses a phone version code", () => {
  assert.equal(wearVersionCode(9041), 1_000_009_041);
  for (const code of [undefined, 0, 2_026_122_801])
    assert.throws(() => wearVersionCode(code), /WEAR_CONFIGURATION/);
});

test("the generated watch app takes the phone app's identity", (t) => {
  const platform = fs.mkdtempSync(path.join(os.tmpdir(), "amble-wear-"));
  t.after(() => fs.rmSync(platform, { recursive: true, force: true }));
  const res = path.join(platform, "app", "src", "main", "res");
  fs.mkdirSync(path.join(res, "mipmap-hdpi"), { recursive: true });
  fs.writeFileSync(path.join(res, "mipmap-hdpi", "ic_launcher.webp"), "icon");
  wear.writeWearProject(root, platform, {
    applicationId: "net.example.app",
    versionCode: 9041,
    versionName: "0.2.8",
  });
  const gradle = fs.readFileSync(
    path.join(platform, "wear", "build.gradle"),
    "utf8"
  );
  assert.match(gradle, /applicationId "net\.example\.app"/);
  assert.match(gradle, /versionCode 1000009041/);
  assert.doesNotMatch(gradle, /__[A-Z_]+__/);
  assert.ok(
    fs.existsSync(
      path.join(platform, "wear/src/main/res/mipmap-hdpi/ic_launcher.webp")
    )
  );
});

test("resource shrinking keeps the capability both ends advertise", () => {
  for (const file of [
    "wearos/src/main/res/raw/keep.xml",
    "modules/amble-watch-companion/android/src/enabled/res/raw/amble_watch_keep.xml",
  ])
    assert.match(
      fs.readFileSync(path.join(root, file), "utf8"),
      /tools:keep="@array\/android_wear_capabilities"/,
      file
    );
});

test("both ends use the same paths and capability names", () => {
  const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
  const phone = "modules/amble-watch-companion/android/src/enabled/";
  const module = read(
    `${phone}java/org/amble/watch/AmbleWatchCompanionModule.kt`
  );
  const service = read(
    `${phone}java/org/amble/watch/AmbleWearListenerService.kt`
  );
  const link = read("wearos/src/main/java/org/amble/wear/PhoneLink.kt");
  for (const value of ["/amble/snapshot", "amble_watch_app"])
    assert.ok(
      (module + read("wearos/src/main/res/values/wear.xml") + link).includes(
        value
      ),
      value
    );
  for (const value of ["/amble/request", "amble_phone_app"]) {
    assert.ok(link.includes(value), value);
    assert.ok(
      (service + read(`${phone}res/values/wear.xml`)).includes(value),
      value
    );
  }
});
