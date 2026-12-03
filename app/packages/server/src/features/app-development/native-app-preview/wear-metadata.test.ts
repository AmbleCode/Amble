import path from "node:path";
import { expect, test, vi } from "vitest";
import {
  installedWearImages,
  isWearManifest,
  isWearSelection,
  validWearImage,
  wearImagePropertiesMatch,
} from "./wear-metadata.js";

const feature =
  '<uses-feature android:name="android.hardware.type.watch" android:required="true"/>';
const manifest = (body = feature) =>
  `<manifest xmlns:android="http://schemas.android.com/apk/res/android">${body}</manifest>`;
const image = { platformId: "android-36", abi: "x86_64" as const };
const properties =
  "Pkg.Revision=4\nAndroidVersion.ApiLevel=36\nSystemImage.TagId=android-wear\nSystemImage.Abi=x86_64\n";

test("recognizes a literal required watch feature, including standard XML entities", () => {
  expect(isWearManifest(manifest())).toBe(true);
  expect(isWearManifest(manifest(feature.replace(' android:required="true"', "")))).toBe(true);
  expect(
    isWearManifest(
      `<?xml version="1.0"?>${manifest(`${feature}<application android:label="A &amp; B &#x1F600;"/>`)}`,
    ),
  ).toBe(true);
  expect(isWearManifest(manifest(feature.replace("type.watch", "type.&#119;atch")))).toBe(true);
});

test("comments and nested declarations do not classify a phone app as a watch", () => {
  expect(isWearManifest(manifest(`<!--${feature}--><application/>`))).toBe(false);
  expect(isWearManifest(manifest(`<application>${feature}</application>`))).toBe(false);
  expect(isWearManifest("<manifest><application/></manifest>")).toBe(false);
});

test.each([
  manifest(feature.replace('required="true"', 'required="false"')),
  manifest(feature.replace('required="true"', 'required="${watchRequired}"')),
  manifest(feature + feature),
  manifest().replace("http://schemas.android.com/apk/res/android", "https://example.invalid"),
  manifest(
    feature.replace("<uses-feature", '<uses-feature xmlns:android="https://example.invalid"'),
  ),
  manifest().replace("</manifest>", "</application>"),
  manifest() + "<manifest/>",
  manifest('<application android:label="&unknown;"/>'),
  manifest('<application android:label="&#0;"/>'),
  manifest('<application android:label="&#xD800;"/>'),
  manifest('<application android:label="one" android:label="two"/>'),
  '<!DOCTYPE manifest [<!ENTITY watch "android.hardware.type.watch">]>' + manifest(),
  manifest("<!--unfinished"),
  manifest("\0"),
  manifest("<node>".repeat(66) + "</node>".repeat(66)),
  manifest(" ".repeat(256 * 1024)),
])("rejects ambiguous, malformed or unbounded manifest metadata %#", (source) => {
  expect(() => isWearManifest(source)).toThrow("ANDROID_INVALID_INPUT");
});

test("uses the selected module's main manifest and denies path and link escapes", async () => {
  const root = path.resolve("project");
  const readFile = vi.fn(async () => manifest());
  const fs = { realpath: vi.fn(async (file: string): Promise<string | null> => file), readFile };
  const selection = {
    projectPath: ".",
    modulePath: "watch",
    applicationId: null,
    variantName: "debug",
  };
  expect(await isWearSelection(fs, root, selection)).toBe(true);
  expect(readFile).toHaveBeenCalledWith(
    path.join(root, "watch/src/main/AndroidManifest.xml"),
    256 * 1024,
  );
  readFile.mockClear();
  await expect(
    isWearSelection(fs, root, { ...selection, modulePath: "../../outside" }),
  ).rejects.toThrow("ANDROID_INVALID_INPUT");
  fs.realpath.mockResolvedValue(path.resolve("outside/AndroidManifest.xml"));
  await expect(isWearSelection(fs, root, selection)).rejects.toThrow("NATIVE_TARGET_DENIED");
  expect(readFile).not.toHaveBeenCalled();
  fs.realpath.mockResolvedValue(null);
  expect(await isWearSelection(fs, root, selection)).toBe(false);
});

