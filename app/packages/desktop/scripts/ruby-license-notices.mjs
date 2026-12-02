import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const policyRoot = fileURLToPath(
  new URL("./fastlane-policies/ruby-3.3.12-fastlane-2.242.0/ruby-notices/", import.meta.url),
);
const approvedDigest = "7214baaa842654867d11da4181a03862c7858edf17c5a12c16b6e659b680dc2a";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

function ordinary(root, relative) {
  const base = lstatSync(root);
  if (!base.isDirectory() || base.isSymbolicLink()) throw new Error("Linked Ruby notice root");
  let current = root;
  for (const part of relative.split("/")) {
    if (!part || part === "." || part === "..") throw new Error("Unsafe Ruby notice path");
    current = path.join(current, part);
    if (lstatSync(current).isSymbolicLink()) throw new Error("Linked Ruby notice input");
  }
  if (!lstatSync(current).isFile()) throw new Error("Ruby notice input is not a file");
  return readFileSync(current);
}

export function parseRubyGemMetadata(rubyExecutable, sources) {
  const program = fileURLToPath(new URL("./ruby-gem-metadata.rb", import.meta.url));
  const result = execFileSync(rubyExecutable, ["--disable-gems", "-rripper", "-rjson", program], {
    input: JSON.stringify(sources),
    encoding: "utf8",
    maxBuffer: 8 * 1024 ** 2,
    env: { ...process.env, RUBYOPT: "", RUBYLIB: "" },
  });
  return JSON.parse(result);
}

function assertGemMetadata(item, fields) {
  if (
    fields.invalid ||
    fields.name.length !== 1 ||
    fields.name[0] !== item.name ||
    fields.version.length !== 1 ||
    fields.version[0] !== item.version ||
    fields.license.length !== 0 ||
    fields.licenses.length !== 1 ||
    !Array.isArray(fields.licenses[0]) ||
    JSON.stringify([...fields.licenses[0]].sort()) !==
      JSON.stringify([...item.declaredLicenses].sort()) ||
    fields.platform.length > 1 ||
    (fields.platform.length === 1 &&
      fields.platform[0] !== "ruby" &&
      fields.platform[0]?.rubyPlatformConstant !== true)
  )
    throw new Error(`Ruby gem notice identity/license/platform changed: ${item.key}`);
}

/** Exact notice recovery only; no gemspec evaluation, network access or runtime writes. */
export function readRubyLicenseNotices(
  rubyRoot,
  rubyVersion,
  sourceRoot = policyRoot,
  rubyExecutable = path.join(rubyRoot, "bin", process.platform === "win32" ? "ruby.exe" : "ruby"),
) {
  const policy = JSON.parse(ordinary(sourceRoot, "policy.json"));
  if (hash(JSON.stringify(policy)) !== approvedDigest || rubyVersion !== policy.rubyVersion)
    throw new Error("Unreviewed Ruby notice policy/version");
  const load = (item) => {
    if (!/^texts\/[a-f0-9]{64}\.txt$/.test(item.file)) throw new Error("Unsafe notice asset");
    const bytes = ordinary(sourceRoot, item.file);
    if (hash(bytes) !== item.sha256 || bytes.length !== item.bytes)
      throw new Error("Ruby notice asset changed");
    return { ...item, bytes };
  };
  const core = policy.core.map(load);
  const gems = new Map();
  const specs = path.join(rubyRoot, "lib", "ruby", "gems", "3.3.0", "specifications");
  let ancestor = rubyRoot;
  for (const part of ["", "lib", "ruby", "gems", "3.3.0", "specifications"]) {
    ancestor = part ? path.join(ancestor, part) : ancestor;
    const stat = lstatSync(ancestor);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Linked Ruby gem specs");
  }
  const available = new Map();
  for (const suffix of ["", "/default"]) {
    const directory = specs + suffix;
    const stat = lstatSync(directory, { throwIfNoEntry: false });
    if (!stat) continue;
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Linked Ruby gem specs");
    for (const filename of readdirSync(directory).filter((name) => name.endsWith(".gemspec"))) {
      const key = filename.slice(0, -8);
      if (available.has(key)) throw new Error("Duplicate Ruby gem specification");
      available.set(key, ordinary(directory, filename).toString("utf8"));
    }
  }
  const selected = policy.gems.filter((item) => available.has(item.key));
  const metadata = parseRubyGemMetadata(
    rubyExecutable,
    selected.map((item) => available.get(item.key)),
  );
  if (!Array.isArray(metadata) || metadata.length !== selected.length)
    throw new Error("Invalid Ruby metadata parser result");
  for (let index = 0; index < selected.length; index++) {
    const item = selected[index],
      fields = metadata[index];
    assertGemMetadata(item, fields);
    gems.set(item.key, { ...item, texts: item.texts.map(load) });
  }
  return { rubyVersion, policyDigest: approvedDigest, core, gems };
}
