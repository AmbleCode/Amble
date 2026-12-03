const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { resolveVSCodeRouterOverlay } = require("./vscode-studio-metro.cjs");
const sourceRoot = path.resolve("packages/app/src");
const resolved = {
  type: "sourceFile",
  filePath: path.resolve("node_modules/expo-router/build/getLinkingConfig.js"),
};
const context = { originModulePath: path.join(sourceRoot, "entry.ts") };

test("VS Code linking delegates the real original without resolving itself recursively", () => {
  const wrapped = resolveVSCodeRouterOverlay(context, resolved, "web", "vscode", sourceRoot);
  assert.equal(
    wrapped.filePath,
    path.join(
      sourceRoot,
      "features/app-development/vscode-studio/composition/router-linking.vscode.ts",
    ),
  );
  assert.equal(
    resolveVSCodeRouterOverlay(
      { originModulePath: wrapped.filePath },
      resolved,
      "web",
      "vscode",
      sourceRoot,
    ),
    resolved,
  );
});
test("ordinary web, native and unrelated module resolution stays unchanged", () => {
  assert.equal(resolveVSCodeRouterOverlay(context, resolved, "web", "web", sourceRoot), resolved);
  assert.equal(
    resolveVSCodeRouterOverlay(context, resolved, "android", "vscode", sourceRoot),
    resolved,
  );
  const other = { type: "sourceFile", filePath: path.join(sourceRoot, "other.ts") };
  assert.equal(resolveVSCodeRouterOverlay(context, other, "web", "vscode", sourceRoot), other);
});
test("VS Code retains the native navigation hook without changing ordinary web history", () => {
  const hook = {
    type: "sourceFile",
    filePath: path.resolve("node_modules/expo-router/build/fork/useLinking.js"),
  };
  assert.equal(
    resolveVSCodeRouterOverlay(context, hook, "web", "vscode", sourceRoot).filePath,
    hook.filePath.replace(/\.js$/, ".native.js"),
  );
  assert.equal(resolveVSCodeRouterOverlay(context, hook, "web", "web", sourceRoot), hook);
});
