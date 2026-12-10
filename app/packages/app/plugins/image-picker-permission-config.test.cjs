const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { createRequire } = require("node:module");
const { getConfig } = require("expo/config");
// Load the copy the Expo CLI uses for prebuild.
const requireFromExpo = createRequire(require.resolve("expo/package.json"));
const requireFromExpoCli = createRequire(requireFromExpo.resolve("@expo/cli/package.json"));
const { getPrebuildConfigAsync } = requireFromExpoCli(
  "@expo/prebuild-config/build/getPrebuildConfig",
);
const imagePicker = require("expo-image-picker/plugin/build/withImagePicker.js").default;

const appRoot = path.resolve(__dirname, "..");
const cameraPurpose =
  "Allow $(PRODUCT_NAME) to use your camera for pairing QR codes and app previews you explicitly approve.";
const microphonePurpose =
  "Allow $(PRODUCT_NAME) to use your microphone for voice input and app previews you explicitly approve.";

test("configured image picker removes broad photo purpose while preserving camera, mic and Android inputs", async () => {
  const defaultConfig = imagePicker({ ios: { infoPlist: {} } });
  const defaultResult = await defaultConfig.mods.ios.infoPlist({
    ...defaultConfig,
    modResults: {},
    modRequest: {},
  });
  assert.equal(
    defaultResult.modResults.NSPhotoLibraryUsageDescription,
    "Allow $(PRODUCT_NAME) to access your photos",
  );

  const { exp } = await getPrebuildConfigAsync(appRoot, { platforms: ["ios", "android"] });
  assert.deepEqual(
    exp.plugins.find((entry) => Array.isArray(entry) && entry[0] === "expo-image-picker"),
    ["expo-image-picker", { photosPermission: false }],
  );
  const expectedAndroidInput = [
    "RECORD_AUDIO",
    "android.permission.RECORD_AUDIO",
    "android.permission.MODIFY_AUDIO_SETTINGS",
    "CAMERA",
    "android.permission.CAMERA",
  ];
  assert.deepEqual(
    getConfig(appRoot, { skipPlugins: true }).exp.android.permissions,
    expectedAndroidInput,
  );
  assert.deepEqual(
    exp.android.permissions.filter((permission) => expectedAndroidInput.includes(permission)),
    [
      "android.permission.RECORD_AUDIO",
      "android.permission.MODIFY_AUDIO_SETTINGS",
      "android.permission.CAMERA",
    ],
  );
  assert.equal(exp.android.permissions.includes("android.permission.READ_MEDIA_IMAGES"), false);

  for (const seed of [{}, { NSPhotoLibraryUsageDescription: "Previous broad-library purpose" }]) {
    const result = await exp.mods.ios.infoPlist({
      ...exp,
      modRawConfig: exp,
      modResults: {
        ...seed,
        NSCameraUsageDescription: "Previous camera purpose",
        NSMicrophoneUsageDescription: "Previous microphone purpose",
      },
      modRequest: {},
    });
    assert.equal(Object.hasOwn(result.modResults, "NSPhotoLibraryUsageDescription"), false);
    assert.equal(result.modResults.NSCameraUsageDescription, cameraPurpose);
    assert.equal(result.modResults.NSMicrophoneUsageDescription, microphonePurpose);
  }
});
