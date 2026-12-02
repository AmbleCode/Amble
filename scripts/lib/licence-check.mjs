// Licence and notice rules for this repository. Used by scripts/check-licences.mjs. An exception
// belongs here with its reason, in a change that explains it. Dependency rules read the licence
// that package-lock.json records; they do not open the dependency's own files.

const PROJECT_LICENSE = "Apache-2.0";

const REQUIRED_FILES = [
  "LICENSE",
  "NOTICE",
  "app/LICENSE",
  "app/MODIFICATIONS.md",
  "legal/third-party-notices.txt",
];

const NOTICE_LINES = [
  "Copyright 2026 Amble Contributors",
  "see app/LICENSE",
  "app/MODIFICATIONS.md",
  "This product includes software developed for the Sim project.",
  "This software contains code derived from the Puppeteer project",
];

// Copies of app/LICENSE that must stay byte for byte the same.
const APP_LICENSE_COPIES = [
  /^app\/packages\/(cli|client|highlight|plugin|protocol|relay|server)\/LICENSE$/,
  /^app\/plugin-examples\/modal-ui\/LICENSE$/,
  /^app\/plugin-examples\/[^/]+\/(licenses\/)?(LICENSE-PASEO|Paseo-APACHE-2\.0)\.txt$/,
];
const APP_LICENSE_FIRST_LINE = "Copyright (c) 2025-present Mohamed Boudra";

