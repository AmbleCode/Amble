#!/usr/bin/env node
// Notarize and staple signed macOS release artifacts without `xcrun notarytool`.
//
// Apple's notary service is healthy. `notarytool` (Xcode 27, 1.1.3; CommandLineTools
// 1.1.2) crashes with SIGBUS inside String.init(format:)/__CFStringValidateFormat while
// uploading large (170+ MB) artifacts, leaving orphaned `In Progress` submissions and no
// staple. `xcrun altool --notarize-app` was removed in Xcode 27. This helper uses
// `rcodesign` from apple-codesign, which implements the same Notary API with its own
// uploader, and isolates the DMG signing identity in a throwaway keychain so `codesign`
// never blocks on the locked release keychain.
//
// Manual flow: notarize the app archive, staple the app, rebuild the distribution ZIP
// from the stapled app, sign the DMG, notarize the DMG, staple the DMG, then verify all
// of it and fail loudly. See docs/releases/foundation-mac-updates.md ("Signing and
// notarization").
//
// `syspolicy_check distribution` fails with "Internal Xprotect Error" on GitHub's hosted
// Macs, also for disk images that pass it on a physical Mac. A hosted build therefore
// passes --defer-distribution-check, and publication stays blocked until the same check
// has passed on a physical Mac for the exact bytes being published:
//   on the Mac:   node scripts/notarize-macos-artifacts.mjs distribution-check <dmg>...
//   over SSH:     AMBLE_MAC_SSH=user@host node scripts/notarize-macos-artifacts.mjs remote-distribution-check <run-id>
//   when approving the publish job, paste its `amble-dmg-check:` lines as the comment.
//   the job runs: ... require-distribution-check --approvals <approvals.json> <dmg>...

import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  accessSync,
  constants,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DEFAULT_RCODESIGN =
  "/Users/robinson/.local/share/lyre/toolchains/rcodesign-0.29.0/rcodesign";

// rcodesign's own uploader to S3 occasionally drops a connection or stalls on large
// uploads. Apple still issues a submission ID, so a bounded retry is safe; a rejected
// notarization does not match these markers and is never retried. The throughput
// markers cover the observed `s3 upload error: dispatch failure: ... minimum
// throughput ... throughput of 0 B/s` stall, which is an upload transport failure.
const TRANSIENT_UPLOAD =
  /connection reset by peer|unexpected end of file|connection closed|broken pipe|eof occurred|failed to upload|error sending request|connection refused|stream error|s3 upload error|dispatch failure|minimum throughput|throughput of 0|throughput below/i;

function firstDefined(...values) {
  return values.find(
    (value) => typeof value === "string" && value.trim().length > 0
  );
}

function shellQuote(value) {
  return /^[A-Za-z0-9_./:=+@%-]+$/.test(value)
    ? value
    : `'${value.replaceAll("'", "'\\''")}'`;
}

function display(argv, redactions = []) {
  return argv
    .map((argument) =>
      redactions.includes(argument) ? "<redacted>" : shellQuote(argument)
    )
    .join(" ");
}

