import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

// The owned-process Job Object helper is Windows-only. Unix uses process groups.
if (process.platform === "win32") {
  if (process.arch !== "x64" || !process.env.SystemRoot)
    throw new Error("PROJECT_NATIVE_BUILD_UNSUPPORTED");
  const feature = path.dirname(fileURLToPath(import.meta.url));
  const server = path.resolve(feature, "../..");
  const destination = path.join(server, "dist/server/utils/native/windows");
  // Refuse linked output ancestors before creating/writing the fixed dist destination.
  let cursor = destination;
  while (cursor !== path.dirname(cursor)) {
    const stat = await fs.lstat(cursor).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (stat?.isSymbolicLink()) throw new Error("PROJECT_NATIVE_BUILD_LINK_DENIED");
    cursor = path.dirname(cursor);
  }
  await fs.mkdir(destination, { recursive: true });
  const compiler = path.join(
    process.env.SystemRoot,
    "Microsoft.NET/Framework64/v4.0.30319/csc.exe",
  );
  const output = path.join(destination, "ProjectJobHost.exe");
  const existing = await fs.lstat(output).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (existing && (!existing.isFile() || existing.isSymbolicLink()))
    throw new Error("PROJECT_NATIVE_BUILD_LINK_DENIED");
  const result = spawnSync(
    compiler,
    [
      "/nologo",
      "/target:exe",
      "/platform:anycpu",
      "/optimize+",
      "/warnaserror+",
      "/reference:System.Web.Extensions.dll",
      `/out:${output}`,
      path.join(feature, "native/windows/ProjectJobHost.cs"),
    ],
    { windowsHide: true, timeout: 30000, encoding: "utf8", maxBuffer: 65536 },
  );
  if (result.status !== 0) throw new Error("PROJECT_NATIVE_BUILD_FAILED");
  process.stdout.write("Built the Windows owned-process Job Object host.\n");
}
