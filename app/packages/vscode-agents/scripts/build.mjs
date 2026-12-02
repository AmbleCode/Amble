import { requireTool } from "./tooling.mjs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { build } = requireTool("esbuild").module;
// Standalone Agents bundles presentation and API validation only. Never runs a Studio export.
const result = await build({
  absWorkingDir: root,
  entryPoints: ["src/extension.ts"],
  outfile: "dist/extension.cjs",
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["vscode"],
  metafile: true,
  sourcemap: false,
  legalComments: "inline",
});
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const inputs = Object.fromEntries(
  Object.keys(result.metafile.inputs).map((path) => [
    path,
    hash(readFileSync(resolve(root, path))),
  ]),
);
mkdirSync(join(root, "dist"), { recursive: true });
writeFileSync(
  join(root, "dist/build-inputs.json"),
  JSON.stringify(
    { inputs, outputSha256: hash(readFileSync(join(root, "dist/extension.cjs"))) },
    null,
    2,
  ),
);
writeFileSync(
  join(root, "THIRD-PARTY-NOTICES.txt"),
  "Amble Agents contains original Amble presentation code. Host services and SDK runtime are supplied by the separately installed Amble extension. No third-party runtime module is bundled.\n",
);
for (const path of Object.keys(result.metafile.inputs))
  if (path.includes("node_modules")) throw new Error("AMBLE_AGENTS_UNREVIEWED_RUNTIME_DEPENDENCY");
