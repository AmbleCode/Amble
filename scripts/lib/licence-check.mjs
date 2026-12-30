// Licence and notice rules for this repository. Used by scripts/check-licences.mjs. An exception
// belongs here with its reason, in a change that explains it. Dependency rules read the licence
// that package-lock.json records; they do not open the dependency's own files.

import { createHash } from "node:crypto";

// Amble's own code is source available under PolyForm Shield 1.0.0. NOTICE says which folders stay
// Apache-2.0 and that third-party code keeps its own terms.
const SHIELD_ID = "LicenseRef-PolyForm-Shield-1.0.0";
// The official text, https://polyformproject.org/licenses/shield/1.0.0, byte for byte.
const SHIELD_TEXT_SHA256 = "56328093d57c87dcf2811ddcc824caf2723a07ffc332e6fbe4f9f108a2893a91";
const HOLDER = "Copyright (c) 2026 Lyre LLC, a Texas limited liability company";
const REQUIRED_NOTICE = `Required Notice: ${HOLDER}\n\n`;
const APACHE_TEXT = "LICENSES/Apache-2.0.txt";
const APACHE_BLANK = "Copyright [yyyy] [name of copyright owner]";
// Add-ons that are already released keep the line their releases carry.
const RELEASED_ADDONS = /^app\/(extensions\/[^/]+|plugin-examples\/research-marimo)\//;

// Folders that stay Apache-2.0: the packages third parties build against, the plugin examples and
// the add-ons that are released as Apache-2.0.
const APACHE_FOLDERS =
  /^app\/(packages\/(client|plugin|protocol|relay)|plugin-examples\/[^/]+|extensions\/(amble-design|amble-notebooks|amble-organization|amble-teams|code-safety|craft-anything|github-panel|terminal-appearance|video-editor))\//;

// Packages that carry Amble's work together with Paseo's, so their LICENSE holds both texts.
const MIXED_PACKAGES = /^app\/packages\/(cli|highlight|server|workflows)\//;
const MIXED_SEPARATOR =
  "\n---\n\n" +
  "Parts of this package come from the Paseo project and keep the Apache License 2.0 and the\n" +
  "copyright notice below. The terms above cover only Amble's own work.\n\n";
const VSCODE_PACKAGES = /^app\/packages\/vscode[^/]*\//;
// The native modules Amble wrote. The paseo-* modules keep what they declare.
const AMBLE_PODSPECS = /^app\/packages\/app\/modules\/amble-[^/]+\/ios\/[^/]+\.podspec$/;
const PACKAGE_LICENSE_FILES =
  /^app\/(extensions|plugin-examples)\/[^/]+\/LICENSE(\.txt)?$|^app\/packages\/vscode[^/]*\/LICENSE(\.txt)?$/;

/** The licence a package.json of this project declares, unless a manifest exception applies. */
export function projectLicence(path) {
  if (APACHE_FOLDERS.test(path)) return "Apache-2.0";
  if (MIXED_PACKAGES.test(path)) return "SEE LICENSE IN LICENSE";
  if (VSCODE_PACKAGES.test(path)) return "SEE LICENSE IN LICENSE.txt";
  return SHIELD_ID;
}

/**
 * The text a LICENSE file of this project must hold, from the root LICENSE, LICENSES/Apache-2.0.txt
 * and app/LICENSE. `undefined` for a file these rules do not cover.
 */
export function projectLicenceText(path, { root, apache, app }) {
  if (APP_LICENSE_COPIES.some((re) => re.test(path))) return app;
  if (MIXED_PACKAGES.test(path) && /^app\/packages\/[^/]+\/LICENSE$/.test(path))
    return root + MIXED_SEPARATOR + app;
  if (PACKAGE_LICENSE_FILES.test(path) && !PACKAGE_LICENSE_EXCEPTIONS.has(path)) {
    if (!APACHE_FOLDERS.test(path)) return root;
    const holder = RELEASED_ADDONS.test(path) ? "Copyright 2026 Amble Contributors" : HOLDER;
    return apache.replace(APACHE_BLANK, holder);
  }
  return undefined;
}

