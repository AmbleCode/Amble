import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, rename, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  npmCliPath,
  npmDistributionTag,
  packageName,
  publishLibraries,
} from "./lib/foundation-cli-distribution.mjs";
import { auditPolicy } from "./lib/foundation-cli-audit.mjs";
import { verifyCliArchiveResolution } from "./lib/foundation-cli-archive-policy.mjs";
import { installedCliDirectory } from "./smoke-foundation-cli.mjs";

export const NPM_REGISTRY = "https://registry.npmjs.org";
export const NPM_PACKAGES = publishLibraries.map(packageName);
const versionPattern =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/;
const integrityPattern = /^sha512-[\da-zA-Z+/]{86}==$/;

export function validateNpmEntries(entries) {
  assert.ok(
    Array.isArray(entries),
    "Expected eight CLI distribution packages."
  );
  assert.deepEqual(
    entries.map((entry) => entry.name),
    NPM_PACKAGES,
    "CLI packages must use the approved scope and dependency publication order."
  );
  for (const entry of entries) {
    assert.match(
      entry.version,
      versionPattern,
      "Expected an exact package version."
    );
    assert.match(
      entry.integrity,
      integrityPattern,
      "Expected archive SHA-512 integrity."
    );
    assert.ok(
      path.isAbsolute(entry.archivePath),
      "Expected a resolved candidate archive."
    );
  }
}