function run(argv) {
  const result = spawnSync(argv[0], argv.slice(1), {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  return {
    status: result.error ? 1 : result.status ?? 1,
    output,
    error: result.error,
  };
}

function runChecked(label, argv, { redactions = [] } = {}) {
  process.stdout.write(`$ ${display(argv, redactions)}\n`);
  const result = run(argv);
  if (result.output.trim()) process.stdout.write(`${result.output.trim()}\n`);
  if (result.status !== 0) {
    throw new Error(
      `${label} failed (exit ${result.status})${
        result.error ? `: ${result.error.message}` : ""
      }.`
    );
  }
  return result.output;
}

function runExpecting(label, argv, markers) {
  process.stdout.write(`$ ${display(argv)}\n`);
  const result = run(argv);
  if (result.output.trim()) process.stdout.write(`${result.output.trim()}\n`);
  if (result.status !== 0)
    throw new Error(`${label} failed (exit ${result.status}).`);
  for (const marker of markers) {
    if (!result.output.includes(marker)) {
      throw new Error(`${label} output did not contain "${marker}".`);
    }
  }
  return result.output;
}

function sleepSeconds(seconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000);
}

function usage() {
  return [
    "Notarize and staple signed macOS artifacts with rcodesign.",
    "",
    "Usage:",
    "  node scripts/notarize-macos-artifacts.mjs --app <Amble.app> --dmg <Amble.dmg> [options]",
    "  node scripts/notarize-macos-artifacts.mjs --zip <Amble.zip> --dmg <Amble.dmg> [options]",
    "",
    "Artifacts:",
    "  --app PATH                 Signed .app to staple; notarized via --zip when given,",
    "                             otherwise via a temporary zip of the app.",
    "  --zip PATH                 Distribution .zip containing the app. Used as the",
    "                             notarization archive and rebuilt from the stapled app.",
    "  --dmg PATH                 DMG to sign, notarize, staple and verify.",
    "",
    "Credentials (arguments or env; never pass secret values on the command line):",
    "  --p12 PATH                 Developer ID Application .p12 (AMBLE_MAC_P12).",
    "  --p12-password-file PATH   File holding the p12 password (AMBLE_MAC_P12_PASSWORD_FILE).",
    "  --identity NAME            codesign identity (AMBLE_SIGNING_IDENTITY; default",
    '                             "Developer ID Application").',
    "  --key PATH                 App Store Connect .p8 (AMBLE_ASC_KEY). Without it,",
    "                             rcodesign searches its default private_keys directories.",
    "  --key-id ID                App Store Connect key id (AMBLE_ASC_KEY_ID, ASC_API_KEY_ID).",
    "  --issuer UUID              App Store Connect issuer id (AMBLE_ASC_ISSUER_ID,",
    "                             ASC_API_ISSUER_ID).",
    "",
    "Options:",
    "  --rcodesign PATH           rcodesign binary (AMBLE_RCODESIGN; default pinned toolchain).",
    "  --max-wait-seconds N       Notary wait budget per artifact (default 900).",
    "  --retries N                Attempts for transient upload failures (default 3).",
    "  --dry-run                  Print the planned commands and exit without touching artifacts.",
    "  --defer-distribution-check Hosted builds only: leave syspolicy_check to a physical Mac.",
    "                             Publication then requires its recorded result.",
    "  --help, -h                 Show this help.",
    "",
    "Verification gate (all must pass): codesign --verify, xcrun stapler validate,",
    "spctl, syspolicy_check distribution on the DMG, and a Notarized Developer ID",
    "source for the app, the app inside the ZIP, and the DMG.",
  ].join("\n");
}

function parseArguments(args) {
  const options = {
    app: undefined,
    zip: undefined,
    dmg: undefined,
    p12: undefined,
    p12PasswordFile: undefined,
    identity: undefined,
    key: undefined,
    keyId: undefined,
    issuer: undefined,
    rcodesign: undefined,
    maxWaitSeconds: 900,
    retries: 3,
    dryRun: false,
    deferDistributionCheck: false,
    help: false,
  };
  const valued = new Map([
    ["--app", "app"],
    ["--zip", "zip"],
    ["--dmg", "dmg"],
    ["--p12", "p12"],
    ["--p12-password-file", "p12PasswordFile"],
    ["--identity", "identity"],
    ["--key", "key"],
    ["--key-id", "keyId"],
    ["--issuer", "issuer"],
    ["--rcodesign", "rcodesign"],
    ["--max-wait-seconds", "maxWaitSeconds"],
    ["--retries", "retries"],
  ]);
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--help" || argument === "-h") options.help = true;
    else if (argument === "--dry-run") options.dryRun = true;
    else if (argument === "--defer-distribution-check")
      options.deferDistributionCheck = true;
    else if (valued.has(argument)) {
      const value = args[index + 1];
      if (!value || value.startsWith("--"))
        throw new Error(`Missing value for ${argument}.`);
      options[valued.get(argument)] = value;
      index += 1;
    } else if (argument.startsWith("--")) {
      throw new Error(`Unknown argument: ${argument}.`);
    } else {
      throw new Error(`Unexpected argument: ${argument}.`);
    }
  }
  for (const key of ["maxWaitSeconds", "retries"]) {
    const value = Number(options[key]);
    if (!Number.isInteger(value) || value < 1) {
      throw new Error(`${key} must be a positive integer.`);
    }
    options[key] = value;
  }
  return options;
}

