import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { lstat, readFile, readdir, realpath, mkdtemp, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export const pristineStockArm64Files = Object.freeze(
  [
    {
      name: "libonnxruntime.1.31.1.dylib",
      bytes: 45331560,
      sha256: "9a362365243b56da98a2ad65128a32d6f8066d1f39ce697e0fce997adf0586dc",
      mode: 420,
    },
    {
      name: "libonnxruntime.1.dylib",
      bytes: 45331560,
      sha256: "9a362365243b56da98a2ad65128a32d6f8066d1f39ce697e0fce997adf0586dc",
      mode: 420,
    },
    {
      name: "onnxruntime_binding.node",
      bytes: 323512,
      sha256: "95ab5698fbcb34d035ea98266156ad5a06b76d0ee739ea42d660df6901df390a",
      mode: 420,
    },
  ].map((row) => Object.freeze(row)),
);

// Preserves only the exact reviewed official stock ARM leaf; never deletes it.
export async function quarantinePristineArm64Onnx({
  target,
  packageDirectory,
  evidenceDirectory,
  runtimeDirectory,
  expectedDescriptorSha256,
}) {
  if (target !== "darwin-arm64") throw new Error("ONNX_QUARANTINE_TARGET_INVALID");
  const require = createRequire(import.meta.url);
  const { assertTarget, assertUnlinked } = require(path.join(runtimeDirectory, "integrity.cjs"));
  const descriptorPath = path.join(runtimeDirectory, "source.json");
  assertUnlinked(descriptorPath);
  const descriptorBytes = await readFile(descriptorPath);
  if (
    !/^[a-f0-9]{64}$/.test(expectedDescriptorSha256 ?? "") ||
    createHash("sha256").update(descriptorBytes).digest("hex") !== expectedDescriptorSha256
  )
    throw new Error("ONNX_QUARANTINE_CONTROL_HASH_MISMATCH");
  assertTarget(target, JSON.parse(descriptorBytes)); // Pending denies before moving anything.
  const manifestPath = path.join(packageDirectory, "package.json");
  assertUnlinked(manifestPath);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  if (manifest.name !== "onnxruntime-node" || manifest.version !== "1.31.1")
    throw new Error("ONNX_BINDING_VERSION_UNQUALIFIED");
  const stock = path.join(packageDirectory, "bin/napi-v6/darwin/arm64");
  async function verify(directory) {
    assertUnlinked(directory);
    if (
      (await readdir(directory)).sort().join(",") !==
      pristineStockArm64Files
        .map((row) => row.name)
        .sort()
        .join(",")
    )
      throw new Error("ONNX_STOCK_INVENTORY_MISMATCH");
    const observed = [];
    for (const row of pristineStockArm64Files) {
      const file = path.join(directory, row.name);
      assertUnlinked(file);
      const info = await lstat(file);
      if (
        !info.isFile() ||
        (info.mode & 0o7777) !== row.mode ||
        info.size !== row.bytes ||
        createHash("sha256")
          .update(await readFile(file))
          .digest("hex") !== row.sha256
      )
        throw new Error("ONNX_STOCK_HASH_MISMATCH");
      observed.push({ ...row, inode: info.ino, device: info.dev });
    }
    return observed;
  }
  await verify(stock);
  assertUnlinked(evidenceDirectory);
  const parent = await realpath(evidenceDirectory);
  const reserved = await mkdtemp(path.join(parent, "stock-onnx-arm64-quarantine-"));
  assertUnlinked(reserved);
  const preserved = path.join(reserved, "arm64");
  // Same-volume directory rename preserves file bytes/modes/inodes; EXDEV fails without deleting stock.
  const before = await verify(stock);
  await rename(stock, preserved);
  const after = await verify(preserved);
  if (JSON.stringify(before) !== JSON.stringify(after))
    throw new Error("ONNX_STOCK_RENAME_IDENTITY_MISMATCH");
  const receipt = {
    target,
    stockPath: stock,
    preservedPath: preserved,
    descriptorSha256: expectedDescriptorSha256,
    expectedStockFiles: pristineStockArm64Files,
    before,
    after,
    upstreamArchiveSha256: "d7a3de2b1bba92614abc74af909cc0ba4f4dd5347735418794edeb58cfef2d22",
    action: "verified directory rename; no deletion or overwrite",
    completed: true,
  };
  await writeFile(
    path.join(reserved, "quarantine-receipt.json"),
    JSON.stringify(receipt, null, 2) + "\n",
    { flag: "wx" },
  );
  return receipt;
}