test("accepts exact installed Wear image metadata and rejects phone, ABI and duplicate mismatches", () => {
  expect(wearImagePropertiesMatch(properties, image)).toBe(true);
  for (const source of [
    properties.replace("android-wear", "google_apis"),
    properties.replace("x86_64", "arm64-v8a"),
    properties + "Pkg.Revision=4\n",
    properties.replace("ApiLevel=36", "ApiLevel=35"),
    " ".repeat(65537),
  ]) {
    expect(wearImagePropertiesMatch(source, image)).toBe(false);
  }
  const extended = { ...image, platformId: "android-36-ext19" };
  expect(wearImagePropertiesMatch(properties, extended)).toBe(false);
  expect(
    wearImagePropertiesMatch(properties + "AndroidVersion.ExtensionLevel=19\n", extended),
  ).toBe(true);
  expect(validWearImage({ ...image, deviceProfile: "wearos_square" })).toBe(true);
  expect(
    validWearImage({ ...image, platformId: "../../escape", deviceProfile: "wearos_square" }),
  ).toBe(false);
});

function installed() {
  const root = path.resolve("sdk");
  const filesystem = {
    realpath: vi.fn(async (file: string): Promise<string | null> => file),
    readFile: vi.fn(async (file: string) =>
      properties.replace(
        "ApiLevel=36",
        file.includes("android-35") ? "ApiLevel=35" : "ApiLevel=36",
      ),
    ),
  };
  return {
    sdkRoot: root,
    architecture: "x64",
    filesystem,
    directories: vi.fn(async () => [
      "android-35",
      "android-36",
      "../../outside",
      "android-36;evil",
    ]),
    signal: new AbortController().signal,
    authorize: () => true,
  };
}

test("selects installed matching CPU Wear images newest first without installing anything", async () => {
  const input = installed();
  expect(await installedWearImages(input)).toEqual([image, { ...image, platformId: "android-35" }]);
  expect(input.filesystem.readFile).toHaveBeenCalledTimes(2);
  expect(await installedWearImages({ ...input, architecture: "arm64" })).toEqual([]);
  expect(await installedWearImages({ ...input, architecture: "toString" })).toEqual([]);
});

test("denies SDK reads before authorization, on revocation and when an image is linked", async () => {
  const input = installed();
  await expect(installedWearImages({ ...input, authorize: () => false })).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
  expect(input.directories).not.toHaveBeenCalled();
  const c = new AbortController();
  c.abort();
  await expect(installedWearImages({ ...input, signal: c.signal })).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
  input.filesystem.realpath.mockResolvedValue(path.resolve("other/source.properties"));
  await expect(installedWearImages(input)).rejects.toThrow("NATIVE_TARGET_DENIED");
  expect(input.filesystem.readFile).not.toHaveBeenCalled();
  input.filesystem.realpath.mockImplementation(async (file) => file);
  let allowed = true;
  input.filesystem.readFile.mockImplementation(async () => {
    allowed = false;
    return properties;
  });
  await expect(installedWearImages({ ...input, authorize: () => allowed })).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
});

test("bounds SDK inventory and ignores absent or stale metadata", async () => {
  const input = installed();
  input.directories.mockResolvedValue(Array.from({ length: 513 }, () => "android-36"));
  await expect(installedWearImages(input)).rejects.toThrow("ANDROID_INVALID_INPUT");
  input.directories.mockResolvedValue(["android-36"]);
  input.filesystem.realpath.mockResolvedValue(null);
  expect(await installedWearImages(input)).toEqual([]);
  input.filesystem.realpath.mockImplementation(async (file) => file);
  input.filesystem.readFile.mockResolvedValue(properties.replace("android-wear", "google_apis"));
  expect(await installedWearImages(input)).toEqual([]);
});
