// Public, dependency-free entry point shared by app tests and repository auditing.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { probeBraces } from "./braces.mjs";
import { probeForge } from "./forge.mjs";

export { bracesCases, bracesContext, probeBraces } from "./braces.mjs";
export { probeForge } from "./forge.mjs";

export function probeBackport(name, directory) {
  if (name === "braces") return probeBraces(directory);
  if (name === "node-forge") return probeForge(directory);
  throw new Error("Unknown security backport probe");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 4)
    throw new Error("Expected package name and absolute package directory");
  if (!path.isAbsolute(process.argv[3]))
    throw new Error("Probe package directory must be absolute");
  probeBackport(process.argv[2], process.argv[3]);
}
