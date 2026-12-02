import { describe, expect, it } from "vitest";
import { provisionManagedAndroidAvd } from "./android-provision.js";
import path from "node:path";

function fixture(existing = false) {
  const files = new Map<string, string>();
  const calls: string[][] = [];
  const sdk = "/sdk";
  const readFile = async (value: string) => {
    if (value.endsWith("package.xml"))
      return '<localPackage path="system-images;android-36;google_apis;x86_64" />';
    if (value.endsWith("config.ini"))
      return "image.sysdir.1=system-images/android-36/google_apis/x86_64";
    if (value.endsWith(".ini")) return `path=${value.replace(/\.ini$/u, ".avd")}`;
    return "image.sysdir.1=system-images/android-36/google_apis/x86_64";
  };
  const fs = {
    realpath: async (value: string) => value,
    exists: async (value: string) => existing || value.endsWith("package.xml"),
    mkdir: async () => undefined,
    readFile,
  };
  const run = async (_e: string, args: readonly string[]) => {
    calls.push([...args]);
    return { exitCode: 0, stdout: "", stderr: "" };
  };
  return { fs, run, calls, sdk, files };
}
const base = (f: ReturnType<typeof fixture>) => ({
  sdkRoot: f.sdk,
  managedRoot: "/managed",
  architecture: "x64" as const,
  commandLineToolsVersion: "12.0",
  env: {},
  signal: new AbortController().signal,
  authorize: () => true,
  filesystem: f.fs,
  run: f.run,
  platform: "linux" as NodeJS.Platform,
});

function wearFixture(existing = false) {
  const f = fixture(existing);
  const wearImage = {
    platformId: "android-36",
    abi: "x86_64" as const,
    deviceProfile: "wearos_small_round" as const,
  };
  f.fs.readFile = async (file: string) => {
    if (file.endsWith("package.xml"))
      return '<localPackage path="system-images;android-36;android-wear;x86_64" />';
    if (file.endsWith("source.properties"))
      return "Pkg.Revision=4\nAndroidVersion.ApiLevel=36\nSystemImage.TagId=android-wear\nSystemImage.Abi=x86_64\n";
    if (file.endsWith("config.ini"))
      return "image.sysdir.1=system-images/android-36/android-wear/x86_64\nhw.device.name=wearos_small_round\n";
    return `path=${file.replace(/\.ini$/u, ".avd")}`;
  };
  return { f, options: { ...base(f), wearImage } };
}

describe("installed Wear OS AVD provisioning", () => {
  it("uses the exact Wear package and watch profile with a distinct owned AVD", async () => {
    const { f, options } = wearFixture();
    const result = await provisionManagedAndroidAvd(options);
    expect(result).toMatchObject({
      created: true,
      avdName: "Amble-wear-android-36-x64-wearos_small_round",
    });
    expect(result.packagePath).toBe(
      path.resolve("/sdk/system-images/android-36/android-wear/x86_64"),
    );
    expect(f.calls[0]).toEqual(
      expect.arrayContaining([
        "--package",
        "system-images;android-36;android-wear;x86_64",
        "--device",
        "wearos_small_round",
      ]),
    );
    expect(f.calls).toHaveLength(1);
  });
  it("reuses only a matching watch shape and never a phone AVD", async () => {
    const { f, options } = wearFixture(true);
    expect(await provisionManagedAndroidAvd(options)).toMatchObject({ created: false });
    expect(f.calls).toHaveLength(0);
    const original = f.fs.readFile;
    f.fs.readFile = async (file) =>
      (await original(file)).replace("hw.device.name=wearos_small_round", "hw.device.name=pixel");
    await expect(provisionManagedAndroidAvd(options)).rejects.toMatchObject({
      code: "ANDROID_PROVISION_INVALID",
    });
    expect(f.calls).toHaveLength(0);
  });
  it("rejects untrusted profile paths and mismatched CPU before commands", async () => {
    const { f, options } = wearFixture();
    for (const wearImage of [
      { ...options.wearImage, abi: "arm64-v8a" },
      { ...options.wearImage, platformId: "../../outside" },
      { ...options.wearImage, deviceProfile: "pixel" },
    ]) {
      await expect(
        provisionManagedAndroidAvd({
          ...options,
          wearImage: wearImage as typeof options.wearImage,
        }),
      ).rejects.toMatchObject({ code: "ANDROID_PROVISION_INVALID" });
    }
    expect(f.calls).toHaveLength(0);
  });
  it("checks current image metadata even when package.xml is present", async () => {
    const { f, options } = wearFixture();
    const original = f.fs.readFile;
    f.fs.readFile = async (file) =>
      (await original(file)).replace(
        "SystemImage.TagId=android-wear",
        "SystemImage.TagId=google_apis",
      );
    await expect(provisionManagedAndroidAvd(options)).rejects.toMatchObject({
      code: "ANDROID_PROVISION_FAILED",
    });
    expect(f.calls).toHaveLength(0);
  });
});