// package.json files of third-party code. `undefined` means the manifest declares no licence.
const MANIFEST_EXCEPTIONS = [
  // Speechmatics expo-two-way-audio and its examples.
  { path: /^app\/packages\/expo-two-way-audio\/package\.json$/, allowed: ["MIT"] },
  { path: /^app\/packages\/expo-two-way-audio\/examples\//, allowed: [undefined, "MIT"] },
  // Software Mansion react-native-enriched-markdown and its prebuilt module markers.
  { path: /^app\/packages\/react-native-enriched-markdown\/package\.json$/, allowed: ["MIT"] },
  { path: /^app\/packages\/react-native-enriched-markdown\/lib\//, allowed: [undefined, "MIT"] },
  // Carries the VSCodium licence and mark.
  { path: /^app\/extensions\/vscodium-ide\/package\.json$/, allowed: ["MIT"] },
];

// Package folders whose own LICENSE file is not a copy of the repository LICENSE.
const PACKAGE_LICENSE_EXCEPTIONS = new Set([
  "app/extensions/vscodium-ide/LICENSE", // VSCodium, MIT
  "app/extensions/terminal-appearance/LICENSE", // Apache-2.0 text as adopted with its source
  "app/plugin-examples/modal-ui/LICENSE", // copy of app/LICENSE, checked above
]);

const ALLOWED_DEPENDENCY_LICENSES = new Set([
  "0BSD",
  "Apache-2.0",
  "BlueOak-1.0.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "CC-BY-4.0",
  "CC0-1.0",
  "ISC",
  "MIT",
  "OFL-1.1",
  "Python-2.0",
  "Unlicense",
  "Zlib",
]);

// Reviewed packages whose recorded licence is outside the list above. `devOnly` entries must stay
// development dependencies. `undefined` means the lockfile records no licence.
const DEPENDENCY_EXCEPTIONS = [
  { name: /^@anthropic-ai\/claude-agent-sdk/, license: /^SEE LICENSE IN/ }, // proprietary
  { name: /^@vscode\/vsce-sign/, license: /^SEE LICENSE IN/, devOnly: true }, // proprietary
  { name: /^@img\/sharp-/, license: /LGPL-3\.0-or-later/ }, // libvips
  { name: /^(lightningcss|@resvg\/resvg-js)(-|$)/, license: /^MPL-2\.0$/ },
  { name: /^@expo\/(logger|steps)$/, license: /^BUSL-1\.1$/, devOnly: true }, // build tooling
  {
    name: /^(binaryextensions|editions|istextorbinary|textextensions|version-range)$/,
    license: /^Artistic-2\.0$/,
    devOnly: true,
  },
  { name: /^jsonify$/, license: /^Public Domain$/, devOnly: true },
  { name: /^spdx-exceptions$/, license: /^CC-BY-3\.0$/, devOnly: true },
  { name: /^truncate-utf8-bytes$/, license: /^WTFPL$/, devOnly: true },
  { name: /^readline$/, license: /^BSD$/ },
  {
    // No licence field in the lockfile.
    name: /^(@segment\/loosely-validate-event|exit|golden-fleece|jsesc|khroma|limiter|prelude-ls|qrcode-terminal|requireg)$/,
    license: undefined,
  },
];

// Wording left over from earlier terms. Paths below legitimately contain it.
const LEFTOVERS = [
  { label: "PolyForm", pattern: /polyform/i },
  { label: "Source License", pattern: /Source License/ },
  { label: "UNLICENSED", pattern: /\bUNLICENSED\b/ },
  { label: "SEE LICENSE IN", pattern: /SEE LICENSE IN/ },
  {
    label: "proprietary declaration for this project",
    pattern: /\b(Amble|Lyre)(\\?['’]s)? [^.\n]{0,40}code is proprietary/i,
  },
];

const LEFTOVER_EXCEPTIONS = [
  // Third-party licence texts and notices.
  /^legal\/licenses\//,
  /^app\/extensions\/video-editor\/vendor\/ThirdPartyNotices-onnxruntime\.txt$/,
  // Generated dependency attribution, which quotes dependency licence fields.
  /(^|\/)third-party-notices(\.generated)?\.txt$/,
  /^app\/packages\/app\/src\/features\/account-billing\/legal\/legal-text\.generated\.ts$/,
  /^legal\/dependency-[a-z-]+\.json$/,
  // Licence metadata of third-party agent packages that the host installs.
  /\/provider-install\/assets\/[a-z]+\.json$/,
  // Test input for the plugin licence rule.
  /^app\/packages\/server\/src\/server\/plugins\/managed-source\/license\.test\.ts$/,
  // A pronunciation dictionary that contains the word.
  /\/kokoro\/vendor\/dictionaries\//,
  // These rules.
  /^scripts\/lib\/licence-check\.mjs$/,
];

// Third-party notices stay in the leftover scan for a declaration about this project's own code.
const ALWAYS_SCANNED = new Set(["proprietary declaration for this project"]);

const isBinary = (buf) => buf.subarray(0, 8000).includes(0);
const normalise = (text) => text.replace(/\r\n/g, "\n");

function expressionAllowed(expression) {
  return expression
    .replace(/[()]/g, "")
    .split(/ OR /)
    .some((choice) =>
      choice.split(/ AND /).every((id) => ALLOWED_DEPENDENCY_LICENSES.has(id.trim())),
    );
}

function dependencyProblems(path, lock) {
  const problems = [];
  for (const [key, entry] of Object.entries(lock.packages ?? {})) {
    if (entry.link) continue;
    const license = typeof entry.license === "string" ? entry.license : undefined;
    if (!key.includes("node_modules/")) {
      // A workspace of this repository.
      if (license && /UNLICENSED|SEE LICENSE IN/.test(license))
        problems.push(`${path}: workspace "${key || "."}" records the licence "${license}"`);
      continue;
    }
    if (license && expressionAllowed(license)) continue;
    const name = entry.name ?? key.slice(key.lastIndexOf("node_modules/") + 13);
    const excepted = DEPENDENCY_EXCEPTIONS.some(
      (rule) =>
        rule.name.test(name) &&
        (rule.license === undefined ? license === undefined : rule.license.test(license ?? "")) &&
        (!rule.devOnly || entry.dev === true),
    );
    if (!excepted)
      problems.push(
        `${path}: dependency ${name}@${entry.version} has the licence "${license ?? "(none)"}"` +
          `${entry.dev ? " (development)" : ""}, which is not allowed or reviewed`,
      );
  }
  return problems;
}

/**
 * `paths` are repository-relative with forward slashes; `read(path)` returns a Buffer.
 * Returns one string per problem.
 */
export function checkLicences({ paths, read }) {
  const problems = [];
  const present = new Set(paths);
  const text = (path) => normalise(read(path).toString("utf8"));

  for (const path of REQUIRED_FILES)
    if (!present.has(path)) problems.push(`${path}: required file is missing`);

  const rootLicense = present.has("LICENSE") ? text("LICENSE") : "";
  if (
    rootLicense &&
    !(
      /Apache License\s+Version 2\.0, January 2004/.test(rootLicense) &&
      rootLicense.includes("END OF TERMS AND CONDITIONS") &&
      rootLicense.includes("Copyright 2026 Amble Contributors")
    )
  )
    problems.push("LICENSE: not the Apache-2.0 text with the project copyright line");

  if (present.has("NOTICE")) {
    const notice = text("NOTICE");
    for (const line of NOTICE_LINES)
      if (!notice.includes(line)) problems.push(`NOTICE: missing "${line}"`);
  }

  const appLicense = present.has("app/LICENSE") ? text("app/LICENSE") : "";
  if (appLicense && !appLicense.startsWith(APP_LICENSE_FIRST_LINE))
    problems.push("app/LICENSE: the original copyright line is missing");

  for (const path of paths) {
    if (path.includes("node_modules/")) continue;
    const base = path.slice(path.lastIndexOf("/") + 1);

    if (appLicense && APP_LICENSE_COPIES.some((re) => re.test(path)) && text(path) !== appLicense)
      problems.push(`${path}: differs from app/LICENSE`);

    if (/^EULA[^/]*\.(md|txt|html)$/i.test(base))
      problems.push(`${path}: an end-user agreement does not belong in this repository`);

    if (
      /^app\/(extensions|plugin-examples)\/[^/]+\/LICENSE(\.txt)?$|^app\/packages\/vscode[^/]*\/LICENSE(\.txt)?$/.test(
        path,
      ) &&
      !PACKAGE_LICENSE_EXCEPTIONS.has(path) &&
      text(path) !== rootLicense
    )
      problems.push(`${path}: differs from the repository LICENSE`);

    if (base === "package.json") {
      const declared = JSON.parse(text(path)).license;
      const allowed = MANIFEST_EXCEPTIONS.find((rule) => rule.path.test(path))?.allowed ?? [
        PROJECT_LICENSE,
      ];
      if (!allowed.includes(declared))
        problems.push(`${path}: licence "${declared ?? "(none)"}" is not allowed here`);
    }

    if (base === "package-lock.json") {
      problems.push(...dependencyProblems(path, JSON.parse(text(path))));
      continue;
    }

    const buf = read(path);
    if (isBinary(buf)) continue;
    const content = buf.toString("utf8");
    if (
      appLicense &&
      content.startsWith(APP_LICENSE_FIRST_LINE) &&
      content.includes("Portions of this software are licensed as follows") &&
      normalise(content) !== appLicense
    )
      problems.push(`${path}: an altered copy of app/LICENSE`);

    const excepted = LEFTOVER_EXCEPTIONS.some((re) => re.test(path));
    for (const { label, pattern } of LEFTOVERS) {
      if (excepted && (!ALWAYS_SCANNED.has(label) || path.startsWith("scripts/"))) continue;
      if (pattern.test(content)) problems.push(`${path}: contains leftover wording: ${label}`);
    }
  }
  return problems;
}