function resolveInputs(options, env = process.env) {
  const value = (option, ...names) =>
    firstDefined(option, ...names.map((name) => env[name]));
  const path = (option, ...names) => {
    const selected = value(option, ...names);
    return selected ? resolve(selected) : undefined;
  };
  return {
    ...options,
    app: path(options.app),
    zip: path(options.zip),
    dmg: path(options.dmg),
    p12: path(options.p12, "AMBLE_MAC_P12"),
    p12PasswordFile: path(
      options.p12PasswordFile,
      "AMBLE_MAC_P12_PASSWORD_FILE"
    ),
    key: path(options.key, "AMBLE_ASC_KEY", "ASC_API_KEY_PATH"),
    identity:
      value(options.identity, "AMBLE_SIGNING_IDENTITY") ??
      "Developer ID Application",
    keyId: value(
      options.keyId,
      "AMBLE_ASC_KEY_ID",
      "ASC_API_KEY_ID",
      "APPLE_API_KEY_ID"
    ),
    issuer: value(
      options.issuer,
      "AMBLE_ASC_ISSUER_ID",
      "ASC_API_ISSUER_ID",
      "APPLE_API_ISSUER"
    ),
  };
}

function requireFile(path, description, extension) {
  let stat;
  try {
    stat = statSync(path);
  } catch {
    throw new Error(`${description} not found: ${path}.`);
  }
  if (!stat.isFile())
    throw new Error(`${description} is not a regular file: ${path}.`);
  if (extension && !path.endsWith(extension)) {
    throw new Error(`${description} must end with ${extension}: ${path}.`);
  }
}

function requireApp(app) {
  let stat;
  try {
    stat = statSync(app);
  } catch {
    throw new Error(`App not found: ${app}.`);
  }
  if (!stat.isDirectory() || !app.endsWith(".app")) {
    throw new Error(`App must be a .app directory: ${app}.`);
  }
}

function validate(options) {
  if (!options.app && !options.zip) {
    throw new Error("Provide --app <Amble.app> or --zip <Amble.zip>.");
  }
  if (!options.dmg) throw new Error("Provide --dmg <Amble.dmg>.");
  if (!options.p12)
    throw new Error("Provide --p12 <DeveloperID.p12> or AMBLE_MAC_P12.");
  if (!options.p12PasswordFile) {
    throw new Error(
      "Provide --p12-password-file or AMBLE_MAC_P12_PASSWORD_FILE."
    );
  }
  if (!options.keyId || !options.issuer) {
    throw new Error(
      "Provide the App Store Connect --key-id and --issuer (or the matching env vars)."
    );
  }
  if (options.app) requireApp(options.app);
  if (options.zip) requireFile(options.zip, "Distribution zip", ".zip");
  requireFile(options.dmg, "DMG", ".dmg");
  requireFile(options.p12, "Signing p12", ".p12");
  requireFile(options.p12PasswordFile, "p12 password file");
  if (options.key) requireFile(options.key, "App Store Connect key", ".p8");
}

function resolveRcodesign(explicit) {
  const override = firstDefined(
    explicit,
    process.env.AMBLE_RCODESIGN ?? process.env.LYRE_RCODESIGN
  );
  if (override) {
    try {
      accessSync(override, constants.X_OK);
      return resolve(override);
    } catch {
      throw new Error(
        `rcodesign is not executable at the requested path: ${override}.`
      );
    }
  }
  try {
    accessSync(DEFAULT_RCODESIGN, constants.X_OK);
    return resolve(DEFAULT_RCODESIGN);
  } catch {
    // Fall back to a rcodesign on PATH.
  }
  const found = spawnSync("which", ["rcodesign"], { encoding: "utf8" });
  if (found.status === 0 && found.stdout.trim()) return found.stdout.trim();
  throw new Error(
    `rcodesign not found. Pass --rcodesign PATH or set AMBLE_RCODESIGN, or install the pinned toolchain at ${DEFAULT_RCODESIGN}.`
  );
}

