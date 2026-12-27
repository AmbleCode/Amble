#!/usr/bin/env node
/**
 * Build the vendored fastlane toolchain that ships inside the Amble desktop app.
 *
 * The app bundles a portable Ruby and a pinned fastlane install under
 * `toolchain/fastlane/`, then electron-builder copies that directory into the app's
 * resources and the daemon exports `LYRE_TOOLCHAIN_DIR`. The result: Publish works on a
 * machine with no Ruby, and the wizard's one-tap install disappears because fastlane is
 * already satisfied.
 *
 * Run on each target platform before packaging:
 *   node scripts/vendor-fastlane.mjs
 *
 * Two Ruby sources are supported:
 *   --ruby-dir <path>   package a Ruby already on disk. On macOS/Linux build a
 *                       relocatable one in CI with
 *                       `ruby-build <version> <dir> -- --enable-load-relative`;
 *                       on Windows point at a RubyInstaller portable install.
 *   pinned archive      set ruby.<platform>.url/.sha256 in
 *                       scripts/fastlane-toolchain.json to download and verify one.
 *
 * The pinned archive is a release-engineering input. The script fails loudly while it is
 * unset and no --ruby-dir is given, rather than shipping an unverified interpreter.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readRubyLicenseNotices } from "./ruby-license-notices.mjs";

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const configPath = path.join(desktop, "scripts", "fastlane-toolchain.json");
const outputRoot = path.join(desktop, "toolchain", "fastlane");
const gemName = "fastlane";
const isWindows = process.platform === "win32";

function fail(message) {
  console.error(`vendor-fastlane: ${message}`);
  process.exit(1);
}

function run(command, args, options = {}) {
  // Node refuses to start a .bat directly on Windows (EINVAL); route it through the shell.
  if (isWindows && /\.(bat|cmd)$/i.test(command)) {
    execFileSync(`"${command}"`, args, { stdio: "inherit", shell: true, ...options });
    return;
  }
  execFileSync(command, args, { stdio: "inherit", ...options });
}

function sha256(filePath) {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

async function download(url, destination) {
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok) fail(`download failed (${response.status}) for ${url}`);
  writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
}

function extract(archivePath, destination, archive) {
  if (archive === "zip") {
    if (isWindows) {
      run("powershell", [
        "-NoProfile",
        "-Command",
        `Expand-Archive -LiteralPath '${archivePath}' -DestinationPath '${destination}' -Force`,
      ]);
    } else {
      run("unzip", ["-q", archivePath, "-d", destination]);
    }
    return;
  }
  run("tar", ["-xzf", archivePath, "-C", destination]);
}

/** Ruby archives sometimes nest under a single top-level directory. */
function resolveRubyRoot(extractedDir) {
  if (existsSync(path.join(extractedDir, "bin"))) return extractedDir;
  const entries = readdirSync(extractedDir).map((entry) => path.join(extractedDir, entry));
  const directories = entries.filter((entry) => statSync(entry).isDirectory());
  if (directories.length === 1 && existsSync(path.join(directories[0], "bin"))) {
    return directories[0];
  }
  fail("could not find bin/ inside the extracted Ruby archive");
}

/** A Gem binstub with an absolute Ruby shebang breaks once the app is relocated. */
export function normalizeBinstub(binDir) {
  const binstub = path.join(binDir, gemName);
  if (!existsSync(binstub)) return;
  const bytes = readFileSync(binstub);
  const source = bytes.toString("utf8");
  // Load-relative RubyGems emits a shell/Ruby polyglot whose original sibling
  // Ruby path does not match Amble's separately vendored ruby/bin directory.
  if (source.startsWith("#!/bin/sh\n")) {
    const launcher = 'exec "$bindir/ruby" "-x" "$0" "$@"';
    const bundled = 'exec "$bindir/../ruby/bin/ruby" "-x" "$0" "$@"';
    const header = /\n=end\n#![^\n]*\bruby(?:\.exe)?\n/;
    const match = header.exec(source);
    if (!match) throw new Error("unrecognized load-relative RubyGems Ruby header");
    const prefix = '#!/bin/sh\n# -*- ruby -*-\n_=_\\\n=begin\nbindir="${0%/*}"\n';
    const prologue = source.slice(0, match.index);
    if (prologue !== prefix + launcher && prologue !== prefix + bundled)
      throw new Error("unrecognized load-relative RubyGems launcher");
    const body = bytes.subarray(Buffer.byteLength(source.slice(0, match.index + match[0].length)));
    writeFileSync(
      binstub,
      Buffer.concat([Buffer.from(`${prefix}${bundled}\n=end\n#!/usr/bin/env ruby\n`), body]),
      { mode: 0o755 },
    );
    return;
  }
  if (!source.startsWith("#!")) return;
  const newline = source.indexOf("\n");
  if (newline < 0) return;
  if (!/\bruby\b/.test(source.slice(2, newline))) return;
  writeFileSync(binstub, `#!/usr/bin/env ruby${source.slice(newline)}`, { mode: 0o755 });
}

