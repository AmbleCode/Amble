import { expect, test, vi } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { fixture } from "../../native-builds/native-artifact-export/test-fixture.js";
import { createNativeArtifactExportStorage } from "../../native-builds/native-artifact-export/index.js";
import {
  createIosArtifactExportPort,
  type IosArtifactExportRunInput,
} from "./ios-artifact-export.js";
import type { StoreReleaseEnvironment } from "./inspect.js";
const env: StoreReleaseEnvironment = {
  platform: "darwin",
  env: {},
  exists: () => false,
  join: path.join,
  readTextFile: () => null,
  run: async () => ({ ok: false, stdout: "", stderr: "unused" }),
};
test("proves installed automatic signing without ASC key, archives/exports separately and verifies real output", async () => {
  const f = await fixture();
  const calls: IosArtifactExportRunInput[] = [];
  const storage = createNativeArtifactExportStorage({
    directory: path.join(f.directory, "exports"),
  });
  const prepare = vi.spyOn(storage, "prepare");
  const runOwned = vi.fn(async (input: IosArtifactExportRunInput) => {
    calls.push(input);
    let stdout = "",
      stderr = "";
    if (input.executable.endsWith("xcodebuild"))
      stdout = input.args.includes("-version")
        ? "Xcode 27.0\nBuild version 18A1\n"
        : JSON.stringify([
            {
              buildSettings: {
                PRODUCT_TYPE: "com.apple.product-type.application",
                CODE_SIGN_STYLE: "Automatic",
                DEVELOPMENT_TEAM: "TEAM1",
              },
            },
          ]);
    else if (input.executable.endsWith("security"))
      stdout = '1) ABC "Apple Development: Example (TEAM1)"\n 1 valid identities found';
    else if (input.args.includes("--version")) stdout = "fastlane 2.228.0";
    else if (input.args.includes("skip_package_ipa:true")) {
      const archive = input.args
        .find((a) => a.startsWith("archive_path:"))!
        .slice("archive_path:".length);
      await mkdir(archive, { recursive: true });
    } else if (input.args.includes("skip_build_archive:true")) {
      const output = input.args
        .find((a) => a.startsWith("output_directory:"))!
        .slice("output_directory:".length);
      const zip = new JSZip();
      zip.file("Payload/App.app/App", "signed-app-fixture");
      await writeFile(
        path.join(output, "app.ipa"),
        await zip.generateAsync({ type: "nodebuffer" }),
      );
    } else if (input.args.includes("--display")) stderr = "TeamIdentifier=TEAM1\n";
    return { exitCode: 0, stdout, stderr };
  });
  try {
    const port = createIosArtifactExportPort({ environment: env, storage, runOwned });
    const review = await port.inspect(f.context);
    expect(review.requirements.find((r) => r.id === "signing")?.status).toBe("ready");
    const artifact = await port.export(f.context, { operationId: "export", review });
    expect(artifact.signing).toEqual({ verified: true, teamId: "TEAM1" });
    expect(artifact.size).toBeGreaterThan(0);
    expect(artifact.sha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(calls.some((c) => c.args.includes("skip_package_ipa:true"))).toBe(true);
    expect(calls.some((c) => c.args.includes("skip_build_archive:true"))).toBe(true);
    expect(calls.flatMap((c) => c.args).join(" ")).not.toMatch(
      /deliver|prebuild|api_key|buildNumber/u,
    );
    const layout = await prepare.mock.results[0]!.value;
    expect(calls.find((c) => c.args.includes("skip_build_archive:true"))?.env.GYM_XCARGS).toContain(
      `SYMROOT="${layout.symroot.replaceAll("\\", "\\\\")}"`,
    );
  } finally {
    await f.close();
  }
});

test("host path quoting retains control and shell-expansion denials before archive effects", async () => {
  const f = await fixture();
  const storage = createNativeArtifactExportStorage({
    directory: path.join(f.directory, "exports"),
  });
  const prepare = storage.prepare.bind(storage);
  let unsafe = "$";
  vi.spyOn(storage, "prepare").mockImplementation(async (context, operationId) => ({
    ...(await prepare(context, operationId)),
    symroot: `unsafe${unsafe}path`,
  }));
  const runOwned = vi.fn(async (input: IosArtifactExportRunInput) => ({
    exitCode: 0,
    stdout: input.executable.endsWith("xcodebuild")
      ? "Xcode 27.0\nBuild version 18A1"
      : "fastlane 2.228.0",
    stderr: "",
  }));
  try {
    const port = createIosArtifactExportPort({ environment: env, storage, runOwned });
    const review = await port.inspect(f.context);
    for (const character of [
      "$",
      '"',
      "'",
      "`",
      String.fromCharCode(0),
      String.fromCharCode(31),
      String.fromCharCode(127),
    ]) {
      unsafe = character;
      await expect(port.export(f.context, { operationId: "unsafe", review })).rejects.toThrow(
        "NATIVE_EXPORT_STORAGE_UNAVAILABLE",
      );
    }
    expect(runOwned.mock.calls.some(([input]) => input.args.includes("build_app"))).toBe(false);
  } finally {
    await f.close();
  }
});
test("null profile and unproved project signing stays unknown, and authority withdrawal starts no tool", async () => {
  const f = await fixture();
  const runOwned = vi.fn(async (input: IosArtifactExportRunInput) => ({
    exitCode: 0,
    stdout: input.executable.endsWith("xcodebuild")
      ? "Xcode 27.0\nBuild version 18A1"
      : "fastlane 2.228.0",
    stderr: "",
  }));
  try {
    const port = createIosArtifactExportPort({
      environment: env,
      storage: createNativeArtifactExportStorage({ directory: f.directory }),
      runOwned,
    });
    const review = await port.inspect(f.context);
    expect(review.requirements.find((r) => r.id === "signing")?.status).toBe("unknown");
    runOwned.mockClear();
    f.deny();
    await expect(port.inspect(f.context)).rejects.toThrow("NATIVE_EXPORT_DENIED");
    expect(runOwned).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});
