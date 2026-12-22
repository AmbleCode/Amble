import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { createSystemIosSelectionGateway } from "./ios-filesystem.js";
import { inspectXcodeSchemePlatform, readXcodeProjectMetadata } from "./xcode-project-metadata.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const targetId = "A".repeat(24);
const scheme = {
  scheme: "Watch",
  configuration: "Debug" as const,
  containerPath: "App.xcodeproj",
  schemePath: "App.xcodeproj/xcshareddata/xcschemes/Watch.xcscheme",
  buildableName: "Watch.app",
  blueprintIdentifier: targetId,
  referencedContainer: "container:App.xcodeproj",
};
const project = (sdk: string) => `// !$*UTF8*$!
{ objects = {
${targetId} /* Watch */ = { isa = PBXNativeTarget; buildConfigurationList = CONFIGS; };
CONFIGS = { buildConfigurations = (DEBUG, RELEASE,); };
DEBUG = { name = Debug; buildSettings = { SDKROOT = ${sdk}; PRODUCT_NAME = "$(TARGET_NAME)"; }; };
RELEASE = { name = Release; buildSettings = { SDKROOT = iphoneos; }; };
SCRIPT = { shellScript = "SDKROOT = iphoneos;"; path = App/Sources; };
}; }`;
const gateway = (text: string) => ({
  listContainers: vi.fn(async () => ["App.xcodeproj"]),
  list: vi.fn(async () => []),
  read: vi.fn(async () => text),
});

test.each(["watchos", "watchsimulator", "iphoneos", "iphonesimulator"])(
  "classifies the exact runnable Debug SDK %s",
  async (sdk) => {
    expect(await inspectXcodeSchemePlatform(gateway(project(sdk)), "/source", scheme)).toBe(
      sdk.startsWith("watch") ? "watchos" : "ios",
    );
  },
);
test("does not infer watchOS from another configuration or script", async () => {
  expect(
    await inspectXcodeSchemePlatform(gateway(project("macosx")), "/source", scheme),
  ).toBeUndefined();
  expect(
    await inspectXcodeSchemePlatform(gateway("invalid"), "/source", {
      ...scheme,
      blueprintIdentifier: undefined,
    }),
  ).toBeUndefined();
});
test.each([
  "container:../Other.xcodeproj",
  "container:/Other.xcodeproj",
  "container:C:/Other.xcodeproj",
  "absolute:App.xcodeproj",
  "container:Other.xcodeproj",
])("denies unauthorized runnable container %s before reading", async (referencedContainer) => {
  const fs = gateway(project("watchos"));
  await expect(
    inspectXcodeSchemePlatform(fs, "/source", { ...scheme, referencedContainer }),
  ).rejects.toThrow("NATIVE_IOS_SELECTION_INVALID");
  expect(fs.read).not.toHaveBeenCalled();
});
test.each([
  "{ a = 1; a = 2; }",
  "{ a = (1,2; }",
  "{ a = 1; } garbage",
  "/* unterminated",
  "{ a = " + "(".repeat(60) + "1" + ")".repeat(60) + "; }",
  "x".repeat(1024 * 1024 + 1),
])("rejects malformed or unbounded project metadata case %#", (text) => {
  expect(() => readXcodeProjectMetadata(text)).toThrow("NATIVE_IOS_SELECTION_INVALID");
});
test("keeps prototype keys inert", () => {
  const result = readXcodeProjectMetadata("{ __proto__ = { polluted = yes; }; }");
  expect(Object.getPrototypeOf(result)).toBeNull();
  expect(({} as Record<string, unknown>).polluted).toBeUndefined();
});

test("classifies through the real explorer gateway within its read ceiling", async () => {
  const root = await createTempDir("amble-watch-meta-", { cleanup: "manual" });
  try {
    await mkdir(path.join(root, "App.xcodeproj"), { recursive: true });
    await writeFile(path.join(root, "App.xcodeproj", "project.pbxproj"), project("watchos"));
    const systemGateway = createSystemIosSelectionGateway(() => true);
    expect(await inspectXcodeSchemePlatform(systemGateway, root, scheme)).toBe("watchos");
  } finally {
    await removeTempDir(root);
  }
});