const LICENSE_OR_NOTICE_FILE =
  /^(?:(?:[A-Z0-9]+[._-])?(?:LICEN[CS]E|COPYING|BSDL|LEGAL|NOTICE)(?:$|[._-])|THIRD[._-]?PARTY[._-]?NOTICES?)/i;
const LICENSE_TEXT_FILE = /^(?:[A-Z0-9]+[._-])?(?:LICEN[CS]E|COPYING|BSDL)(?:$|[._-])/i;

// The current Amble application icon (assets/icon.icns); pinned by exact bytes.
const LYRE_ICON_SHA256 = "843bc03b3201be6f8c0af85e4b5a1de53aede7e1ba7da2facf62d7ceddf3a63b";
const APPLE_TERMINAL_ICON_SHA256 =
  "ccfc0f457dbbed2b164a9f708e1a0000fad8f896b0d5332b376e2b748f3ff525";
const TERMINAL_ICON_PATHS = [
  "vendor/terminal-notifier/terminal-notifier.app/Contents/Resources/Terminal.icns",
];

/** Replace only the reviewed excluded image in a new, stage-owned gem tree. */
export function rebrandTerminalNotifierIcons(gemsDir, ambleIconPath) {
  const installed = path.join(gemsDir, "gems");
  for (const directory of [gemsDir, installed]) {
    const stat = lstatSync(directory);
    if (stat.isSymbolicLink() || !stat.isDirectory())
      throw new Error("terminal-notifier recipe requires ordinary gem directories");
  }
  const versions = readdirSync(installed).filter((name) => name.startsWith("terminal-notifier-"));
  if (versions.length === 0) return null;
  if (versions.length !== 1 || versions[0] !== "terminal-notifier-3.1.0")
    throw new Error("terminal-notifier version is not reviewed for icon replacement");
  const gemRoot = path.join(installed, versions[0]);
  const rootStat = lstatSync(gemRoot);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory())
    throw new Error("terminal-notifier recipe requires an ordinary gem root");
  assertNoSymlinks(gemRoot);
  const iconStat = lstatSync(ambleIconPath);
  if (iconStat.isSymbolicLink() || !iconStat.isFile() || iconStat.size !== 127650)
    throw new Error("Amble replacement icon is not the reviewed ordinary asset");
  const icon = readFileSync(ambleIconPath);
  if (createHash("sha256").update(icon).digest("hex") !== LYRE_ICON_SHA256)
    throw new Error("Amble replacement icon does not match the reviewed asset");
  // Verify every target before changing any. A failed later write rejects the
  // preparation; the exact reviewed replacement is accepted for an idempotent retry.
  const files = TERMINAL_ICON_PATHS.map((relativePath) => {
    const target = path.join(gemRoot, relativePath);
    const stat = lstatSync(target);
    if (!stat.isFile() || ![369386, icon.length].includes(stat.size))
      throw new Error("terminal-notifier image is not a reviewed ordinary asset");
    const beforeSha256 = sha256(target);
    if (![APPLE_TERMINAL_ICON_SHA256, LYRE_ICON_SHA256].includes(beforeSha256))
      throw new Error("terminal-notifier image bytes are not reviewed");
    return { path: relativePath, beforeSha256, afterSha256: LYRE_ICON_SHA256, target };
  });
  for (const file of files) writeFileSync(file.target, icon);
  const notice = [
    "Amble notification artwork replacement",
    "Copyright (c) 2026 Lyre LLC, a Texas limited liability company.",
    "",
    "The Terminal.icns image has been replaced with the owner-supplied Amble",
    "desktop artwork from assets/icon.icns, an Amble mark (see TRADEMARKS.md).",
    "The replacement artwork is not licensed under terminal-notifier's MIT terms.",
    "The upstream MIT license and its exception for the removed Apple icon are",
    "retained unchanged. Notification code, launchers and plist references remain",
    "unchanged. This prepared bundle requires fresh signing and runtime checks.",
    "",
  ].join("\n");
  writeFileSync(path.join(gemRoot, "NOTICE-LYRE-ICON.txt"), notice);
  return {
    component: versions[0],
    sourceIconSha256: LYRE_ICON_SHA256,
    files: files.map(({ path: relativePath, beforeSha256, afterSha256 }) => ({
      path: relativePath,
      beforeSha256,
      afterSha256,
    })),
  };
}

