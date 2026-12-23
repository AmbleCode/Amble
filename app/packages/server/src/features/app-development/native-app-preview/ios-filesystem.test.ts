import { mkdir, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createSystemIosSelectionGateway, createSystemIosPathGateway } from "./ios-filesystem.js";
import { selectIosSharedScheme, type IosSchemeSelectionRequest } from "./ios-selection.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

describe("system iOS selection filesystem", () => {
  it("excludes symlinked scheme directories", async () => {
    const root = await createTempDir("amble-ios-files-", { cleanup: "manual" });
    roots.push(root);
    await mkdir(path.join(root, "App.xcodeproj", "xcshareddata", "xcschemes"), { recursive: true });
    const outside = await createTempDir("amble-ios-outside-", { cleanup: "manual" });
    roots.push(outside);
    await writeFile(path.join(outside, "Secret.xcscheme"), "secret");
    await symlink(outside, path.join(root, "App.xcodeproj", "xcshareddata", "xcschemes", "escape"));
    const gateway = createSystemIosSelectionGateway(() => true);
    await expect(gateway.list(root, "App.xcodeproj/xcshareddata/xcschemes")).resolves.not.toContain(
      "escape",
    );
  });

  it("bounds metadata reads through the explorer gateway", async () => {
    const root = await createTempDir("amble-ios-files-", { cleanup: "manual" });
    roots.push(root);
    await writeFile(path.join(root, "scheme.xcscheme"), "123456789");
    const gateway = createSystemIosSelectionGateway(() => true);
    await expect(gateway.read(root, "scheme.xcscheme", 4)).rejects.toThrow();
  });

  it("treats a container without a shared schemes directory as having none", async () => {
    const root = await createTempDir("amble-ios-files-", { cleanup: "manual" });
    roots.push(root);
    await mkdir(path.join(root, "App.xcodeproj"), { recursive: true });
    const gateway = createSystemIosSelectionGateway(() => true);
    await expect(gateway.list(root, "App.xcodeproj/xcshareddata/xcschemes")).resolves.toEqual([]);
  });

  it("selects a referenced project's scheme when the workspace folder has none", async () => {
    const root = await createTempDir("amble-ios-files-", { cleanup: "manual" });
    roots.push(root);
    await mkdir(path.join(root, "App.xcworkspace"), { recursive: true });
    await mkdir(path.join(root, "App.xcodeproj", "xcshareddata", "xcschemes"), { recursive: true });
    await writeFile(
      path.join(root, "App.xcworkspace", "contents.xcworkspacedata"),
      '<Workspace><FileRef location="group:App.xcodeproj"></FileRef></Workspace>',
    );
    await writeFile(
      path.join(root, "App.xcodeproj", "xcshareddata", "xcschemes", "App.xcscheme"),
      debugSchemeXml(),
    );
    const request: IosSchemeSelectionRequest = {
      projectRoot: root,
      projectPath: "App.xcworkspace",
      configuration: "Debug",
    };
    await expect(
      selectIosSharedScheme(
        createSystemIosSelectionGateway(() => true),
        request,
      ),
    ).resolves.toMatchObject({ scheme: "App", containerPath: "App.xcodeproj" });
  });

  it("reports the missing shared Debug scheme instead of unreadable metadata", async () => {
    const root = await createTempDir("amble-ios-files-", { cleanup: "manual" });
    roots.push(root);
    await mkdir(path.join(root, "App.xcodeproj"), { recursive: true });
    await expect(
      selectIosSharedScheme(
        createSystemIosSelectionGateway(() => true),
        {
          projectRoot: root,
          projectPath: "App.xcodeproj",
          configuration: "Debug",
        },
      ),
    ).rejects.toThrow("NATIVE_IOS_SELECTION_UNAVAILABLE: No shared Debug scheme is available");
  });

  it("still fails on a schemes path that is not a directory", async () => {
    const root = await createTempDir("amble-ios-files-", { cleanup: "manual" });
    roots.push(root);
    await mkdir(path.join(root, "App.xcodeproj", "xcshareddata"), { recursive: true });
    await writeFile(
      path.join(root, "App.xcodeproj", "xcshareddata", "xcschemes"),
      "not a directory",
    );
    await expect(
      selectIosSharedScheme(
        createSystemIosSelectionGateway(() => true),
        {
          projectRoot: root,
          projectPath: "App.xcodeproj",
          configuration: "Debug",
        },
      ),
    ).rejects.toThrow("NATIVE_IOS_SELECTION_UNAVAILABLE: Shared scheme metadata is unavailable");
  });
});

function debugSchemeXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion="1500" version="1.7">
  <BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES">
    <BuildActionEntries/>
  </BuildAction>
  <LaunchAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.DebuggerFoundation.Launcher.LLDB" launchStyle="0" useCustomWorkingDirectory="NO" ignoresPersistentStateOnLaunch="NO" debugDocumentVersioning="YES" debugServiceExtension="internal" allowLocationSimulation="YES">
    <BuildableProductRunnable runnableDebuggingMode="0">
      <BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="ABC123" BuildableName="App.app" BlueprintName="App" ReferencedContainer="container:App.xcodeproj"/>
    </BuildableProductRunnable>
  </LaunchAction>
  <ProfileAction buildConfiguration="Release" shouldUseLaunchSchemeArgsEnv="YES"/>
  <AnalyzeAction buildConfiguration="Debug"/>
  <ArchiveAction buildConfiguration="Release" revealArchiveInOrganizer="YES"/>
</Scheme>`;
}

it("allows owned derived data outside source while denying source and managed symlink escape", async () => {
  const root = await createTempDir("amble-ios-paths-", { cleanup: "manual" });
  roots.push(root);
  const source = path.join(root, "source"),
    managed = path.join(root, "managed"),
    outside = path.join(root, "outside");
  for (const directory of [source, managed, outside]) await mkdir(directory);
  const gateway = createSystemIosPathGateway(() => true, managed);
  const derived = path.join(managed, "derived");
  await mkdir(derived);
  await expect(gateway.validateArtifactRoot(source, derived)).resolves.toBeUndefined();
  await expect(gateway.validateArtifactRoot(source, source)).rejects.toThrow();
  await symlink(
    outside,
    path.join(managed, "escape"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(
    gateway.validateArtifactRoot(source, path.join(managed, "escape")),
  ).rejects.toThrow();
});

it("resolves bounded workspace project references and denies an escaping reference", async () => {
  const root = await createTempDir("amble-ios-workspace-", { cleanup: "manual" });
  roots.push(root);
  await mkdir(path.join(root, "App.xcworkspace"));
  await mkdir(path.join(root, "App.xcodeproj"));
  const metadata = path.join(root, "App.xcworkspace", "contents.xcworkspacedata");
  await writeFile(
    metadata,
    '<Workspace><FileRef location="group:App.xcodeproj"></FileRef></Workspace>',
  );
  const gateway = createSystemIosSelectionGateway(() => true);
  await expect(gateway.listContainers(root, "App.xcworkspace")).resolves.toEqual([
    "App.xcworkspace",
    "App.xcodeproj",
  ]);
  await writeFile(
    metadata,
    '<Workspace><FileRef location="group:../Outside.xcodeproj"/></Workspace>',
  );
  await expect(gateway.listContainers(root, "App.xcworkspace")).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
});
