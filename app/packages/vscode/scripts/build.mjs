import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve, relative, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildStudioAssets } from "./build-studio.mjs";
import { readRuntimeLicense } from "./runtime-license.mjs";
import { buildExtensionRuntime } from "./build-runtime.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repository = resolve(root, "../../..");
const packages = resolve(root, "..");
const result = await buildExtensionRuntime(root, packages);
await buildStudioAssets();
mkdirSync(join(root, "dist"), { recursive: true });
writeFileSync(join(root, "dist/build-inputs.json"), JSON.stringify(result.metafile, null, 2));

// Inventory only runtime modules retained by the bundler, never the development tree.
const notices = [
  "Amble for VS Code — third-party notices",
  "The client, protocol, relay and local connection helpers are adapted from Paseo.",
  readFileSync(join(repository, "NOTICE"), "utf8"),
  readFileSync(join(repository, "legal/licenses/paseo.txt"), "utf8"),
  readFileSync(join(repository, "app/MODIFICATIONS.md"), "utf8"),
];
const roots = new Map();
function retainedPackage(input) {
  let directory = dirname(resolve(root, input));
  while (directory !== dirname(directory)) {
    const manifest = join(directory, "package.json");
    if (existsSync(manifest)) {
      const pkg = JSON.parse(readFileSync(manifest, "utf8"));
      if (pkg.name) return { directory, pkg };
    }
    directory = dirname(directory);
  }
  throw new Error("Retained runtime dependency has no named package.");
}
for (const output of Object.values(result.metafile.outputs)) {
  for (const [input, details] of Object.entries(output.inputs)) {
    if (!details.bytesInOutput || !input.replaceAll("\\", "/").includes("node_modules/")) continue;
    const { directory, pkg } = retainedPackage(input);
    roots.set(directory, pkg);
  }
}
for (const [directory, pkg] of [...roots].sort((a, b) => a[1].name.localeCompare(b[1].name))) {
  notices.push(
    `\n${pkg.name}@${pkg.version} (${pkg.license ?? "see license text"})\n`,
    readRuntimeLicense(directory, pkg),
  );
}
writeFileSync(join(root, "THIRD-PARTY-NOTICES.txt"), notices.join("\n\n"));
console.log(
  `Built ${relative(repository, join(root, "dist/extension.cjs"))}; ${roots.size} runtime dependency notices.`,
);
