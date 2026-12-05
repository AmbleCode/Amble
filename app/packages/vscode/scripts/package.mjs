import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { auditVsix } from "./audit-vsix.mjs";
import { studioExportEvidence } from "./build-evidence.mjs";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
studioExportEvidence(
  resolve(root, "../../.."),
  process.env.AMBLE_VSCODE_BUILD_EVIDENCE_DIRECTORY ??
    process.env.LYRE_VSCODE_BUILD_EVIDENCE_DIRECTORY,
);
const require = createRequire(import.meta.url);
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
mkdirSync(join(root, "artifacts"), { recursive: true });
const cli = join(dirname(require.resolve("@vscode/vsce/package.json")), "vsce");
const outputIndex = process.argv.indexOf("--output");
if (outputIndex !== -1 && !process.argv[outputIndex + 1])
  throw new Error("AMBLE_VSIX_OUTPUT_REQUIRED");
const target =
  outputIndex === -1
    ? join(root, "artifacts", `${manifest.name}-${manifest.version}.vsix`)
    : resolve(process.argv[outputIndex + 1]);
if (existsSync(target)) throw new Error("AMBLE_VSIX_CANDIDATE_EXISTS");
mkdirSync(dirname(target), { recursive: true });
const environment = Object.fromEntries(
  Object.entries(process.env).filter(([key]) =>
    [
      "PATH",
      "Path",
      "SystemRoot",
      "SYSTEMROOT",
      "WINDIR",
      "TEMP",
      "TMP",
      "HOME",
      "USERPROFILE",
      "APPDATA",
      "LOCALAPPDATA",
      "COMSPEC",
      "ComSpec",
      "PATHEXT",
      "EXPO_PUBLIC_SUPABASE_URL",
      "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      "AMBLE_VSCODE_BUILD_EVIDENCE_DIRECTORY",
    ].includes(key),
  ),
);
const result = spawnSync(process.execPath, [cli, "package", "--no-dependencies", "--out", target], {
  cwd: root,
  stdio: "inherit",
  env: environment,
  windowsHide: true,
});
if (result.status !== 0) process.exitCode = result.status ?? 1;
else {
  const receipt = await auditVsix(target);
  console.log(
    `VSIX ready: ${target}; exact inventory/privacy/build audit passed (${receipt.sha256}).`,
  );
}