function readUserKeychains() {
  const result = run(["security", "list-keychains", "-d", "user"]);
  const paths = result.output
    .split(/\r?\n/)
    .map((line) => {
      const match = /"([^"]+)"/.exec(line);
      return match ? match[1] : line.trim();
    })
    .filter(Boolean);
  return paths.length ? paths : ["login.keychain-db"];
}

function keyArgumentsFor(rco, { issuer, keyId, keyPath, workdir }) {
  if (!issuer || !keyId) {
    throw new Error("Provide the App Store Connect issuer and key id.");
  }
  if (!keyPath) {
    return ["--api-issuer", issuer, "--api-key", keyId];
  }
  const encoded = join(workdir, "asc-key.json");
  runChecked("encode App Store Connect key", [
    rco,
    "encode-app-store-connect-api-key",
    issuer,
    keyId,
    keyPath,
    "--output-path",
    encoded,
  ]);
  return ["--api-key-file", encoded];
}

function notarySubmit(
  rco,
  artifact,
  { keyArguments, maxWaitSeconds, retries }
) {
  const argv = [
    rco,
    "notary-submit",
    ...keyArguments,
    "--wait",
    "--max-wait-seconds",
    String(maxWaitSeconds),
    artifact,
  ];
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    process.stdout.write(`$ ${display(argv)}\n`);
    const result = run(argv);
    if (result.output.trim()) process.stdout.write(`${result.output.trim()}\n`);
    if (result.status === 0) return result.output;
    const transient = TRANSIENT_UPLOAD.test(result.output);
    if (!transient || attempt === retries) {
      const reason = transient
        ? "transient upload errors persisted"
        : "not a transient error";
      throw new Error(
        `Notarization failed for ${basename(artifact)} (exit ${
          result.status
        }); ${reason}.`
      );
    }
    const delay = Math.min(2 ** attempt, 16);
    process.stdout.write(
      `Transient rcodesign upload failure; retry ${
        attempt + 1
      }/${retries} in ${delay}s.\n`
    );
    sleepSeconds(delay);
  }
  throw new Error(`Notarization failed for ${basename(artifact)}.`);
}

function staple(artifact) {
  runChecked("staple", ["xcrun", "stapler", "staple", artifact]);
}

function verifyApp(label, app, { identity } = {}) {
  runChecked(`${label} signature`, [
    "codesign",
    "--verify",
    "--deep",
    "--strict",
    app,
  ]);
  process.stdout.write(
    `$ ${display(["codesign", "-dv", "--verbose=4", app])}\n`
  );
  const info = run(["codesign", "-dv", "--verbose=4", app]);
  if (info.output.trim()) process.stdout.write(`${info.output.trim()}\n`);
  if (info.status !== 0) throw new Error(`${label} signature info failed.`);
  if (!info.output.includes("Authority=Developer ID Application")) {
    throw new Error(`${label} is not Developer ID Application signed.`);
  }
  if (
    identity !== "Developer ID Application" &&
    !info.output.includes(identity)
  ) {
    throw new Error(`${label} was not signed by ${identity}.`);
  }
  runChecked(`${label} staple validation`, [
    "xcrun",
    "stapler",
    "validate",
    app,
  ]);
  runExpecting(
    `${label} Gatekeeper assessment`,
    ["spctl", "-a", "-vvv", "-t", "exec", app],
    ["accepted", "source=Notarized Developer ID"]
  );
}

function checkDistribution(dmg) {
  process.stdout.write(
    `$ ${display(["syspolicy_check", "distribution", dmg])}\n`
  );
  const syspolicy = run(["syspolicy_check", "distribution", dmg]);
  if (syspolicy.output.trim())
    process.stdout.write(`${syspolicy.output.trim()}\n`);
  if (syspolicy.status !== 0) {
    throw new Error(
      `syspolicy_check distribution failed for the DMG (exit ${syspolicy.status}).`
    );
  }
  if (!syspolicy.output.includes("ready for distribution")) {
    throw new Error(
      "syspolicy_check did not report the DMG ready for distribution."
    );
  }
}

