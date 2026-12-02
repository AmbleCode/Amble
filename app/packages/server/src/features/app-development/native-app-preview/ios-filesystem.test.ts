import { mkdtemp, mkdir, symlink, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createSystemIosSelectionGateway, createSystemIosPathGateway } from "./ios-filesystem.js";
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("system iOS selection filesystem", () => {
  it("excludes symlinked scheme directories", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "amble-ios-files-"));
    roots.push(root);
    await mkdir(path.join(root, "App.xcodeproj", "xcshareddata", "xcschemes"), { recursive: true });
    const outside = await mkdtemp(path.join(os.tmpdir(), "amble-ios-outside-"));
    roots.push(outside);
    await writeFile(path.join(outside, "Secret.xcscheme"), "secret");
    await symlink(outside, path.join(root, "App.xcodeproj", "xcshareddata", "xcschemes", "escape"));
    const gateway = createSystemIosSelectionGateway(() => true);
    await expect(gateway.list(root, "App.xcodeproj/xcshareddata/xcschemes")).resolves.not.toContain(
      "escape",
    );
  });

  it("bounds metadata reads through the explorer gateway", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "amble-ios-files-"));
    roots.push(root);
    await writeFile(path.join(root, "scheme.xcscheme"), "123456789");
    const gateway = createSystemIosSelectionGateway(() => true);
    await expect(gateway.read(root, "scheme.xcscheme", 4)).rejects.toThrow();
  });
});

it("allows owned derived data outside source while denying source and managed symlink escape", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-ios-paths-"));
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
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-ios-workspace-"));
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
