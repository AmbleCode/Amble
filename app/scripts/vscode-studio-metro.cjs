const path = require("node:path");

// Retain Expo's original module for the wrapper's own delegation import.
function resolveVSCodeRouterOverlay(context, resolved, platform, overlay, sourceRoot) {
  if (platform !== "web" || overlay !== "vscode" || resolved.type !== "sourceFile") return resolved;
  const original = resolved.filePath.replaceAll("\\", "/");
  if (original.endsWith("/expo-router/build/fork/useLinking.js")) {
    return {
      type: "sourceFile",
      filePath: resolved.filePath.replace(/useLinking\.js$/, "useLinking.native.js"),
    };
  }
  const wrapper = path.join(
    sourceRoot,
    "features/app-development/vscode-studio/composition/router-linking.vscode.ts",
  );
  if (
    original.endsWith("/expo-router/build/getLinkingConfig.js") &&
    context.originModulePath !== wrapper
  ) {
    return { type: "sourceFile", filePath: wrapper };
  }
  return resolved;
}

module.exports = { resolveVSCodeRouterOverlay };