function verifyDmg(dmg, { deferDistributionCheck = false } = {}) {
  runChecked("DMG staple validation", ["xcrun", "stapler", "validate", dmg]);
  runChecked("DMG signature", ["codesign", "--verify", dmg]);
  if (deferDistributionCheck) {
    process.stdout.write(
      "syspolicy_check distribution: NOT RUN here. Publication requires it from a physical Mac.\n"
    );
  } else {
    checkDistribution(dmg);
  }
  runExpecting(
    "DMG Gatekeeper assessment",
    [
      "spctl",
      "-a",
      "-vvv",
      "-t",
      "open",
      "--context",
      "context:primary-signature",
      dmg,
    ],
    ["accepted", "source=Notarized Developer ID"]
  );
}

function createZip(app, target) {
  runChecked("create distribution zip", [
    "ditto",
    "-c",
    "-k",
    "--keepParent",
    app,
    target,
  ]);
}

function extractZip(zip, target) {
  runChecked("extract zip", ["ditto", "-x", "-k", zip, target]);
}

function findApp(directory) {
  const apps = readdirSync(directory).filter((name) => name.endsWith(".app"));
  if (apps.length !== 1) {
    throw new Error(
      `Expected exactly one .app in ${directory}, found ${apps.length}.`
    );
  }
  return join(directory, apps[0]);
}

function signDmg(dmg, { identity, p12, password }) {
  const originalSearchList = readUserKeychains();
  const workdir = mkdtempSync(join(tmpdir(), "amble-notary-keychain-"));
  const keychain = join(workdir, "amble-release-signing.keychain-db");
  const keychainPassword = randomBytes(24).toString("base64url");
  let searchListChanged = false;
  // The owner's release keychain password is unknown and blocks codesign when it is first
  // in the user search list, so sign inside a throwaway keychain and restore the list.
  try {
    runChecked(
      "create throwaway keychain",
      ["security", "create-keychain", "-p", keychainPassword, keychain],
      { redactions: [keychainPassword, password] }
    );
    runChecked(
      "unlock throwaway keychain",
      ["security", "unlock-keychain", "-p", keychainPassword, keychain],
      { redactions: [keychainPassword, password] }
    );
    runChecked(
      "import signing identity",
      [
        "security",
        "import",
        p12,
        "-k",
        keychain,
        "-P",
        password,
        "-T",
        "/usr/bin/codesign",
        "-T",
        "/usr/bin/security",
      ],
      { redactions: [keychainPassword, password] }
    );
    runChecked(
      "authorize codesign partition",
      [
        "security",
        "set-key-partition-list",
        "-S",
        "apple-tool:,apple:,codesign:",
        "-s",
        "-k",
        keychainPassword,
        keychain,
      ],
      { redactions: [keychainPassword, password] }
    );
    runChecked("scope keychain search list", [
      "security",
      "list-keychains",
      "-d",
      "user",
      "-s",
      keychain,
      ...originalSearchList,
    ]);
    searchListChanged = true;
    runChecked("sign DMG", [
      "codesign",
      "--sign",
      identity,
      "--timestamp",
      "--force",
      dmg,
    ]);
  } finally {
    if (searchListChanged) {
      process.stdout.write(
        `$ ${display([
          "security",
          "list-keychains",
          "-d",
          "user",
          "-s",
          ...originalSearchList,
        ])}\n`
      );
      const restored = run([
        "security",
        "list-keychains",
        "-d",
        "user",
        "-s",
        ...originalSearchList,
      ]);
      if (restored.status !== 0) {
        process.stderr.write(
          `Warning: could not restore the original keychain search list: ${restored.output.trim()}\n`
        );
      }
    }
    run(["security", "delete-keychain", keychain]);
    rmSync(workdir, { recursive: true, force: true });
  }
}

