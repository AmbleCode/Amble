// Amble-only entries for postinstall-patches.mjs, kept out of that file so changes
// to it stay small. The entries have the same shape as `patchedPackages` there.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function ambleExtraPatches() {
  return [
    // Quote the Xcode project directory: the unquoted basename word-splits on
    // `/Volumes/New Volume`, so the app.config phase exits without embedding the
    // Expo manifest and expo-linking cannot resolve the scheme on first load.
    // In Expo SDK 57+, upstream get-app-config-ios.sh already quotes "$PROJECT_DIR".
    ...(existsSync("node_modules/expo-constants/package.json") &&
    JSON.parse(readFileSync("node_modules/expo-constants/package.json", "utf8")).version.startsWith(
      "18.",
    )
      ? [
          {
            nodeModulesPath: "node_modules/expo-constants",
            patchPrefix: "expo-constants+",
            version: "18.0.13",
          },
        ]
      : []),
    // The default entries for these two name the workspace-local copies. This lockfile hoists both to
    // the root, where those entries are skipped without a message.
    {
      nodeModulesPath: "node_modules/@opencode-ai/sdk",
      patchPrefix: "@opencode-ai+sdk+",
      version: "1.14.46",
    },
    {
      nodeModulesPath: "node_modules/node-pty",
      patchPrefix: "node-pty+",
      version: "1.2.0-beta.15",
    },
    // GHSA-vfj7-8cjw-p6xm: bound brace parser/AST nesting (local backport; see
    // scripts/lib/security-backports). `version` pins the patch to the release it was made for.
    {
      nodeModulesPath: "node_modules/braces",
      patchPrefix: "braces+",
      version: "3.0.3",
    },
    // Packaging: refuse an incomplete production dependency collection, and the NSIS uninstaller
    // self-rename escape. Pinned: the MAS builder contract and the installer tests name this release.
    {
      nodeModulesPath: "node_modules/app-builder-lib",
      patchPrefix: "app-builder-lib+",
      version: "26.18.0",
    },
    // decode-uri-component 0.5.1 (GHSA-qr28-fpjm-wq7f) is ESM-shaped and stops decoding `+`;
    // keep query-string 7's 0.2.x behavior. Same patch as the repository root's pnpm copy.
    {
      nodeModulesPath: "node_modules/query-string",
      patchPrefix: "query-string+",
      version: "7.1.3",
    },
  ];
}

// Refuse drift before applying a version-pinned patch.
export function assertPinnedVersions(installedPackages) {
  for (const { nodeModulesPath, version } of installedPackages) {
    if (!version) continue;
    const installed = JSON.parse(readFileSync(join(nodeModulesPath, "package.json"), "utf8"));
    if (installed.version !== version) {
      throw new Error(`postinstall-patches: expected ${nodeModulesPath}@${version}`);
    }
  }
}
