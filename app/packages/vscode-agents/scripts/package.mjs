import { requireTool } from "./tooling.mjs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { audit } from "./audit-vsix.mjs";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { require } = requireTool("@vscode/vsce");
const manifest = JSON.parse(
  (await import("node:fs")).readFileSync(join(root, "package.json"), "utf8"),
);
const outputIndex = process.argv.indexOf("--output");
if (outputIndex !== -1 && !process.argv[outputIndex + 1])
  throw new Error("AMBLE_VSIX_OUTPUT_REQUIRED");
const target =
  outputIndex === -1
    ? join(root, "artifacts", `${manifest.name}-${manifest.version}.vsix`)
    : resolve(process.argv[outputIndex + 1]);
if (existsSync(target)) throw new Error("AMBLE_VSIX_CANDIDATE_EXISTS");
mkdirSync(dirname(target), { recursive: true });
const cli = join(dirname(require.resolve("@vscode/vsce/package.json")), "vsce");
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
else await audit(target);