function installedGemNames(home) {
  const installed = path.join(home.directory, "gems");
  const names = new Set();
  if (existsSync(installed)) {
    for (const name of readdirSync(installed).sort()) {
      if (lstatSync(path.join(installed, name)).isDirectory()) names.add(name);
    }
  }
  // Default gems can have only a specification and loose stdlib files. Record
  // them too; never execute their gemspecs to determine attribution.
  for (const relative of ["specifications", "specifications/default"]) {
    const directory = path.join(home.directory, relative);
    if (!existsSync(directory)) continue;
    for (const name of readdirSync(directory).sort()) {
      if (name.endsWith(".gemspec") && lstatSync(path.join(directory, name)).isFile())
        names.add(name.slice(0, -".gemspec".length));
    }
  }

  return names;
}

function collectGemHomeNotices(home, licensesDir, recovery, copyNotices) {
  const gems = [];
  const installed = path.join(home.directory, "gems");
  const names = installedGemNames(home);
  for (const name of [...names].sort()) {
    const gemRoot = path.join(installed, name);
    const sourcePath = `${home.sourcePath}/gems/${name}`;
    const files = copyNotices(gemRoot, sourcePath);
    const license = files.find((entry) => LICENSE_TEXT_FILE.test(path.basename(entry)));
    if (license && home.origin === "fastlane-gems")
      cpSync(path.join(gemRoot, license), path.join(licensesDir, `${name}.txt`));
    const recovered = home.origin === "ruby-gems" ? recovery?.gems.get(name) : undefined;
    const projected = [];
    for (const item of recovered?.texts ?? []) {
      const destination = `ruby-recovered/${name}/${item.kind}-${item.sha256}.txt`;
      mkdirSync(path.dirname(path.join(licensesDir, destination)), { recursive: true });
      writeFileSync(path.join(licensesDir, destination), item.bytes);
      projected.push(destination);
    }
    const missingLicenseText =
      !license && !recovered?.texts.some((item) => item.kind === "license");
    if (recovery && home.origin === "ruby-gems" && missingLicenseText)
      throw new Error(`Ruby gem license text remains unreviewed: ${name}`);
    gems.push({
      name,
      origin: home.origin,
      sourcePath,
      licenseFiles: [...files.map((file) => `${sourcePath}/${file}`), ...projected],
      missingLicenseText,
      ...(recovered
        ? {
            noticeMapping: {
              policyDigest: recovery.policyDigest,
              archiveSha256: recovered.archiveSha256,
              metadataSha256: recovered.metadataSha256,
              mapping: recovered.mapping,
            },
          }
        : {}),
    });
  }
  return gems;
}