export async function registryVersion(
  entry,
  fetchImpl = fetch,
  timeoutMs = 15_000
) {
  const url = `${NPM_REGISTRY}/${encodeURIComponent(
    entry.name
  )}/${encodeURIComponent(entry.version)}`;
  const response = await fetchImpl(url, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (response.status === 404) return null;
  assert.ok(
    response.ok,
    `npm registry lookup failed with HTTP ${response.status}.`
  );
  const metadata = await response.json();
  assert.equal(
    metadata.name,
    entry.name,
    "npm registry returned a different package."
  );
  assert.equal(
    metadata.version,
    entry.version,
    "npm registry returned a different version."
  );
  assert.equal(
    metadata.dist?.integrity,
    entry.integrity,
    `Published contents differ for ${entry.name}@${entry.version}; advance its source version.`
  );
  if (entry.name === packageName("cli"))
    assert.equal(
      metadata._hasShrinkwrap,
      true,
      "Published CLI metadata must enable its shrinkwrap."
    );
  return metadata;
}

export async function distributeNpm(
  entries,
  {
    publish = false,
    tokenAvailable = false,
    fetchImpl = fetch,
    run = runNpm,
    pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now = Date.now,
    priorResults = [],
    record = async () => {},
  } = {}
) {
  validateNpmEntries(entries);
  assert.ok(
    Array.isArray(priorResults),
    "Publication receipt must list its packages."
  );
  if (priorResults.length) {
    assert.equal(
      priorResults.length,
      entries.length,
      "Publication receipt package count differs."
    );
    for (const [index, result] of priorResults.entries()) {
      const entry = entries[index];
      assert.deepEqual(
        {
          name: result.name,
          version: result.version,
          integrity: result.integrity,
          tag: result.tag,
        },
        {
          name: entry.name,
          version: entry.version,
          integrity: entry.integrity,
          tag: entry.version.includes("-") ? "beta" : "latest",
        },
        "Publication receipt belongs to different archive contents."
      );
      assert.ok(
        ["candidate", "unknown", "accepted", "published", "reused"].includes(
          result.result
        ),
        "Unexpected publication receipt state."
      );
    }
  }
  // Inspect every existing version before making any mutation. A conflict in a
  // later companion must not leave earlier companions newly published.
  const existing = await Promise.all(
    entries.map((entry) => registryVersion(entry, fetchImpl))
  );
  const results = entries.map((entry, index) => ({
    name: entry.name,
    version: entry.version,
    integrity: entry.integrity,
    tag: entry.version.includes("-") ? "beta" : "latest",
    result: existing[index]
      ? "reused"
      : priorResults[index]?.result ?? "candidate",
  }));
  if (publish) {
    assert.ok(
      !results.some((entry) => entry.result === "unknown"),
      "An earlier npm submission has an unknown result; reconcile it before retrying publication."
    );
    // Accepted or previously visible versions can become temporarily absent.
    // Their input-bound receipt permits readback only, never another PUT.
    for (const [index, result] of results.entries())
      if (["published", "reused"].includes(result.result) && !existing[index])
        result.result = "accepted";
  }
  if (publish && results.some((entry) => entry.result === "candidate"))
    assert.ok(tokenAvailable, "NPM_TOKEN is required for new npm versions.");
  const save = () => record(structuredClone(results));
  if (publish) await save();
  for (const [index, entry] of entries.entries()) {
    const result = results[index];
    if (publish && result.result === "candidate") {
      // Save uncertainty before spawning npm so interruption cannot cause a
      // blind retry while the registry is still processing the first request.
      result.result = "unknown";
      await save();
      await run([
        "publish",
        entry.archivePath,
        "--ignore-scripts",
        "--access",
        "public",
        "--tag",
        result.tag,
        "--registry",
        NPM_REGISTRY,
      ]);
      result.result = "accepted";
      await save();
    }
    // Reusing an immutable version does not move a dist-tag back from a newer
    // release. Retry only the absent versions after partial publication.
  }
  if (publish) {
    // The registry has taken longer than five minutes to show a 68 MB package.
    const deadline = now() + 1_800_000;
    while (results.some((entry) => entry.result === "accepted")) {
      const remaining = deadline - now();
      assert.ok(
        remaining > 0,
        "Accepted npm versions are not visible after thirty minutes; retain the receipt and resume readback without republishing."
      );
      const pending = results.flatMap((result, index) =>
        result.result === "accepted" ? [index] : []
      );
      const visible = await Promise.all(
        pending.map((index) =>
          registryVersion(
            entries[index],
            fetchImpl,
            Math.min(15_000, remaining)
          )
        )
      );
      for (const [position, index] of pending.entries())
        if (visible[position]) results[index].result = "published";
      await save();
      if (!results.some((entry) => entry.result === "accepted")) break;
      const delay = Math.min(10_000, deadline - now());
      if (delay > 0) await pause(delay);
    }
  }
  return results;
}

export async function npmPublicationRecorder(manifestFile, sourceCommit) {
  const receiptFile = path.join(
    path.dirname(path.resolve(manifestFile)),
    "npm-publication.json"
  );
  const binding = {
    schemaVersion: 1,
    sourceCommit,
    manifestSha256: createHash("sha256")
      .update(await readFile(manifestFile))
      .digest("hex"),
  };
  let priorResults = [];
  try {
    const receipt = JSON.parse(await readFile(receiptFile, "utf8"));
    for (const [key, value] of Object.entries(binding))
      assert.equal(
        receipt[key],
        value,
        "Publication receipt belongs to a different candidate."
      );
    assert.ok(
      Array.isArray(receipt.packages),
      "Publication receipt must list its packages."
    );
    assert.equal(
      receipt.packages.length,
      NPM_PACKAGES.length,
      "Publication receipt package count differs."
    );
    priorResults = receipt.packages;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return {
    priorResults,
    record: async (packages) => {
      const temporary = `${receiptFile}.tmp`;
      await writeFile(
        temporary,
        `${JSON.stringify({ ...binding, packages }, null, 2)}\n`
      );
      await rename(temporary, receiptFile);
    },
  };
}

function runNpm(args) {
  const result = spawnSync(process.execPath, [npmCliPath(), ...args], {
    stdio: "inherit",
    // The server archive is tens of megabytes; the registry can take minutes to accept it.
    timeout: 900_000,
  });
  assert.equal(
    result.status,
    0,
    "npm publication failed; inspect npm output before retrying."
  );
}

// The approved Microsoft extension set. Each name is bound to its exact declared extension
// dependencies and to where its source-owned producer writes the audit receipt. `amble-agents`
// depends on `amble-studio`, so the dependency is verified and published first.
const VSCODE_EXTENSIONS = {
  "amble-studio": {
    dependencies: [],
    auditFor: (vsix) => vsix.replace(/\.vsix$/, ".audit.json"),
  },
  "amble-agents": {
    dependencies: ["lyrestudio.amble-studio"],
    // The Agents producer appends the receipt suffix instead of replacing `.vsix`.
    auditFor: (vsix) => `${vsix}.audit.json`,
  },
};

export async function resolveVsix(extensionRoot) {
  const root = path.resolve(extensionRoot);
  const manifest = JSON.parse(
    await readFile(path.join(root, "package.json"), "utf8")
  );
  const policy = Object.hasOwn(VSCODE_EXTENSIONS, manifest.name)
    ? VSCODE_EXTENSIONS[manifest.name]
    : undefined;
  assert.ok(policy, "Unexpected Microsoft extension name.");
  assert.equal(
    manifest.publisher,
    "lyrestudio",
    "Unexpected Microsoft publisher."
  );
  assert.match(
    manifest.version,
    versionPattern,
    "Expected an exact extension version."
  );
  assert.deepEqual(
    manifest.extensionDependencies ?? [],
    policy.dependencies,
    "Extension dependencies differ from the approved publication order."
  );
  const vsix = path.join(
    root,
    "artifacts",
    `${manifest.name}-${manifest.version}.vsix`
  );
  const info = await stat(vsix);
  assert.ok(
    info.isFile() && info.size > 0,
    "Expected a nonempty VSIX from the extension producer."
  );
  const audit = policy.auditFor(vsix);
  const receipt = JSON.parse(await readFile(audit, "utf8"));
  const identity = `${manifest.publisher}.${manifest.name}`;
  const sha256 = createHash("sha256")
    .update(await readFile(vsix))
    .digest("hex");
  assert.equal(receipt.passed, true, "The source-owned VSIX audit must pass.");
  assert.equal(receipt.identity, identity, "VSIX audit identity differs.");
  assert.equal(
    receipt.version,
    manifest.version,
    "VSIX audit version differs."
  );
  assert.equal(
    receipt.sha256,
    sha256,
    "VSIX bytes differ from the source-owned audit."
  );
  return {
    root,
    vsix,
    audit,
    version: manifest.version,
    identity,
    sha256,
    dependencies: policy.dependencies,
  };
}

// Checks the installed pair run in app/packages/vscode/src/extension-pair-tests.ts must record.
export const PAIR_ACCEPTANCE_CHECKS = [
  "pair-installed-exact",
  "dependency-activation",
  "agents-accepted-studio-api",
  "shared-connection-offline",
];

// A dependent extension is publishable only with a passing installed-extension receipt that
// names both exact VSIX candidates, dependency first. The receipt is written by
// app/packages/vscode/scripts/test-extension.mjs after a real isolated VS Code run of both
// installed VSIX files; a missing receipt fails closed and is never inferred.
export async function verifyInstalledAcceptance(candidate, dependencyRoot) {
  if (!candidate.dependencies.length) {
    assert.equal(
      dependencyRoot,
      undefined,
      "This extension declares no extension dependency."
    );
    return;
  }
  assert.ok(
    dependencyRoot,
    "A dependent extension requires its verified dependency candidate."
  );
  const dependency = await resolveVsix(dependencyRoot);
  assert.deepEqual(
    [dependency.identity],
    candidate.dependencies,
    "Dependency candidate differs from the declared extension dependency."
  );
  const file = candidate.vsix.replace(/\.vsix$/, ".installed.json");
  let receipt;
  try {
    receipt = JSON.parse(await readFile(file, "utf8"));
  } catch {
    assert.fail(
      `Cross-extension installed acceptance is required: ${path.basename(
        file
      )} is missing or unreadable.`
    );
  }
  assert.equal(
    receipt.passed,
    true,
    "Cross-extension installed acceptance must pass."
  );
  assert.equal(
    receipt.kind,
    "cross-extension-installed",
    "Unexpected installed acceptance kind."
  );
  assert.deepEqual(
    receipt.extensions,
    [dependency, candidate].map(({ identity, version, sha256 }) => ({
      identity,
      version,
      sha256,
    })),
    "Installed acceptance belongs to different extension candidates."
  );
  assert.ok(
    Array.isArray(receipt.checks) &&
      PAIR_ACCEPTANCE_CHECKS.every((check) => receipt.checks.includes(check)),
    "Installed acceptance is missing required checks."
  );
  assert.equal(
    typeof receipt.hostBackedSharedConnection,
    "boolean",
    "Installed acceptance must state whether a real host backed the shared connection."
  );
}

export async function distributeVsix(
  extensionRoot,
  {
    publish = false,
    tokenAvailable = false,
    ready = false,
    run = runVsce,
    dependency,
  } = {}
) {
  const candidate = await resolveVsix(extensionRoot);
  if (publish) {
    assert.ok(
      ready,
      "Microsoft extension publication requires owner readiness."
    );
    assert.ok(
      tokenAvailable,
      "A GitHub OIDC token is required for Microsoft Marketplace publication."
    );
  }
  if (publish || dependency !== undefined)
    await verifyInstalledAcceptance(candidate, dependency);
  if (publish) {
    // Record the attempt before the irreversible Marketplace write. An uncertain result stays
    // "attempting", and a second attempt in the same tree is refused: recovery is reconciling
    // the Marketplace state, never an automatic republish.
    const record = candidate.vsix.replace(/\.vsix$/, ".publication.json");
    const write = (status, flag) =>
      writeFile(
        record,
        JSON.stringify({
          identity: candidate.identity,
          version: candidate.version,
          sha256: candidate.sha256,
          status,
        }) + "\n",
        { flag }
      );
    try {
      await write("attempting", "wx");
    } catch (error) {
      assert.notEqual(
        error.code,
        "EEXIST",
        `${path.basename(
          record
        )} already records a publication attempt; reconcile the Marketplace state before any retry.`
      );
      throw error;
    }
    await run(candidate);
    await write("accepted", "w");
  }
  return candidate;
}

function runVsce({ root, vsix }) {
  // Resolve the producer's locked vsce, never npx's latest registry executable. Amble Agents has
  // no vsce of its own: its package script reuses the sibling Studio toolchain after checking the
  // two lockfiles match (app/packages/vscode-agents/scripts/tooling.mjs), so publishing does too.
  const owners = [root, path.resolve(root, "..", "vscode")];
  const requireExtension = owners
    .map((owner) => createRequire(path.join(owner, "package.json")))
    .find((candidate) => {
      try {
        candidate.resolve("@vscode/vsce/package.json");
        return true;
      } catch {
        return false;
      }
    });
  assert.ok(requireExtension, "The extension toolchain must provide vsce.");
  const manifestPath = requireExtension.resolve("@vscode/vsce/package.json");
  const manifest = requireExtension("@vscode/vsce/package.json");
  const bin =
    typeof manifest.bin === "string" ? manifest.bin : manifest.bin.vsce;
  assert.equal(
    typeof bin,
    "string",
    "The extension toolchain must provide vsce."
  );
  const result = spawnSync(
    process.execPath,
    [
      path.resolve(path.dirname(manifestPath), bin),
      "publish",
      "--oidc",
      "--packagePath",
      vsix,
    ],
    { cwd: root, stdio: "inherit", timeout: 120_000 }
  );
  assert.equal(
    result.status,
    0,
    "Microsoft Marketplace publication failed; inspect vsce output."
  );
}

function argumentsFor(argv) {
  const [target, ...args] = argv;
  assert.ok(
    ["npm", "vscode"].includes(target),
    "Select npm or vscode distribution."
  );
  const values = { target, publish: false };
  while (args.length) {
    const key = args.shift();
    if (key === "--publish") {
      assert.equal(values.publish, false, "Duplicate --publish.");
      values.publish = true;
    } else {
      assert.ok(
        [
          "--manifest",
          "--source-commit",
          "--extension",
          "--acceptance",
          "--dependency",
        ].includes(key),
        "Unknown argument."
      );
      assert.ok(
        args.length && !args[0].startsWith("--"),
        `Missing value for ${key}.`
      );
      assert.equal(values[key], undefined, `Duplicate ${key}.`);
      values[key] = args.shift();
    }
  }
  return values;
}

export async function loadNpmCandidate(manifestFile, sourceCommit) {
  assert.match(
    sourceCommit,
    /^[a-f\d]{40}$/,
    "Expected the exact candidate source commit."
  );
  const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
  assert.equal(
    manifest.schemaVersion,
    1,
    "Unexpected CLI distribution manifest schema."
  );
  assert.equal(
    manifest.source?.commit,
    sourceCommit,
    "CLI manifest belongs to different source."
  );
  assert.equal(
    manifest.packageName,
    packageName("cli"),
    "Unexpected root CLI package."
  );
  assert.equal(
    manifest.tag,
    npmDistributionTag(manifest.version),
    "CLI distribution channel must match its exact version."
  );
  assert.deepEqual(
    manifest.bins,
    ["lyre", "lyre-foundation", "amble-foundation", "paseo"],
    "CLI aliases differ."
  );
  assert.deepEqual(
    manifest.publishOrder,
    NPM_PACKAGES,
    "CLI publication order differs."
  );
  assert.ok(
    Array.isArray(manifest.packages),
    "CLI manifest must list its eight packages."
  );
  assert.equal(
    manifest.packages.length,
    NPM_PACKAGES.length,
    "Expected eight CLI packages."
  );
  const root = path.dirname(path.resolve(manifestFile));
  const inputBytes = await readFile(path.join(root, "input-inventory.json"));
  assert.equal(
    createHash("sha256").update(inputBytes).digest("hex"),
    manifest.source.inventorySha256,
    "CLI input inventory differs from its producer manifest."
  );
  const entries = await Promise.all(
    manifest.packages.map(async (entry) => {
      assert.equal(
        path.basename(entry.filename),
        entry.filename,
        "Archive must stay beside manifest."
      );
      assert.ok(entry.filename.endsWith(".tgz"), "Expected an npm tarball.");
      const archivePath = path.join(root, entry.filename);
      const bytes = await readFile(archivePath);
      const integrity = `sha512-${createHash("sha512")
        .update(bytes)
        .digest("base64")}`;
      assert.equal(
        bytes.length,
        entry.size,
        "CLI archive size differs from its producer manifest."
      );
      assert.equal(
        createHash("sha256").update(bytes).digest("hex"),
        entry.sha256,
        "CLI archive SHA-256 differs from its producer manifest."
      );
      assert.equal(
        integrity,
        entry.integrity,
        "CLI archive differs from its producer manifest."
      );
      assert.equal(
        entry.manifest?.name,
        entry.name,
        "CLI npm manifest identity differs."
      );
      assert.equal(
        entry.manifest?.version,
        entry.version,
        "CLI npm manifest version differs."
      );
      return {
        name: entry.name,
        version: entry.version,
        integrity,
        archivePath,
      };
    })
  );
  validateNpmEntries(entries);
  assert.equal(
    manifest.version,
    entries.at(-1).version,
    "Root CLI version differs."
  );
  return entries;
}

export async function verifyNpmAcceptance(
  manifestFile,
  acceptanceDirectory,
  sourceCommit
) {
  const root = path.dirname(path.resolve(manifestFile));
  const accepted = path.resolve(acceptanceDirectory);
  const [manifestBytes, inputBytes, acceptanceBytes, auditBytes] =
    await Promise.all([
      readFile(manifestFile),
      readFile(path.join(root, "input-inventory.json")),
      readFile(path.join(accepted, "acceptance.json")),
      readFile(path.join(accepted, "dependency-audit.json")),
    ]);
  const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
  const manifest = JSON.parse(manifestBytes);
  const acceptance = JSON.parse(acceptanceBytes);
  const audit = JSON.parse(auditBytes);
  const manifestSha256 = digest(manifestBytes);
  assert.equal(
    manifest.source?.commit,
    sourceCommit,
    "Acceptance belongs to different source."
  );
  assert.equal(
    digest(inputBytes),
    manifest.source.inventorySha256,
    "Audit input inventory differs."
  );
  assert.equal(
    acceptance.passed,
    true,
    "Installed lifecycle acceptance must pass."
  );
  assert.equal(
    acceptance.manifestSha256,
    manifestSha256,
    "Installed acceptance belongs to different candidate."
  );
  assert.deepEqual(
    acceptance.source,
    manifest.source,
    "Installed acceptance source differs."
  );
  assert.equal(
    audit.schemaVersion,
    1,
    "Unexpected installed dependency audit schema."
  );
  assert.equal(audit.passed, true, "Installed dependency audit must pass.");
  assert.equal(
    audit.error,
    undefined,
    "Installed dependency audit contains an error."
  );
  assert.equal(
    audit.audit?.error,
    undefined,
    "npm advisory request contains an error."
  );
  assert.equal(
    audit.manifestSha256,
    manifestSha256,
    "Dependency audit belongs to different candidate."
  );
  assert.deepEqual(
    audit.source,
    manifest.source,
    "Dependency audit source differs."
  );
  assert.equal(
    audit.registry,
    `${NPM_REGISTRY}/`,
    "Dependency audit must use the official registry."
  );
  assert.equal(
    audit.installedDirectory,
    installedCliDirectory(path.join(accepted, "install")),
    "Dependency audit belongs to another installed tree."
  );
  assert.ok(
    Array.isArray(audit.inventory) && audit.inventory.length > 0,
    "Dependency audit inventory is missing."
  );
  assert.equal(
    audit.inventorySha256,
    digest(JSON.stringify(audit.inventory)),
    "Dependency audit inventory hash differs."
  );
  for (const entry of audit.inventory) {
    if (entry.location) verifyCliArchiveResolution(entry.location, entry);
  }
  const lockSha256 = JSON.parse(inputBytes).find(
    (item) => item.library === "cli"
  )?.shrinkwrap?.sha256;
  assert.match(
    lockSha256 ?? "",
    /^[a-f\d]{64}$/,
    "Candidate shrinkwrap binding is missing."
  );
  assert.equal(
    audit.shrinkwrapSha256,
    lockSha256,
    "Installed audit shrinkwrap differs from candidate."
  );
  const policy = auditPolicy(audit.audit);
  assert.equal(
    policy.passed,
    true,
    "Installed CLI has high or critical vulnerabilities."
  );
  assert.deepEqual(
    audit.policy,
    policy,
    "Dependency audit severity policy differs."
  );
  assert.equal(
    acceptance.dependencyAudit?.passed,
    true,
    "Acceptance must include a passing dependency audit."
  );
  assert.equal(
    acceptance.dependencyAudit.receipt,
    "dependency-audit.json",
    "Unexpected dependency audit receipt."
  );
  assert.equal(
    acceptance.dependencyAudit.inventorySha256,
    audit.inventorySha256,
    "Acceptance references different installed inventory."
  );
  assert.deepEqual(
    acceptance.dependencyAudit.policy,
    policy,
    "Acceptance references different audit policy."
  );
  return {
    manifestSha256,
    inventorySha256: audit.inventorySha256,
    shrinkwrapSha256: lockSha256,
    policy,
  };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const args = argumentsFor(process.argv.slice(2));
    if (args.target === "npm") {
      const entries = await loadNpmCandidate(
        args["--manifest"],
        args["--source-commit"]
      );
      assert.ok(
        !args.publish || args["--acceptance"],
        "npm publication requires exact installed acceptance and audit receipts."
      );
      if (args["--acceptance"])
        await verifyNpmAcceptance(
          args["--manifest"],
          args["--acceptance"],
          args["--source-commit"]
        );
      const results = await distributeNpm(entries, {
        publish: args.publish,
        tokenAvailable: Boolean(process.env.NODE_AUTH_TOKEN),
        ...(args.publish
          ? await npmPublicationRecorder(
              args["--manifest"],
              args["--source-commit"]
            )
          : {}),
      });
      console.log(
        JSON.stringify({
          sourceCommit: args["--source-commit"],
          packages: results,
        })
      );
    } else {
      const candidate = await distributeVsix(args["--extension"], {
        publish: args.publish,
        tokenAvailable: Boolean(process.env.ACTIONS_ID_TOKEN_REQUEST_URL),
        ready:
          (process.env.AMBLE_VSCODE_RELEASE_READY ??
            process.env.AMBLE_VSCODE_RELEASE_READY) === "true",
        dependency: args["--dependency"],
      });
      console.log(`vsix=${candidate.vsix}`);
      console.log(`audit=${candidate.audit}`);
      console.log(`version=${candidate.version}`);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
