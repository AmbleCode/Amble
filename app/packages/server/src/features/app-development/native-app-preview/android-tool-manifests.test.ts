import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import {
  ANDROID_COMMAND_LINE_TOOLS_MANIFESTS,
  ANDROID_SDK_LICENSE_TEXT,
  androidCommandLineToolsManifest,
} from "./android-tool-manifests.js";

test("contains only exact official command-line tools release pins", () => {
  expect(ANDROID_COMMAND_LINE_TOOLS_MANIFESTS).toHaveLength(4);
  for (const manifest of ANDROID_COMMAND_LINE_TOOLS_MANIFESTS) {
    expect(manifest.sourceUrl).toMatch(
      /^https:\/\/dl\.google\.com\/android\/repository\/commandlinetools-(?:win|linux|mac_x86_64|mac_arm64)-15859902_latest\.zip$/u,
    );
    expect(manifest.sha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(manifest.bytes).toBeGreaterThan(0);
    expect(manifest.licenseTextDigest).toBe(
      createHash("sha256").update(manifest.licenseText, "utf8").digest("hex"),
    );
    expect(manifest.licenseText).toBe(ANDROID_SDK_LICENSE_TEXT);
  }
  expect(ANDROID_SDK_LICENSE_TEXT).toHaveLength(16962);
  expect(createHash("sha256").update(ANDROID_SDK_LICENSE_TEXT, "utf8").digest("hex")).toBe(
    "1f8729233617b193fd619213792ae16a41b95d2bbbf525dfe66998252ba68b16",
  );
});

test("selects only the host-specific pinned catalog entry", () => {
  expect(androidCommandLineToolsManifest({ platform: "win32", architecture: "x64" })?.id).toBe(
    "android-command-line-tools-win-x64",
  );
  expect(androidCommandLineToolsManifest({ platform: "darwin", architecture: "arm64" })?.id).toBe(
    "android-command-line-tools-macos-arm64",
  );
  expect(
    androidCommandLineToolsManifest({ platform: "freebsd", architecture: "x64" }),
  ).toBeUndefined();
});