/** Preserve original bytes; inventory absence without claiming license clearance. */
export function collectLicenses(gemsDir, licensesDir, rubyRoot, recovery) {
  mkdirSync(licensesDir, { recursive: true });
  const noticeFiles = (directory, relative = "", recursive = true) => {
    if (!existsSync(directory)) return [];
    const rootStat = lstatSync(directory);
    if (rootStat.isSymbolicLink()) throw new Error("vendored notice source contains a symlink");
    if (!rootStat.isDirectory()) throw new Error("vendored notice source is not a directory");
    const files = [];
    for (const name of readdirSync(directory).sort()) {
      const entry = path.join(directory, name);
      const stat = lstatSync(entry);
      const source = relative ? `${relative}/${name}` : name;
      if (stat.isSymbolicLink()) throw new Error("vendored notice source contains a symlink");
      if (stat.isDirectory() && recursive) files.push(...noticeFiles(entry, source));
      else if (stat.isFile() && LICENSE_OR_NOTICE_FILE.test(name)) files.push(source);
    }
    return files;
  };
  const copyNotices = (directory, prefix, recursive = true) => {
    const names = noticeFiles(directory, "", recursive);
    for (const name of names) {
      const destination = `${prefix}/${name}`;
      mkdirSync(path.dirname(path.join(licensesDir, destination)), { recursive: true });
      cpSync(path.join(directory, name), path.join(licensesDir, destination));
    }
    return names;
  };
  const rubyFiles = copyNotices(rubyRoot, "ruby", false);
  // Retain the legacy aggregated filenames used by existing payload consumers.
  const rubyLicense = ["COPYING", "LICENSE", "LEGAL"].find((name) => rubyFiles.includes(name));
  if (rubyLicense) cpSync(path.join(rubyRoot, rubyLicense), path.join(licensesDir, "ruby.txt"));
  const recoveredCore = [];
  for (const item of recovery?.core ?? []) {
    const destination = `ruby-source/${item.name}`;
    mkdirSync(path.dirname(path.join(licensesDir, destination)), { recursive: true });
    writeFileSync(path.join(licensesDir, destination), item.bytes);
    recoveredCore.push(destination);
  }

  const gemHomes = [{ directory: gemsDir, sourcePath: "gems", origin: "fastlane-gems" }];
  const bundledHomes = path.join(rubyRoot, "lib", "ruby", "gems");
  if (existsSync(bundledHomes)) {
    for (const version of readdirSync(bundledHomes).sort()) {
      const directory = path.join(bundledHomes, version);
      if (lstatSync(directory).isDirectory())
        gemHomes.push({
          directory,
          sourcePath: `ruby/lib/ruby/gems/${version}`,
          origin: "ruby-gems",
        });
    }
  }
  const gems = [];
  for (const home of gemHomes) {
    gems.push(...collectGemHomeNotices(home, licensesDir, recovery, copyNotices));
  }
  const inventory = {
    schema: 1,
    note: "Collected existing upstream files only. Missing text requires review; this inventory does not establish redistribution compliance or cover linked native libraries.",
    ruby: {
      sourcePath: "ruby",
      licenseFiles: [...rubyFiles.map((file) => `ruby/${file}`), ...recoveredCore],
      missingLicenseText:
        !recovery && !rubyFiles.includes("COPYING") && !rubyFiles.includes("LICENSE"),
      ...(recovery
        ? { noticePolicyDigest: recovery.policyDigest, rubyVersion: recovery.rubyVersion }
        : {}),
    },
    gems,
  };
  writeFileSync(
    path.join(licensesDir, "inventory.json"),
    `${JSON.stringify(inventory, null, 2)}\n`,
  );
  return inventory;
}