const REQUIRED_FILES = [
  "LICENSE",
  "NOTICE",
  "app/LICENSE",
  "app/MODIFICATIONS.md",
  APACHE_TEXT,
  "legal/third-party-notices.txt",
];

const NOTICE_LINES = [
  "Copyright (c) 2026 Lyre LLC, a Texas limited liability company",
  "Required Notice: Copyright (c) 2026 Lyre LLC, a Texas limited liability company",
  "PolyForm Shield License 1.0.0",
  "cover only Amble's own",
  "see app/LICENSE",
  "app/MODIFICATIONS.md",
  "This product includes software developed for the Sim project.",
  "This software contains code derived from the Puppeteer project",
];

// Copies of app/LICENSE that must stay byte for byte the same.
const APP_LICENSE_COPIES = [
  /^app\/packages\/(client|plugin|protocol|relay)\/LICENSE$/,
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
  // Third-party Generative UI add-on (anh-chu, ported from ComicBit), shipped with the app.
  { path: /^app\/extensions\/genui\/package\.json$/, allowed: ["Apache-2.0"] },
  // Carries the VSCodium licence and mark.
  { path: /^app\/extensions\/vscodium-ide\/package\.json$/, allowed: ["MIT"] },
];

// Package folders whose own LICENSE file is not a copy of the repository LICENSE.
const PACKAGE_LICENSE_EXCEPTIONS = new Set([
  "app/extensions/vscodium-ide/LICENSE", // VSCodium, MIT
  "app/extensions/genui/LICENSE", // third-party, Apache-2.0 as published upstream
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
  // Apache-2.0, which its package.json spells in lower case.
  { name: /^@pierre\/highlights$/, license: /^apache-2\.0$/ },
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
  { label: "Source License", pattern: /Source License/ },
  { label: "UNLICENSED", pattern: /\bUNLICENSED\b/ },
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

// Every production dependency must have its licence text in the generated inventory or be named
// in the hand-written notices. The inventory is not rebuilt here, so a new or newly flagged
// dependency is added to NOTICES and carried into the apps with
// app/scripts/sync-legal-notices.mjs.
const APP_LOCK = "app/package-lock.json";
const NOTICES = "legal/third-party-notices.txt";
const INVENTORY = "legal/dependency-inventory.json";
const ASSETS = "app/packages/app/assets/legal/";
const DOCUMENTS = "app/packages/app/src/features/account-billing/legal/documents.generated.ts";

// Licences that ask for no notice.
const NO_NOTICE_NEEDED = new Set(["0BSD", "CC0-1.0", "Unlicense"]);

// Packages that need no line of their own. `covered` is the name the notices must carry instead.
const NOTICE_EXCEPTIONS = [
  { name: /^@esbuild\//, covered: "esbuild" },
  { name: /^@msgpackr-extract\//, covered: "@msgpackr-extract/msgpackr-extract-win32-x64" },
  { name: /^@napi-rs\/canvas-/, covered: "@napi-rs/canvas-win32-x64-msvc" },
  { name: /^@img\/sharp-/, covered: "libvips" },
  // Proprietary, under Anthropic's own terms; recorded in the generated inventory.
  { name: /^@anthropic-ai\/claude-agent-sdk/ },
  // Developer tooling that the built apps do not contain.
  { name: /^@react-native\/debugger-frontend$/ },
  { name: /^@resvg\/resvg-js-/ },
];

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function names(notices, name) {
  return new RegExp(`(?<![\\w@/.-])${escapeRegExp(name)}(?![\\w/-]|\\.\\w)`, "i").test(notices);
}

function noticeProblems(lock, inventory, notices) {
  const recorded = new Map(
    inventory.packages.map((entry) => [`${entry.name}@${entry.version}`, entry]),
  );
  const missing = new Set();
  for (const [key, entry] of Object.entries(lock.packages ?? {})) {
    if (entry.link || entry.dev || !key.includes("node_modules/")) continue;
    if (NO_NOTICE_NEEDED.has(entry.license)) continue;
    const name = entry.name ?? key.slice(key.lastIndexOf("node_modules/") + 13);
    const found = recorded.get(`${name}@${entry.version}`);
    if (found?.licenseTextId || found?.noticeTextId) continue;
    const rule = NOTICE_EXCEPTIONS.find((candidate) => candidate.name.test(name));
    if (rule && (!rule.covered || names(notices, rule.covered))) continue;
    if (!names(notices, name)) missing.add(`${name}@${entry.version}`);
  }
  return [...missing].map(
    (id) => `${APP_LOCK}: ${id} has no licence text in ${INVENTORY} and is not named in ${NOTICES}`,
  );
}

// The notices the apps ship must be the ones in this repository.
function shippedNoticeProblems(present, text, read) {
  const problems = [];
  const manifest = JSON.parse(text(`${ASSETS}manifest.json`));
  const documents = text(DOCUMENTS);
  for (const [entries, pathOf] of [
    [manifest.files, (entry) => ASSETS + entry.file],
    [manifest.inputs, (entry) => entry.source],
  ]) {
    for (const entry of entries) {
      const path = pathOf(entry);
      // Some inputs are recorded under a description of their upstream source.
      if (!present.has(path)) continue;
      const hash = createHash("sha256").update(read(path)).digest("hex");
      if (hash !== entry.sha256)
        problems.push(`${ASSETS}manifest.json: ${path} no longer matches its recorded checksum`);
      else if (!documents.includes(entry.sha256))
        problems.push(`${DOCUMENTS}: the checksum recorded for ${path} is out of date`);
    }
  }
  if (!text(`${ASSETS}third-party-notices.txt`).includes(text(NOTICES).trimEnd()))
    problems.push(`${ASSETS}third-party-notices.txt: does not carry the current ${NOTICES}`);
  return problems;
}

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
      if (license && /UNLICENSED/.test(license))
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

  const inputs = [APP_LOCK, NOTICES, INVENTORY, `${ASSETS}manifest.json`, DOCUMENTS];
  if (inputs.every((path) => present.has(path))) {
    problems.push(
      ...noticeProblems(JSON.parse(text(APP_LOCK)), JSON.parse(text(INVENTORY)), text(NOTICES)),
      ...shippedNoticeProblems(present, text, read),
    );
  } else {
    for (const path of inputs)
      if (!present.has(path)) problems.push(`${path}: required file is missing`);
  }

  const rootLicense = present.has("LICENSE") ? text("LICENSE") : "";
  if (
    rootLicense &&
    !(
      rootLicense.startsWith(REQUIRED_NOTICE) &&
      createHash("sha256").update(rootLicense.slice(REQUIRED_NOTICE.length)).digest("hex") ===
        SHIELD_TEXT_SHA256
    )
  )
    problems.push("LICENSE: not the PolyForm Shield 1.0.0 text with its Required Notice line");

  const apache = present.has(APACHE_TEXT) ? text(APACHE_TEXT) : "";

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

    if (/^EULA[^/]*\.(md|txt|html)$/i.test(base))
      problems.push(`${path}: an end-user agreement does not belong in this repository`);

    const expected = appLicense
      ? projectLicenceText(path, { root: rootLicense, apache, app: appLicense })
      : undefined;
    if (expected !== undefined && text(path) !== expected)
      problems.push(`${path}: is not the licence text NOTICE assigns to its folder`);

    if (AMBLE_PODSPECS.test(path)) {
      const declared = /s\.license\s*=\s*'([^']*)'/.exec(text(path))?.[1];
      if (declared !== SHIELD_ID)
        problems.push(`${path}: licence "${declared ?? "(none)"}" is not allowed here`);
    }

    if (base === "package.json") {
      const declared = JSON.parse(text(path)).license;
      const allowed = MANIFEST_EXCEPTIONS.find((rule) => rule.path.test(path))?.allowed ?? [
        projectLicence(path),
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
