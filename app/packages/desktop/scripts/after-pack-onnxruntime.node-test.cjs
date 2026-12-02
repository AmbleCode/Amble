const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pruneOnnxRuntime } = require("./after-pack.js");

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "amble-onnx-prune-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bin = path.join(root, "onnxruntime-node", "bin", "napi-v6");
  for (const platform of ["darwin", "linux", "win32"]) {
    for (const arch of ["x64", "arm64"]) {
      fs.mkdirSync(path.join(bin, platform, arch), { recursive: true });
      fs.writeFileSync(
        path.join(bin, platform, arch, "onnxruntime_binding.node"),
        `${platform}-${arch}`,
      );
    }
  }
  fs.mkdirSync(path.join(root, "onnxruntime-node", "dist"));
  fs.writeFileSync(path.join(root, "onnxruntime-node", "dist", "index.js"), "// runtime js\n");
  const tree = () => {
    const found = [];
    for (const entry of fs.readdirSync(bin, { withFileTypes: true, recursive: true }))
      if (entry.isFile())
        found.push(
          path.relative(bin, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"),
        );
    return found.sort();
  };
  return { root, bin, tree };
}

for (const [platform, arch] of [
  ["win32", "x64"],
  ["win32", "arm64"],
  ["darwin", "arm64"],
  ["darwin", "x64"],
  ["linux", "x64"],
  ["linux", "arm64"],
]) {
  test(`${platform}/${arch} keeps only its own onnxruntime-node binding`, (t) => {
    const f = fixture(t);
    pruneOnnxRuntime(f.root, platform, arch);
    assert.deepEqual(f.tree(), [`${platform}/${arch}/onnxruntime_binding.node`]);
    assert.equal(
      fs.readFileSync(path.join(f.bin, platform, arch, "onnxruntime_binding.node"), "utf8"),
      `${platform}-${arch}`,
    );
    assert.equal(fs.existsSync(path.join(f.root, "onnxruntime-node", "dist", "index.js")), true);
  });
}

test("a missing onnxruntime-node or a layout without this target's slice is left untouched", (t) => {
  const absent = fs.mkdtempSync(path.join(os.tmpdir(), "amble-onnx-absent-"));
  t.after(() => fs.rmSync(absent, { recursive: true, force: true }));
  assert.doesNotThrow(() => pruneOnnxRuntime(absent, "win32", "x64"));
  const f = fixture(t);
  const before = f.tree();
  pruneOnnxRuntime(f.root, "freebsd", "x64");
  pruneOnnxRuntime(f.root, "win32", "ia32");
  assert.deepEqual(f.tree(), before);
});