function runFlow(options, { rco, password }) {
  const workdir = mkdtempSync(join(tmpdir(), "amble-notarize-"));
  try {
    let app = options.app;
    if (!app) {
      extractZip(options.zip, join(workdir, "zip-source"));
      app = findApp(join(workdir, "zip-source"));
    }

    const keyArguments = keyArgumentsFor(rco, {
      issuer: options.issuer,
      keyId: options.keyId,
      keyPath: options.key,
      workdir,
    });

    const appArchive =
      options.zip ?? join(workdir, `${basename(app)}.notarize.zip`);
    if (!options.zip) createZip(app, appArchive);
    notarySubmit(rco, appArchive, {
      keyArguments,
      maxWaitSeconds: options.maxWaitSeconds,
      retries: options.retries,
    });
    staple(app);
    verifyApp("Stapled app", app, { identity: options.identity });

    if (options.zip) {
      // electron-builder creates the ZIP before notarization, so the distributed archive
      // must be rebuilt from the stapled app. Checksums and blockmaps are regenerated by
      // the packaging step, not here.
      createZip(app, options.zip);
      extractZip(options.zip, join(workdir, "zip-inspect"));
      verifyApp(
        "App inside distribution zip",
        findApp(join(workdir, "zip-inspect")),
        {
          identity: options.identity,
        }
      );
    }

    signDmg(options.dmg, {
      identity: options.identity,
      p12: options.p12,
      password,
    });
    notarySubmit(rco, options.dmg, {
      keyArguments,
      maxWaitSeconds: options.maxWaitSeconds,
      retries: options.retries,
    });
    staple(options.dmg);
    verifyDmg(options.dmg, {
      deferDistributionCheck: options.deferDistributionCheck,
    });
  } finally {
    rmSync(workdir, { recursive: true, force: true });
  }
}

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

export function distributionCheckLine(dmg, macosVersion) {
  return `amble-dmg-check: ${sha256(dmg)} ${basename(
    dmg
  )} passed on macOS ${macosVersion}`;
}

// Throws unless an approved desktop-release review carries a passing line for every image.
export function requireDistributionCheck(approvals, images) {
  if (images.length === 0)
    throw new Error("No disk image was given to require a check for.");
  const lines = new Set(
    approvals
      .filter(
        (review) =>
          review.state === "approved" &&
          review.environments?.some(
            (environment) => environment.name === "desktop-release"
          )
      )
      .flatMap((review) => String(review.comment ?? "").split(/\r?\n/))
      .map((line) => line.trim())
  );
  const missing = images.filter((dmg) => {
    const expected = distributionCheckLine(dmg, "");
    return ![...lines].some(
      (line) =>
        line.startsWith(expected) &&
        /^[0-9]+(\.[0-9]+)*$/.test(line.slice(expected.length))
    );
  });
  if (missing.length > 0) {
    throw new Error(
      `No passing distribution check from a physical Mac for: ${missing
        .map((dmg) => `${basename(dmg)} (${sha256(dmg)})`)
        .join(", ")}.`
    );
  }
}

function runDistributionCheck(images) {
  if (images.length === 0)
    throw new Error("Pass at least one disk image to check.");
  const macosVersion = runChecked("macOS version", [
    "sw_vers",
    "-productVersion",
  ]).trim();
  const passed = images.map((image) => {
    const dmg = resolve(image);
    verifyDmg(dmg);
    return distributionCheckLine(dmg, macosVersion);
  });
  process.stdout.write(
    `\nPaste these lines into the publish approval comment:\n${passed.join(
      "\n"
    )}\n`
  );
}

function runRequireDistributionCheck(argv) {
  const [flag, approvals, ...images] = argv;
  if (flag !== "--approvals" || !approvals)
    throw new Error("Pass --approvals <file> and the images.");
  requireDistributionCheck(JSON.parse(readFileSync(approvals, "utf8")), images);
  process.stdout.write(
    `Distribution check from a physical Mac recorded for ${images.length} image(s).\n`
  );
}

