const assert = require("node:assert/strict");
const test = require("node:test");
const phoneData = require("./with-phone-data");

test("a normal build and an F-Droid build add no phone data", () => {
  for (const env of [
    {},
    { LYRE_PHONE_DATA: "1", PASEO_FDROID_BUILD: "1" },
    { LYRE_PHONE_HEALTH: "1" },
  ]) {
    const flags = phoneData.phoneDataFlags(env);
    assert.deepEqual(flags, { data: false, health: false, placeRules: false });
    assert.deepEqual(phoneData.libraryPlugins(flags), []);
    assert.ok(phoneData.excludedModules(flags).includes("expo-contacts"));
    assert.ok(phoneData.excludedModules(flags).includes("expo-task-manager"));
  }
});

test("libraries are left out of the native projects once", () => {
  const modules = ["expo-contacts"];
  const podfile = phoneData.excludeFromPodfile("  use_expo_modules!\n", modules);
  assert.match(podfile, /use_expo_modules!\(exclude: \['expo-contacts'\]\)/);
  assert.equal(phoneData.excludeFromPodfile(podfile, modules), podfile);
  const gradle = phoneData.excludeFromSettingsGradle("expoAutolinking.useExpoModules()\n", modules);
  assert.match(
    gradle,
    /expoAutolinking\.exclude = \["expo-contacts"\]\nexpoAutolinking\.useExpoModules\(\)/,
  );
  assert.equal(phoneData.excludeFromSettingsGradle(gradle, modules), gradle);
});

test("background location and Health write access need their own choices", () => {
  const plain = Object.fromEntries(
    phoneData.libraryPlugins({ data: true, health: false, placeRules: false }),
  );
  assert.equal(plain["expo-location"].isIosBackgroundLocationEnabled, undefined);
  assert.equal(plain["@kingstinct/react-native-healthkit"], undefined);
  const full = Object.fromEntries(
    phoneData.libraryPlugins({ data: true, health: true, placeRules: true }),
  );
  assert.equal(full["expo-location"].isIosBackgroundLocationEnabled, true);
  assert.equal(full["@kingstinct/react-native-healthkit"].NSHealthUpdateUsageDescription, false);
});