describe("managed Android AVD provisioning", () => {
  it("creates only from an installed pinned image", async () => {
    const f = fixture();
    const result = await provisionManagedAndroidAvd(base(f));
    expect(result.created).toBe(true);
    expect(f.calls[0]).toEqual(
      expect.arrayContaining([
        "create",
        "avd",
        "--name",
        "Amble-android36-google-apis-x64",
        "--package",
        "system-images;android-36;google_apis;x86_64",
        "--device",
        "pixel",
      ]),
    );
  });
  it("accepts an exact raw-package source.properties without package.xml", async () => {
    const f = fixture();
    f.fs.exists = async (value: string) => value.endsWith("source.properties");
    const original = f.fs.readFile;
    f.fs.readFile = async (value: string, max: number) =>
      value.endsWith("source.properties")
        ? "Pkg.Revision=7\nAndroidVersion.ApiLevel=36\nSystemImage.TagId=google_apis\nSystemImage.Abi=x86_64\n"
        : original(value, max);
    await expect(provisionManagedAndroidAvd(base(f))).resolves.toMatchObject({ created: true });
    f.fs.readFile = async (value: string, max: number) =>
      value.endsWith("source.properties")
        ? "Pkg.Revision=7\nAndroidVersion.ApiLevel=36\nSystemImage.TagId=google_apis\nSystemImage.Abi=arm64-v8a\n"
        : original(value, max);
    await expect(provisionManagedAndroidAvd(base(f))).rejects.toMatchObject({
      code: "ANDROID_PROVISION_FAILED",
    });
  });
  it("reuses a matching managed AVD", async () => {
    const f = fixture(true);
    const result = await provisionManagedAndroidAvd(base(f));
    expect(result.created).toBe(false);
    expect(f.calls).toHaveLength(0);
  });
  it("rejects mismatched existing state", async () => {
    const f = fixture(true);
    const validPackage = '<localPackage path="system-images;android-36;google_apis;x86_64" />';
    f.fs.readFile = async (value: string) =>
      value.endsWith("package.xml") ? validPackage : "wrong";
    await expect(provisionManagedAndroidAvd(base(f))).rejects.toMatchObject({
      code: "ANDROID_PROVISION_INVALID",
    });
  });
  it("fails closed on cancellation and does not invoke avdmanager", async () => {
    const f = fixture();
    const c = new AbortController();
    c.abort();
    await expect(
      provisionManagedAndroidAvd({ ...base(f), signal: c.signal }),
    ).rejects.toMatchObject({ code: "ANDROID_PROVISION_CANCELED" });
    expect(f.calls).toHaveLength(0);
  });
  it("rejects unsafe command line tool versions", async () => {
    const f = fixture();
    await expect(
      provisionManagedAndroidAvd({ ...base(f), commandLineToolsVersion: "latest/evil" }),
    ).rejects.toMatchObject({ code: "ANDROID_PROVISION_INVALID" });
  });
  it("accepts installed latest only with numeric source properties", async () => {
    const f = fixture();
    const original = f.fs.readFile;
    f.fs.readFile = async (value: string, max: number) =>
      value.endsWith("source.properties") ? "Pkg.Revision=12.0.0" : original(value, max);
    await expect(
      provisionManagedAndroidAvd({ ...base(f), commandLineToolsVersion: "latest" }),
    ).resolves.toMatchObject({ created: true });
  });
  it("runs avdmanager from a verified managed tools root", async () => {
    const f = fixture();
    const managedTools = "/managed-tools/12.0";
    const result = await provisionManagedAndroidAvd({
      ...base(f),
      commandLineToolsRoot: managedTools,
    });
    expect(result.created).toBe(true);
    expect(f.calls[0]?.[0]).toBe("create");
    expect(f.fs.realpath).toBeDefined();
  });
  it("rejects an existing AVD symlink escape before reading config", async () => {
    const f = fixture(true);
    f.fs.realpath = async (value: string) => (value.endsWith("avd-v1") ? "/outside" : value);
    await expect(provisionManagedAndroidAvd(base(f))).rejects.toMatchObject({
      code: "ANDROID_PROVISION_INVALID",
    });
  });
  it("uses snapshotted filesystem methods", async () => {
    const f = fixture();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let first = true;
    const original = f.fs.realpath;
    f.fs.realpath = async (value: string) => {
      if (first) {
        first = false;
        await gate;
      }
      return original(value);
    };
    const pending = provisionManagedAndroidAvd(base(f));
    f.fs.readFile = async () => "evil";
    release();
    await expect(pending).resolves.toMatchObject({ created: true });
  });
  it("surfaces partial cleanup failure", async () => {
    const f = fixture();
    f.fs.removeOwnedAvd = async () => {
      throw new Error("cleanup");
    };
    f.run = async () => {
      throw new Error("create");
    };
    await expect(provisionManagedAndroidAvd(base(f))).rejects.toMatchObject({
      code: "ANDROID_PROVISION_CLEANUP_FAILED",
    });
  });
});