function printPlan(options) {
  const app = options.app ?? "<extracted from distribution zip>";
  const archive = options.zip ?? "<temporary zip of the app>";
  const dmg = options.dmg ?? "<dmg>";
  const keyArguments = options.key
    ? "<encode the .p8 to a temporary ASC key JSON>"
    : [
        "--api-issuer",
        options.issuer ?? "<issuer>",
        "--api-key",
        options.keyId ?? "<key-id>",
      ];
  const notary = (artifact) =>
    `$ rcodesign notary-submit ${
      Array.isArray(keyArguments)
        ? keyArguments.map(shellQuote).join(" ")
        : keyArguments
    } --wait --max-wait-seconds ${options.maxWaitSeconds} ${artifact}`;
  const lines = [
    `rcodesign: ${options.rcodesign}`,
    "# 1. Notarize the app archive, staple the app, verify the app",
    notary(archive),
    `$ xcrun stapler staple ${app}`,
    `$ codesign --verify --deep --strict ${app}`,
    `$ xcrun stapler validate ${app}`,
    `$ spctl -a -vvv -t exec ${app}`,
  ];
  if (options.zip) {
    lines.push(
      `# 2. Rebuild ${options.zip} from the stapled app and re-verify the contained app`,
      `$ ditto -c -k --keepParent ${app} ${options.zip}`
    );
  }
  lines.push(
    "# 3. Sign the DMG in a throwaway keychain, notarize it, staple it",
    "$ security create-keychain -p <redacted> <throwaway.keychain-db>",
    `$ security import ${
      options.p12 ?? "<p12>"
    } -k <throwaway.keychain-db> -P <redacted> -T /usr/bin/codesign -T /usr/bin/security`,
    "$ security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k <redacted> <throwaway.keychain-db>",
    "$ security list-keychains -d user -s <throwaway.keychain-db> <original search list>",
    `$ codesign --sign ${shellQuote(
      options.identity ?? "Developer ID Application"
    )} --timestamp --force ${dmg}`,
    "# finally: restore the original keychain search list, delete the throwaway keychain",
    notary(dmg),
    `$ xcrun stapler staple ${dmg}`,
    "# 4. Verification gate (all commands must pass)",
    `$ xcrun stapler validate ${dmg}`,
    `$ codesign --verify ${dmg}`,
    options.deferDistributionCheck
      ? "# syspolicy_check distribution is deferred to a physical Mac"
      : `$ syspolicy_check distribution ${dmg}`,
    `$ spctl -a -vvv -t open --context context:primary-signature ${dmg}`
  );
  process.stdout.write(`${lines.join("\n")}\n`);
}

// The publish job needs the physical-Mac check. This runs it over SSH for a release
// run: it downloads the signed disk images, checks them on the Mac and prints the
// lines to paste. --approve also approves the run's desktop-release gate with them;
// pass it only when the person who may approve releases has said to.
const RELEASE_REPOSITORY = "AmbleCode/Amble";
const RELEASE_ENVIRONMENT = "desktop-release";

// A rerun uploads a second artifact per architecture; only the last attempt counts.
export function latestMacArtifacts(names) {
  const latest = new Map();
  for (const name of names) {
    const match = /^signed-macos-(arm64|x64)-[0-9a-f]{40}-([0-9]+)$/.exec(name);
    if (!match) continue;
    const [, arch, attempt] = match;
    if (!latest.has(arch) || latest.get(arch).attempt < Number(attempt))
      latest.set(arch, { name, attempt: Number(attempt) });
  }
  const missing = ["arm64", "x64"].filter((arch) => !latest.has(arch));
  if (missing.length)
    throw new Error(
      `The run has no signed disk image for: ${missing.join(", ")}`
    );
  return [latest.get("arm64").name, latest.get("x64").name];
}

export function checkLines(output, count) {
  const lines = output
    .split(/\r?\n/)
    .filter((line) => line.startsWith("amble-dmg-check: "));
  if (lines.length !== count)
    throw new Error(
      `Expected ${count} passing disk images, the Mac reported ${lines.length}.`
    );
  return lines;
}

function capture(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    ...options,
  });
  if (result.status !== 0)
    throw new Error(
      `${command} failed: ${
        result.stderr || result.error?.message || result.status
      }`
    );
  return result.stdout ?? "";
}