function readArgument(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

/** Copy contained Ruby links as ordinary files, independently of fs.cp link handling. */
export function copyRubyTree(source, destination) {
  const root = realpathSync(source);
  const output = path.resolve(destination);
  const inside = (value) => {
    const relative = path.relative(root, value);
    return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
  };
  if (inside(output)) throw new Error("Ruby output must be outside its source tree");
  if (lstatSync(output, { throwIfNoEntry: false }))
    throw new Error("Ruby copy requires a fresh output directory");
  const active = new Set();
  const copy = (from, to) => {
    const canonical = realpathSync(from);
    if (!inside(canonical)) throw new Error("Ruby source link escapes the provided tree");
    const stat = statSync(canonical);
    if (stat.isDirectory()) {
      if (active.has(canonical)) throw new Error("Ruby source contains a cyclic directory link");
      active.add(canonical);
      mkdirSync(to, { recursive: true, mode: stat.mode & 0o777 });
      for (const name of readdirSync(canonical))
        copy(path.join(canonical, name), path.join(to, name));
      active.delete(canonical);
    } else if (stat.isFile()) {
      copyFileSync(canonical, to);
      chmodSync(to, stat.mode & 0o777);
    } else throw new Error("Ruby source contains an unsupported file");
  };
  copy(root, output);
}

/** Copy the Ruby tree into the payload and report where it came from. */
async function stageRuby({ providedRubyDir, artifact, config, archivePath, extractedDir }) {
  if (providedRubyDir) {
    const resolved = path.resolve(providedRubyDir);
    if (!existsSync(resolved)) fail(`--ruby-dir does not exist: ${resolved}`);
    console.log(`Packaging Ruby from ${resolved}...`);
    // Dereference at vendor time: the payload audits reject links, and a relocatable Ruby
    // tree contains them (versioned dylibs, include/ links). Copies are self-contained.
    copyRubyTree(resolveRubyRoot(resolved), path.join(outputRoot, "ruby"));
    return `local:${resolved}`;
  }
  console.log(`Downloading Ruby ${config.rubyVersion} for ${process.platform}...`);
  await download(artifact.url, archivePath);
  const digest = sha256(archivePath);
  if (digest !== artifact.sha256) {
    fail(`Ruby archive sha256 mismatch: expected ${artifact.sha256}, got ${digest}`);
  }
  mkdirSync(extractedDir, { recursive: true });
  extract(archivePath, extractedDir, artifact.archive);
  // Dereference at vendor time so the packaged payload contains no links for the audits.
  copyRubyTree(resolveRubyRoot(extractedDir), path.join(outputRoot, "ruby"));
  return `pinned:${artifact.sha256}`;
}

/** Preparation-only adapter; normal full collector and payload/signature gates follow. */
export function validateExactCacheRecipe({ recipe, providedRubyDir, config, requireCache }) {
  if (!recipe) {
    if (requireCache) throw new Error("exact cache recipe required; remote resolution forbidden");
    return;
  }
  if (!providedRubyDir || Object.values(recipe).some((v) => !v))
    throw new Error("cache recipe requires provided Ruby and every explicit cache argument");
  if (!path.isAbsolute(recipe.childHome) || lstatSync(recipe.childHome, { throwIfNoEntry: false }))
    throw new Error("cache recipe requires a fresh absolute child home");
  for (const file of [recipe.lock, recipe.helper]) {
    const stat = lstatSync(file);
    if (stat.isSymbolicLink() || !stat.isFile())
      throw new Error("cache recipe controls must be ordinary files");
  }
  if (sha256(recipe.helper) !== recipe.helperSha256)
    throw new Error("cache helper hash differs from reviewed input");
  const locked = JSON.parse(readFileSync(recipe.lock, "utf8"));
  if (
    sha256(recipe.lock) !== recipe.sha256 ||
    locked.rubyVersion !== config.rubyVersion ||
    locked.fastlaneVersion !== config.fastlaneVersion
  )
    throw new Error("cache recipe hash/version differs from selected configuration");
}

export function createFastlaneInstallEnvironment({
  rubyBin,
  gemsDir,
  cacheRecipe,
  ambient = process.env,
}) {
  const env = cacheRecipe
    ? {
        HOME: cacheRecipe.childHome,
        TMPDIR: path.join(cacheRecipe.childHome, "tmp"),
        GEM_HOME: gemsDir,
        GEM_PATH: gemsDir,
        GEMRC: isWindows ? "NUL" : "/dev/null",
        PATH: [rubyBin, "/usr/bin", "/bin", "/usr/sbin", "/sbin"].join(path.delimiter),
        LANG: "en_US.UTF-8",
      }
    : {
        ...ambient,
        GEM_HOME: gemsDir,
        GEM_PATH: gemsDir,
        PATH: `${rubyBin}${path.delimiter}${ambient.PATH ?? ""}`,
      };
  return {
    ...env,
    FASTLANE_SKIP_UPDATE_CHECK: "1",
    FASTLANE_OPT_OUT_USAGE: "1",
  };
}

/**
 * Remove documentation, specs and test fixtures that fastlane never reads at run time. The release
 * payload audit flags example keys and home paths inside them, and they add tens of megabytes.
 * License and notice files are kept; they are collected after this step.
 */
/** Compiled gem extensions embed the build machine's source paths as debug symbols. */
export function stripNativeDebugInfo(root) {
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) walk(full);
      else if (/\.(?:bundle|so|dylib)$/.test(entry.name))
        try {
          execFileSync("strip", ["-S", "-x", full], { stdio: "ignore" });
        } catch {
          // A file strip cannot rewrite keeps its symbols; the payload audit still checks it.
        }
    }
  };
  walk(root);
}

