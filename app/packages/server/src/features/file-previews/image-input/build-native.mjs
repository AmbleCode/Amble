import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

// Native image validation is unavailable on platforms without a qualified runner.
if (process.platform === "win32") {
  if (process.arch !== "x64" || !process.env.SystemRoot)
    throw new Error("IMAGE_NATIVE_BUILD_UNSUPPORTED");
  const feature = path.dirname(fileURLToPath(import.meta.url));
  const server = path.resolve(feature, "../../../..");
  const destination = path.join(
    server,
    "dist/server/features/file-previews/image-input/native/windows",
  );
  // Refuse linked output ancestors before creating/writing the fixed dist destination.
  let cursor = destination;
  while (cursor !== path.dirname(cursor)) {
    const stat = await fs.lstat(cursor).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (stat?.isSymbolicLink()) throw new Error("IMAGE_NATIVE_BUILD_LINK_DENIED");
    cursor = path.dirname(cursor);
  }
  await fs.mkdir(destination, { recursive: true });
  const compiler = path.join(
    process.env.SystemRoot,
    "Microsoft.NET/Framework64/v4.0.30319/csc.exe",
  );
  for (const name of ["ImageInputHost", "ImageInputFiles"]) {
    const output = path.join(destination, `${name}.exe`);
    const existing = await fs.lstat(output).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (existing && (!existing.isFile() || existing.isSymbolicLink()))
      throw new Error("IMAGE_NATIVE_BUILD_LINK_DENIED");
    const result = spawnSync(
      compiler,
      [
        "/nologo",
        "/optimize+",
        "/target:exe",
        "/platform:x64",
        `/out:${output}`,
        path.join(feature, `native/windows/${name}.cs`),
      ],
      { windowsHide: true, timeout: 30000, encoding: "utf8", maxBuffer: 65536 },
    );
    if (result.status !== 0) throw new Error("IMAGE_NATIVE_BUILD_FAILED");
  }
  process.stdout.write("Built Windows image validation and private input hosts.\n");
} else if (process.platform === "darwin") {
  const feature = path.dirname(fileURLToPath(import.meta.url));
  const destination = path.resolve(
    feature,
    "../../../../dist/server/features/file-previews/image-input/native/macos",
  );
  let cursor = destination;
  while (cursor !== path.dirname(cursor)) {
    const metadata = await fs.lstat(cursor).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (metadata?.isSymbolicLink()) throw new Error("IMAGE_NATIVE_BUILD_LINK_DENIED");
    cursor = path.dirname(cursor);
  }
  await fs.mkdir(destination, { recursive: true });
  const headers = path.resolve(path.dirname(process.execPath), "../../include/node");
  await fs.access(path.join(headers, "node_api.h"));
  for (const name of ["ImageInputHost", "ImageInputFiles", "ImageInputGuard"]) {
    const addon = name === "ImageInputGuard";
    const output = path.join(destination, name + (addon ? ".node" : ""));
    const existing = await fs.lstat(output).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (existing && (!existing.isFile() || existing.isSymbolicLink()))
      throw new Error("IMAGE_NATIVE_BUILD_LINK_DENIED");
    const flags = [
      "clang",
      "-Wall",
      "-Wextra",
      "-Werror",
      "-O2",
      "-arch",
      "arm64",
      "-arch",
      "x86_64",
      "-mmacosx-version-min=13.0",
    ];
    if (addon) flags.push("-bundle", "-undefined", "dynamic_lookup", "-I", headers);
    flags.push(path.join(feature, "native/macos", name + ".c"), "-o", output);
    const built = spawnSync("/usr/bin/xcrun", flags, {
      timeout: 30_000,
      encoding: "utf8",
      maxBuffer: 65536,
    });
    if (built.status !== 0) throw new Error("IMAGE_NATIVE_BUILD_FAILED");
  }
  process.stdout.write("Built universal Mac image validation and private input hosts.\n");
}