function runRemoteDistributionCheck([runId, ...flags]) {
  const host = process.env.AMBLE_MAC_SSH;
  if (
    !/^[0-9]+$/.test(runId ?? "") ||
    !host ||
    flags.some((flag) => flag !== "--approve")
  )
    throw new Error(
      "Usage: AMBLE_MAC_SSH=user@host node scripts/notarize-macos-artifacts.mjs remote-distribution-check <run-id> [--approve]"
    );
  const ssh = (command) =>
    capture("ssh", ["-o", "BatchMode=yes", host, command]);
  // Reach the Mac before downloading anything large.
  const node = ssh('command -v node || ls "$HOME/.local/bin/node"').trim();
  const names = latestMacArtifacts(
    capture("gh", [
      "api",
      `repos/${RELEASE_REPOSITORY}/actions/runs/${runId}/artifacts`,
      "--paginate",
      "--jq",
      ".artifacts[].name",
    ]).split("\n")
  );
  const local = mkdtempSync(join(tmpdir(), "amble-dmg-"));
  const remote = ssh(
    'cd "$(mktemp -d /tmp/amble-dmg.XXXXXX)" && pwd -P'
  ).trim();
  try {
    const images = names.map((name, index) => {
      const folder = join(local, String(index));
      capture("gh", [
        "run",
        "download",
        runId,
        "--repo",
        RELEASE_REPOSITORY,
        "-n",
        name,
        "-D",
        folder,
      ]);
      const file = readdirSync(folder, { recursive: true }).find((entry) =>
        entry.endsWith(".dmg")
      );
      if (!file) throw new Error(`${name} holds no disk image.`);
      return { path: join(folder, file), name: file.split(/[\\/]/).pop() };
    });
    const script = fileURLToPath(import.meta.url);
    capture("scp", [
      "-o",
      "BatchMode=yes",
      script,
      ...images.map((image) => image.path),
      `${host}:${remote}/`,
    ]);
    const files = images.map((image) => `'${remote}/${image.name}'`).join(" ");
    const lines = checkLines(
      ssh(
        `'${node}' '${remote}/notarize-macos-artifacts.mjs' distribution-check ${files}`
      ),
      images.length
    );
    process.stdout.write(`${lines.join("\n")}\n`);
    if (!flags.includes("--approve")) return;
    const id = capture("gh", [
      "api",
      `repos/${RELEASE_REPOSITORY}/actions/runs/${runId}/pending_deployments`,
      "--jq",
      `.[] | select(.environment.name == "${RELEASE_ENVIRONMENT}") | .environment.id`,
    ]).trim();
    if (!id)
      throw new Error(`The run is not waiting on ${RELEASE_ENVIRONMENT}.`);
    capture(
      "gh",
      [
        "api",
        "-X",
        "POST",
        `repos/${RELEASE_REPOSITORY}/actions/runs/${runId}/pending_deployments`,
        "--input",
        "-",
      ],
      {
        input: JSON.stringify({
          environment_ids: [Number(id)],
          state: "approved",
          comment: lines.join("\n"),
        }),
      }
    );
    process.stdout.write(`Approved ${RELEASE_ENVIRONMENT} on run ${runId}.\n`);
  } finally {
    ssh(`rm -rf '${remote}'`);
    rmSync(local, { recursive: true, force: true });
  }
}

function main(argv) {
  if (argv[0] === "distribution-check")
    return runDistributionCheck(argv.slice(1));
  if (argv[0] === "require-distribution-check")
    return runRequireDistributionCheck(argv.slice(1));
  if (argv[0] === "remote-distribution-check")
    return runRemoteDistributionCheck(argv.slice(1));
  const options = parseArguments(argv);
  if (options.help) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  options.rcodesign = resolveRcodesign(options.rcodesign);
  const inputs = resolveInputs(options);
  if (inputs.dryRun) {
    printPlan(inputs);
    return;
  }
  validate(inputs);
  const password = readFileSync(inputs.p12PasswordFile, "utf8")
    .split(/\r?\n/)[0]
    .trim();
  if (!password) throw new Error("The p12 password file is empty.");
  runFlow(inputs, { rco: inputs.rcodesign, password });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`notarize-macos-artifacts: ${error.message}\n`);
    process.exitCode = 1;
  }
}