export function pruneNonRuntimeFiles(root) {
  const remove = (target) => rmSync(target, { recursive: true, force: true });
  /** Drop docs, specs and project notes from a directory of gem folders; keep licence files. */
  const pruneGemFolders = (gems) => {
    if (!existsSync(gems)) return;
    for (const gem of readdirSync(gems)) {
      const dir = path.join(gems, gem);
      if (!lstatSync(dir).isDirectory()) continue;
      for (const name of readdirSync(dir)) {
        if (
          /^(spec|test|tests|docs|doc|examples)$/i.test(name) ||
          /^(README|CONTRIBUTING|CHANGELOG|CHANGES|HISTORY|NEWS|TODO|CODE_OF_CONDUCT|SECURITY)/i.test(
            name,
          )
        )
          remove(path.join(dir, name));
      }
    }
  };
  const rubyShare = path.join(root, "ruby", "share");
  remove(path.join(rubyShare, "doc"));
  remove(path.join(rubyShare, "ri"));
  // Ruby's own gem home (default and bundled gems) carries the same kind of files.
  const rubyGemRoot = path.join(root, "ruby", "lib", "ruby", "gems");
  if (existsSync(rubyGemRoot)) {
    for (const version of readdirSync(rubyGemRoot)) {
      const home = path.join(rubyGemRoot, version);
      if (!lstatSync(home).isDirectory()) continue;
      remove(path.join(home, "doc"));
      remove(path.join(home, "cache"));
      pruneGemFolders(path.join(home, "gems"));
    }
  }
  // Downloaded .gem archives are install inputs. One bundles an unsigned helper app that
  // Apple's notary service scans inside the archive.
  remove(path.join(root, "gems", "cache"));
  const gems = path.join(root, "gems", "gems");
  if (!existsSync(gems)) return;
  pruneGemFolders(gems);
  const fastlane = readdirSync(gems).find((gem) => gem.startsWith("fastlane-"));
  if (fastlane) {
    const base = path.join(gems, fastlane);
    remove(path.join(base, "fastlane", "lib", "fastlane", "actions", "docs"));
    remove(path.join(base, "fastlane", "swift", "formatting"));
  }
}
function installFastlane({ config, gemsDir, binDir, cacheRecipe }) {
  const rubyBin = path.join(outputRoot, "ruby", "bin");
  const ruby = path.join(rubyBin, isWindows ? "ruby.exe" : "ruby");
  if (!existsSync(ruby)) fail(`portable Ruby is missing ${ruby}`);
  const gemEnv = createFastlaneInstallEnvironment({ rubyBin, gemsDir, cacheRecipe });
  console.log(`Installing ${gemName} ${config.fastlaneVersion} into the vendored gem home...`);
  if (cacheRecipe) {
    run(
      ruby,
      [
        cacheRecipe.helper,
        "--install",
        cacheRecipe.lock,
        cacheRecipe.sha256,
        cacheRecipe.cache,
        cacheRecipe.metadata,
        path.join(outputRoot, "ruby"),
        gemsDir,
        binDir,
        cacheRecipe.childHome,
      ],
      { env: gemEnv },
    );
  } else {
    run(
      ruby,
      [
        "-S",
        "gem",
        "install",
        gemName,
        "-v",
        config.fastlaneVersion,
        "--no-document",
        "--bindir",
        binDir,
      ],
      { env: gemEnv },
    );
  }
  normalizeBinstub(binDir);
  const launcher = path.join(binDir, isWindows ? "fastlane.bat" : gemName);
  if (!existsSync(launcher)) fail(`fastlane launcher was not created at ${launcher}`);
  run(launcher, ["--version"], { env: gemEnv });
}

/** Clear generated output while retaining the exact tracked source README. */
export function resetVendorOutput(directory) {
  const root = lstatSync(directory, { throwIfNoEntry: false });
  if (root && (!root.isDirectory() || root.isSymbolicLink()))
    throw new Error("vendored output must be an ordinary directory");
  const sourcePath = path.join(directory, "README.md");
  const stat = lstatSync(sourcePath, { throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.isSymbolicLink()))
    throw new Error("tracked source README must be an ordinary file");
  const source = stat ? readFileSync(sourcePath) : null;
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });
  if (source) writeFileSync(sourcePath, source, { mode: stat.mode & 0o777 });
}

