import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const prepared = join(dirname(fileURLToPath(import.meta.url)), "runtime-licenses");
const filenames = [
  "LICENSE",
  "LICENSE.txt",
  "LICENSE.md",
  "LICENSE.markdown",
  "LICENCE",
  "LICENCE.txt",
  "LICENCE.md",
  "license",
  "license.txt",
  "license.md",
  "COPYING",
  "COPYING.txt",
  "License.md",
  "LICENSE-MIT",
  "LICENSE-MIT.txt",
];

/** Exact source-owned notice recovery; never infer a new dependency's license. */
export function readRuntimeLicense(directory, pkg, pinsDirectory = prepared) {
  const filename = filenames.find((name) => existsSync(join(directory, name)));
  if (filename) return readFileSync(join(directory, filename), "utf8");
  const pins = JSON.parse(readFileSync(join(pinsDirectory, "index.json"), "utf8"));
  if (pins.version !== 1 || !Array.isArray(pins.packages))
    throw new Error("AMBLE_STUDIO_LICENSE_PINS_INVALID");
  const matches = pins.packages.filter(
    (pin) => pin.name === pkg.name && pin.version === pkg.version,
  );
  if (matches.length !== 1) throw new Error("AMBLE_STUDIO_DEPENDENCY_LICENSE_MISSING");
  const pin = matches[0];
  if (
    pin.license !== pkg.license ||
    pin.installedManifestSha256 !== hash(JSON.stringify(pkg)) ||
    !/^[a-f0-9]{64}\.txt$/.test(pin.file) ||
    pin.file !== pin.sha256 + ".txt"
  )
    throw new Error("AMBLE_STUDIO_LICENSE_IDENTITY_CHANGED");
  const text = readFileSync(join(pinsDirectory, pin.file));
  if (hash(text) !== pin.sha256) throw new Error("AMBLE_STUDIO_LICENSE_TEXT_CHANGED");
  return `${pkg.name}@${pkg.version}\nLicense source: ${pin.source}\n\n${text.toString("utf8")}`;
}