async function main() {
  if (process.platform !== "darwin" && process.platform !== "linux" && !isWindows) {
    fail(`unsupported platform ${process.platform}`);
  }
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  const artifact = config.ruby?.[process.platform];
  const providedRubyDir = readArgument("--ruby-dir") ?? process.env.LYRE_FASTLANE_RUBY_DIR;
  if (!providedRubyDir && (!artifact?.url || !artifact?.sha256)) {
    fail(
      `no pinned Ruby artifact for ${process.platform} and no --ruby-dir. Build a relocatable ` +
        `Ruby in CI (ruby-build ${config.rubyVersion} <dir> -- --enable-load-relative) and pass ` +
        `--ruby-dir, or set ruby.${process.platform}.url and .sha256 in ` +
        `scripts/fastlane-toolchain.json.`,
    );
  }

  const cacheLock = readArgument("--gem-lock");
  const cacheRecipe = cacheLock
    ? {
        lock: path.resolve(cacheLock),
        sha256: readArgument("--gem-lock-sha256"),
        cache: readArgument("--gem-cache"),
        metadata: readArgument("--gem-metadata-root"),
        helper: readArgument("--gem-cache-helper"),
        helperSha256: readArgument("--gem-cache-helper-sha256"),
        childHome: readArgument("--gem-child-home"),
      }
    : null;
  validateExactCacheRecipe({
    recipe: cacheRecipe,
    providedRubyDir,
    config,
    requireCache: process.env.LYRE_FASTLANE_REQUIRE_CACHE === "1",
  });
  let publicDocs;
  if (cacheRecipe) {
    const policyDir = readArgument("--public-doc-policy-dir");
    if (!policyDir) fail("exact public-document policy directory is required in cache mode");
    const control = await import("./finalize-public-docs.mjs");
    publicDocs = { control, policy: control.loadPublicDocPolicy(path.resolve(policyDir)) };
  }

  resetVendorOutput(outputRoot);
  const workDir = mkdtempSync(path.join(tmpdir(), "amble-fastlane-"));
  const archivePath = path.join(workDir, `ruby.${artifact?.archive ?? "tar.gz"}`);
  const extractedDir = path.join(workDir, "ruby");
  const gemsDir = path.join(outputRoot, "gems");
  const binDir = path.join(outputRoot, "bin");

  try {
    const rubySource = await stageRuby({
      providedRubyDir,
      artifact,
      config,
      archivePath,
      extractedDir,
    });
    installFastlane({ config, gemsDir, binDir, cacheRecipe });
    pruneNonRuntimeFiles(outputRoot);
    if (process.platform === "darwin") stripNativeDebugInfo(outputRoot);
    if (process.platform === "darwin")
      rebrandTerminalNotifierIcons(gemsDir, path.join(desktop, "assets", "icon.icns"));
    const rubyRoot = path.join(outputRoot, "ruby");
    const rubyVersion = execFileSync(
      path.join(rubyRoot, "bin", isWindows ? "ruby.exe" : "ruby"),
      ["--version"],
      { encoding: "utf8" },
    );
    if (!rubyVersion.startsWith(`ruby ${config.rubyVersion} `))
      throw new Error("Vendored Ruby version does not match the notice policy");
    const notices = readRubyLicenseNotices(rubyRoot, config.rubyVersion);
    const collect = () =>
      collectLicenses(gemsDir, path.join(outputRoot, "LICENSES"), rubyRoot, notices);
    if (publicDocs) {
      const { auditReleasePayload } = await import(
        pathToFileURL(path.resolve(desktop, "../../../scripts/audit-release-payload.mjs")).href
      );
      publicDocs.control.finalizePublicDocs({
        payloadRoot: outputRoot,
        policy: publicDocs.policy,
        collect,
        scan: () => auditReleasePayload(path.dirname(outputRoot)).findings,
      });
    } else collect();
    assertNoSymlinks(outputRoot);

    writeFileSync(
      path.join(outputRoot, "VERSION"),
      [
        `fastlane=${config.fastlaneVersion}`,
        `ruby=${config.rubyVersion}`,
        `platform=${process.platform}`,
        `ruby-source=${rubySource}`,
        "",
      ].join("\n"),
    );
    console.log(`Vendored fastlane is ready at ${outputRoot}`);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

/** The packaged payload must contain no links; the release payload audits reject them. */
export function assertNoSymlinks(directory, prefix = "") {
  for (const entry of readdirSync(directory)) {
    const full = path.join(directory, entry);
    const stat = lstatSync(full);
    if (stat.isSymbolicLink())
      throw new Error(`vendored payload contains a symlink: ${prefix}${entry}`);
    if (stat.isDirectory()) assertNoSymlinks(full, `${prefix}${entry}/`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
}
