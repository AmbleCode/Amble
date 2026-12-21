import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  mkdtemp,
  mkdir,
  readFile,
  rename,
  writeFile,
  rm,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { validateCliManifest } from "./smoke-foundation-cli.mjs";
import {
  distributeNpm,
  distributeVsix,
  loadNpmCandidate,
  npmPublicationRecorder,
  verifyNpmAcceptance,
  NPM_PACKAGES,
  NPM_REGISTRY,
  PAIR_ACCEPTANCE_CHECKS,
  registryVersion,
  resolveVsix,
  validateNpmEntries,
} from "./foundation-distribution.mjs";

const requireApp = createRequire(
  new URL("../app/package.json", import.meta.url)
);
const { load } = requireApp("js-yaml");
const workflow = (name) =>
  load(
    readFileSync(
      new URL(`../.github/workflows/${name}.yml`, import.meta.url),
      "utf8"
    )
  );
const sourceCommit = "a".repeat(40);
const integrity = (bytes) =>
  `sha512-${createHash("sha512").update(bytes).digest("base64")}`;
const entries = () =>
  NPM_PACKAGES.map((name, index) => ({
    name,
    version: index === 0 ? "0.9.7-beta.106" : "0.11.0-beta.3",
    archivePath: path.resolve(`candidate-${index}.tgz`),
    integrity: integrity(`candidate ${index}`),
  }));
const metadata = (entry) => ({
  name: entry.name,
  version: entry.version,
  dist: { integrity: entry.integrity },
  _hasShrinkwrap: entry.name === NPM_PACKAGES.at(-1),
});

function registry(store) {
  return async (url) => {
    assert.ok(
      url.startsWith(`${NPM_REGISTRY}/`),
      "Only the public npm registry is queried."
    );
    const name = decodeURIComponent(new URL(url).pathname.split("/")[1]);
    const value = store.get(name);
    return {
      ok: Boolean(value),
      status: value ? 200 : 404,
      json: async () => value,
    };
  };
}

test("only the eight canonical organization packages are admitted, with no personal-scope writes", async () => {
  assert.deepEqual(NPM_PACKAGES, [
    "@amblecode/protocol",
    "@amblecode/relay",
    "@amblecode/highlight",
    "@amblecode/client",
    "@amblecode/plugin",
    "@amblecode/document-readers",
    "@amblecode/server",
    "@amblecode/cli",
  ]);
  const candidates = entries();
  const personal = candidates.map((entry, index) => ({
    ...entry,
    name:
      index === NPM_PACKAGES.length - 1
        ? "@retiredowner/amble-studio"
        : `@retiredowner/amble-studio-${
            [
              "protocol",
              "relay",
              "highlight",
              "client",
              "plugin",
              "document-readers",
              "server",
            ][index]
          }`,
  }));
  for (const changed of [
    personal,
    candidates.map((entry, index) =>
      index === NPM_PACKAGES.length - 1 ? personal[index] : entry
    ),
  ]) {
    await assert.rejects(
      distributeNpm(changed, {
        publish: true,
        tokenAvailable: true,
        fetchImpl: () =>
          assert.fail(
            "Retired personal scope must be denied before registry access."
          ),
        run: () => assert.fail("No personal PUT."),
      }),
      /approved scope/
    );
  }
  await assert.rejects(
    distributeNpm(candidates, {
      publish: true,
      tokenAvailable: true,
      priorResults: personal.map((entry) => ({
        name: entry.name,
        version: entry.version,
        integrity: entry.integrity,
        tag: "beta",
        result: "accepted",
      })),
      fetchImpl: () =>
        assert.fail(
          "Historic personal receipts cannot resume org publication."
        ),
      run: () => assert.fail("Receipt migration cannot submit archives."),
    }),
    /different archive contents/
  );
});

test("organization candidate loader rejects retired personal roots and mixed companion metadata", async (t) => {
  const f = await fixture(t);
  f.manifest.packageName = "@retiredowner/amble-studio";
  await writeFile(f.manifestFile, JSON.stringify(f.manifest));
  await assert.rejects(
    loadNpmCandidate(f.manifestFile, sourceCommit),
    /Unexpected root CLI package/
  );
  f.manifest.packageName = "@amblecode/cli";
  f.manifest.packages[0].name = "@retiredowner/amble-studio-protocol";
  await writeFile(f.manifestFile, JSON.stringify(f.manifest));
  await assert.rejects(loadNpmCandidate(f.manifestFile, sourceCommit));
});

function vsJobPermissions() {
  return workflow("foundation-distribution-artifacts").jobs.vscode.permissions;
}

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-distribution-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const packages = await Promise.all(
    entries().map(async (entry, index) => {
      const filename = `candidate-${index}.tgz`;
      const bytes = Buffer.from(`candidate ${index}`);
      await writeFile(path.join(root, filename), bytes);
      return {
        name: entry.name,
        version: entry.version,
        filename,
        integrity: entry.integrity,
        size: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        manifest: { name: entry.name, version: entry.version },
      };
    })
  );
  const manifestFile = path.join(root, "npm-cli-manifest.json");
  const inputBytes = Buffer.from('["exact prepared inputs"]');
  await writeFile(path.join(root, "input-inventory.json"), inputBytes);
  const manifest = {
    schemaVersion: 1,
    source: {
      commit: sourceCommit,
      inventorySha256: createHash("sha256").update(inputBytes).digest("hex"),
    },
    packageName: NPM_PACKAGES.at(-1),
    version: packages.at(-1).version,
    tag: "beta",
    bins: ["lyre", "lyre-foundation", "amble-foundation", "paseo"],
    publishOrder: NPM_PACKAGES,
    packages,
  };
  await writeFile(manifestFile, JSON.stringify(manifest));
  return { root, manifestFile, manifest };
}

test("candidate loader binds the exact source and every archive to the producer manifest", async (t) => {
  const f = await fixture(t);
  const loaded = await loadNpmCandidate(f.manifestFile, sourceCommit);
  assert.deepEqual(
    loaded.map((entry) => entry.name),
    NPM_PACKAGES
  );
  await assert.rejects(
    loadNpmCandidate(f.manifestFile, "b".repeat(40)),
    /different source/
  );
  await writeFile(
    path.join(f.root, f.manifest.packages.at(-1).filename),
    "changed CLI"
  );
  await assert.rejects(
    loadNpmCandidate(f.manifestFile, sourceCommit),
    /differs from its producer/
  );
});

test("stable latest candidates pass both publication and installed-smoke manifest gates", async (t) => {
  const f = await fixture(t);
  f.manifest.version = "0.11.2";
  f.manifest.tag = "latest";
  f.manifest.packages.at(-1).version = "0.11.2";
  f.manifest.packages.at(-1).manifest.version = "0.11.2";
  await writeFile(f.manifestFile, JSON.stringify(f.manifest));
  const loaded = await loadNpmCandidate(f.manifestFile, sourceCommit);
  assert.equal(loaded.at(-1).version, "0.11.2");
  assert.equal(loaded[0].version, "0.9.7-beta.106");
  assert.doesNotThrow(() => validateCliManifest(f.manifest, f.root));
  for (const tag of ["beta", "next", undefined]) {
    const changed = { ...f.manifest, tag };
    await writeFile(f.manifestFile, JSON.stringify(changed));
    await assert.rejects(loadNpmCandidate(f.manifestFile, sourceCommit));
    assert.throws(() => validateCliManifest(changed, f.root));
  }
  f.manifest.packages.at(-1).version = "0.11.2-beta.1";
  await writeFile(f.manifestFile, JSON.stringify(f.manifest));
  await assert.rejects(loadNpmCandidate(f.manifestFile, sourceCommit));
  assert.throws(() => validateCliManifest(f.manifest, f.root));
  f.manifest.version = "0.11.2-beta.1";
  f.manifest.packages.at(-1).manifest.version = "0.11.2-beta.1";
  await writeFile(f.manifestFile, JSON.stringify(f.manifest));
  await assert.rejects(loadNpmCandidate(f.manifestFile, sourceCommit));
  assert.throws(() => validateCliManifest(f.manifest, f.root));
});

test("stable packages publish on latest while prerelease companions retain beta", async () => {
  const candidates = entries().map((entry, index) => ({
    ...entry,
    version: index === 0 ? entry.version : "0.11.2",
  }));
  const store = new Map();
  const writes = [];
  const results = await distributeNpm(candidates, {
    publish: true,
    tokenAvailable: true,
    fetchImpl: registry(store),
    run: (args) => {
      const entry = candidates.find(
        (candidate) => candidate.archivePath === args[1]
      );
      writes.push({ name: entry.name, tag: args[args.indexOf("--tag") + 1] });
      store.set(entry.name, metadata(entry));
    },
  });
  assert.deepEqual(
    writes,
    candidates.map((entry, index) => ({
      name: entry.name,
      tag: index === 0 ? "beta" : "latest",
    }))
  );
  assert.ok(results.every((entry) => entry.result === "published"));
});

test("producer schema, aliases, publication order and input inventory are verified", async (t) => {
  const f = await fixture(t);
  for (const change of [
    { schemaVersion: 2 },
    { bins: ["paseo"] },
    { publishOrder: [...NPM_PACKAGES].reverse() },
    { tag: "latest" },
    { version: "0.11.0-beta.2" },
  ]) {
    await writeFile(
      f.manifestFile,
      JSON.stringify({ ...f.manifest, ...change })
    );
    await assert.rejects(loadNpmCandidate(f.manifestFile, sourceCommit));
  }
  await writeFile(f.manifestFile, JSON.stringify(f.manifest));
  await writeFile(path.join(f.root, "input-inventory.json"), "changed inputs");
  await assert.rejects(
    loadNpmCandidate(f.manifestFile, sourceCommit),
    /input inventory differs/
  );
});

test("archive traversal and upstream first-party substitution are denied", async (t) => {
  const f = await fixture(t);
  f.manifest.packages[0].filename = "../elsewhere.tgz";
  await writeFile(f.manifestFile, JSON.stringify(f.manifest));
  await assert.rejects(
    loadNpmCandidate(f.manifestFile, sourceCommit),
    /beside manifest/
  );
  const candidate = entries();
  candidate.at(-1).name = "@getpaseo/cli";
  assert.throws(() => validateNpmEntries(candidate), /approved scope/);
  assert.throws(
    () => validateNpmEntries(entries().reverse()),
    /publication order/
  );
  const badVersion = entries();
  badVersion[0].version = "latest\nextra=value";
  assert.throws(() => validateNpmEntries(badVersion), /exact package version/);
});

test("npm publication binds lifecycle and actual-tree audit evidence and denies changed or failed receipts", async (t) => {
  const f = await fixture(t);
  const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
  const lockSha256 = digest("exact shrinkwrap");
  const input = Buffer.from(
    JSON.stringify([{ library: "cli", shrinkwrap: { sha256: lockSha256 } }])
  );
  f.manifest.source.inventorySha256 = digest(input);
  await writeFile(path.join(f.root, "input-inventory.json"), input);
  const manifestBytes = JSON.stringify(f.manifest);
  await writeFile(f.manifestFile, manifestBytes);
  const accepted = path.join(f.root, "acceptance");
  await mkdir(accepted);
  const inventory = f.manifest.packages.map((entry, index) => ({
    location:
      index === NPM_PACKAGES.length - 1
        ? ""
        : `node_modules/@getpaseo/${
            [
              "protocol",
              "relay",
              "highlight",
              "client",
              "plugin",
              "document-readers",
              "server",
            ][index]
          }`,
    name: entry.name,
    version: entry.version,
    integrity: entry.integrity,
  }));
  const sourceXlsx = JSON.parse(
    readFileSync(new URL("../app/package-lock.json", import.meta.url))
  ).packages["node_modules/xlsx"];
  inventory.push({
    ...sourceXlsx,
    location: "node_modules/xlsx",
    name: "xlsx",
    installName: "xlsx",
    link: false,
  });
  const policy = {
    passed: true,
    maximumSeverity: "moderate",
    counts: { info: 0, low: 0, moderate: 2, high: 0, critical: 0, total: 2 },
  };
  const audit = {
    schemaVersion: 1,
    passed: true,
    manifestSha256: digest(manifestBytes),
    source: f.manifest.source,
    registry: `${NPM_REGISTRY}/`,
    installedDirectory: path.join(
      accepted,
      "install",
      process.platform === "win32" ? "node_modules" : "lib/node_modules",
      NPM_PACKAGES.at(-1)
    ),
    inventory,
    inventorySha256: digest(JSON.stringify(inventory)),
    shrinkwrapSha256: lockSha256,
    audit: { metadata: { vulnerabilities: policy.counts } },
    policy,
  };
  const acceptance = {
    passed: true,
    manifestSha256: audit.manifestSha256,
    source: f.manifest.source,
    dependencyAudit: {
      passed: true,
      receipt: "dependency-audit.json",
      inventorySha256: audit.inventorySha256,
      policy,
    },
  };
  const save = async (acceptedValue, auditValue) => {
    await writeFile(
      path.join(accepted, "acceptance.json"),
      JSON.stringify(acceptedValue)
    );
    await writeFile(
      path.join(accepted, "dependency-audit.json"),
      JSON.stringify(auditValue)
    );
  };
  await save(acceptance, audit);
  assert.deepEqual(
    (await verifyNpmAcceptance(f.manifestFile, accepted, sourceCommit)).policy,
    policy
  );
  // Rebinding all receipt hashes cannot authorize a different CDN artifact.
  for (const change of [
    { integrity: "sha512-different" },
    { version: "0.18.5" },
    { name: "other" },
    { resolved: sourceXlsx.resolved + "?cache=1" },
    { resolved: "https://registry.npmjs.org/xlsx/-/xlsx-0.20.3.tgz" },
  ]) {
    const changedAudit = structuredClone(audit);
    Object.assign(changedAudit.inventory.at(-1), change);
    changedAudit.inventorySha256 = digest(
      JSON.stringify(changedAudit.inventory)
    );
    const changedAcceptance = structuredClone(acceptance);
    changedAcceptance.dependencyAudit.inventorySha256 =
      changedAudit.inventorySha256;
    await save(changedAcceptance, changedAudit);
    await assert.rejects(
      verifyNpmAcceptance(f.manifestFile, accepted, sourceCommit),
      /source-locked artifact/
    );
  }
  for (const mutate of [
    (value) => {
      value.passed = false;
    },
    (value) => {
      value.manifestSha256 = "different";
    },
    (value) => {
      value.source.commit = "different";
    },
    (value) => {
      value.dependencyAudit.passed = false;
    },
    (value) => {
      value.dependencyAudit.receipt = "../other.json";
    },
    (value) => {
      value.dependencyAudit.inventorySha256 = "different";
    },
    (value) => {
      value.dependencyAudit.policy.maximumSeverity = "high";
    },
  ]) {
    const changed = structuredClone(acceptance);
    mutate(changed);
    await save(changed, audit);
    await assert.rejects(
      verifyNpmAcceptance(f.manifestFile, accepted, sourceCommit)
    );
  }
  for (const mutate of [
    (value) => {
      value.schemaVersion = 2;
    },
    (value) => {
      value.passed = false;
    },
    (value) => {
      value.error = "audit unavailable";
    },
    (value) => {
      value.audit.error = "advisories unavailable";
    },
    (value) => {
      value.manifestSha256 = "different";
    },
    (value) => {
      value.source.commit = "different";
    },
    (value) => {
      value.registry = "https://example.invalid/";
    },
    (value) => {
      value.installedDirectory = f.root;
    },
    (value) => {
      value.inventory.push({ name: "changed" });
    },
    (value) => {
      value.inventorySha256 = "different";
    },
    (value) => {
      value.shrinkwrapSha256 = "different";
    },
    (value) => {
      value.policy.maximumSeverity = "high";
    },
    (value) => {
      value.audit.metadata.vulnerabilities.high = 1;
    },
    (value) => {
      value.audit.metadata.vulnerabilities.critical = 1;
    },
    (value) => {
      delete value.audit.metadata.vulnerabilities.high;
    },
  ]) {
    const changed = structuredClone(audit);
    mutate(changed);
    await save(acceptance, changed);
    await assert.rejects(
      verifyNpmAcceptance(f.manifestFile, accepted, sourceCommit)
    );
  }
  await save(acceptance, audit);
  await assert.rejects(
    verifyNpmAcceptance(f.manifestFile, accepted, "b".repeat(40)),
    /different source/
  );
  await rm(path.join(accepted, "dependency-audit.json"));
  await assert.rejects(
    verifyNpmAcceptance(f.manifestFile, accepted, sourceCommit),
    /ENOENT/
  );
});

test("npm publish command refuses missing acceptance before any registry request", async (t) => {
  const f = await fixture(t);
  const preload = path.join(f.root, "deny-registry.mjs");
  await writeFile(
    preload,
    "globalThis.fetch = () => { throw new Error('Registry must not be queried'); };\n"
  );
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      pathToFileURL(preload).href,
      fileURLToPath(new URL("foundation-distribution.mjs", import.meta.url)),
      "npm",
      "--manifest",
      f.manifestFile,
      "--source-commit",
      sourceCommit,
      "--publish",
    ],
    { encoding: "utf8", windowsHide: true, timeout: 10000 }
  );
  assert.equal(result.status, 1);
  assert.match(
    result.stderr,
    /requires exact installed acceptance and audit receipts/
  );
});

test("dry run checks all eight versions without publishing candidates", async () => {
  const writes = [];
  const results = await distributeNpm(entries(), {
    fetchImpl: registry(new Map()),
    run: (args) => writes.push(args),
  });
  assert.ok(
    results.every(
      (entry) => entry.result === "candidate" && entry.tag === "beta"
    )
  );
  assert.deepEqual(writes, []);
});

test("a document-reader immutable version conflict stops every package submission", async () => {
  const candidates = entries();
  const reader = candidates.find(
    (entry) => entry.name === "@amblecode/document-readers"
  );
  assert.ok(
    reader,
    "Document readers must be a first-party archive before its consumers."
  );
  const changed = {
    ...metadata(reader),
    dist: { integrity: integrity("different reader bytes") },
  };
  await assert.rejects(
    distributeNpm(candidates, {
      publish: true,
      tokenAvailable: true,
      fetchImpl: registry(new Map([[reader.name, changed]])),
      run: () =>
        assert.fail(
          "No package may be submitted before all immutable versions match."
        ),
    }),
    /Published contents differ for @amblecode\/document-readers/
  );
});

test("retries reuse matching published contents without moving dist-tags or needing a token", async () => {
  const candidates = entries();
  const results = await distributeNpm(candidates, {
    publish: true,
    fetchImpl: registry(
      new Map(candidates.map((entry) => [entry.name, metadata(entry)]))
    ),
    run: () => assert.fail("No write for an identical published version."),
  });
  assert.ok(results.every((entry) => entry.result === "reused"));
});

test("a later package collision blocks all new publications", async () => {
  const candidates = entries();
  const changed = metadata({
    ...candidates.at(-1),
    integrity: integrity("other CLI source"),
  });
  await assert.rejects(
    distributeNpm(candidates, {
      publish: true,
      tokenAvailable: true,
      fetchImpl: registry(new Map([[candidates.at(-1).name, changed]])),
      run: () =>
        assert.fail("No partial writes before a known version collision."),
    }),
    /advance its source version/
  );
});

test("a missing token or registry outage never starts publication", async () => {
  await assert.rejects(
    distributeNpm(entries(), {
      publish: true,
      fetchImpl: registry(new Map()),
      run: () => assert.fail("Missing credentials cannot publish."),
    }),
    /NPM_TOKEN/
  );
  for (const status of [401, 403, 429, 500])
    await assert.rejects(
      distributeNpm(entries(), {
        publish: true,
        tokenAvailable: true,
        fetchImpl: async () => ({ ok: false, status }),
        run: () => assert.fail("An outage is not an absent version."),
      }),
      /registry lookup failed/
    );
});

test("registry identity mismatches and incomplete integrity metadata fail closed", async () => {
  const candidate = entries()[0];
  for (const value of [
    { ...metadata(candidate), name: "@getpaseo/protocol" },
    { ...metadata(candidate), version: "0.9.7-beta.107" },
    { ...metadata(candidate), dist: {} },
  ])
    await assert.rejects(
      registryVersion(candidate, async () => ({
        ok: true,
        status: 200,
        json: async () => value,
      }))
    );
});

test("published CLI shrinkwrap metadata is required before reuse or read-back acceptance", async () => {
  const candidate = entries().at(-1);
  for (const flag of [undefined, false, "true"]) {
    const value = { ...metadata(candidate), _hasShrinkwrap: flag };
    await assert.rejects(
      distributeNpm(entries(), {
        publish: true,
        tokenAvailable: true,
        fetchImpl: registry(new Map([[candidate.name, value]])),
        run: () =>
          assert.fail("Ignored-lock registry metadata cannot permit a write."),
      }),
      /metadata must enable its shrinkwrap/
    );
  }
});

test("partial-publication recovery writes only absent packages, in dependency order, with read-back", async () => {
  const candidates = entries();
  const store = new Map(
    candidates.slice(0, 2).map((entry) => [entry.name, metadata(entry)])
  );
  const writes = [];
  const results = await distributeNpm(candidates, {
    publish: true,
    tokenAvailable: true,
    fetchImpl: registry(store),
    run: (args) => {
      const entry = candidates.find((value) => value.archivePath === args[1]);
      writes.push(entry.name);
      assert.deepEqual(args.slice(2), [
        "--ignore-scripts",
        "--access",
        "public",
        "--tag",
        "beta",
        "--registry",
        NPM_REGISTRY,
      ]);
      store.set(entry.name, metadata(entry));
    },
  });
  assert.deepEqual(writes, NPM_PACKAGES.slice(2));
  assert.deepEqual(
    results.map((entry) => entry.result),
    NPM_PACKAGES.map((_, index) => (index < 2 ? "reused" : "published"))
  );
});

test("an unknown publish result stops dependents and a retry reconciles visible versions", async () => {
  const candidates = entries();
  const store = new Map();
  let attempted = 0;
  let receipt;
  await assert.rejects(
    distributeNpm(candidates, {
      publish: true,
      tokenAvailable: true,
      fetchImpl: registry(store),
      run: () => {
        attempted++;
        throw new Error("lost publish response");
      },
      record: (results) => {
        receipt = results;
      },
    }),
    /lost publish response/
  );
  assert.equal(attempted, 1);
  assert.equal(receipt[0].result, "unknown");
  await assert.rejects(
    distributeNpm(candidates, {
      publish: true,
      tokenAvailable: true,
      fetchImpl: registry(store),
      priorResults: receipt,
      run: () =>
        assert.fail("Unknown acceptance cannot permit a duplicate PUT."),
    }),
    /unknown result/
  );
  store.set(candidates[0].name, metadata(candidates[0]));
  const results = await distributeNpm(candidates, {
    publish: true,
    tokenAvailable: true,
    priorResults: receipt,
    fetchImpl: registry(store),
    run: (args) => {
      const candidate = candidates.find(
        (entry) => entry.archivePath === args[1]
      );
      assert.notEqual(candidate.name, candidates[0].name);
      store.set(candidate.name, metadata(candidate));
    },
  });
  assert.equal(results[0].result, "reused");
});

test("accepted asynchronous publications are submitted once in order and read back in a shared window", async () => {
  const candidates = entries();
  let time = 0;
  const writes = [];
  const receipts = [];
  const results = await distributeNpm(candidates, {
    publish: true,
    tokenAvailable: true,
    now: () => time,
    pause: async (milliseconds) => {
      time += milliseconds;
    },
    record: (value) => {
      receipts.push(value);
    },
    run: (args) => {
      writes.push(
        candidates.find((entry) => entry.archivePath === args[1]).name
      );
    },
    fetchImpl: async (url) => {
      const candidate = candidates.find(
        (entry) =>
          entry.name === decodeURIComponent(new URL(url).pathname.split("/")[1])
      );
      if (time < (candidate === candidates[0] ? 90_000 : 120_000))
        return { status: 404 };
      assert.equal(
        writes.length,
        NPM_PACKAGES.length,
        "Readback waits only after all accepted submissions."
      );
      return { ok: true, status: 200, json: async () => metadata(candidate) };
    },
  });
  assert.deepEqual(writes, NPM_PACKAGES);
  assert.equal(time, 120_000);
  assert.ok(
    receipts.some((receipt) =>
      receipt.every((entry) => entry.result === "accepted")
    )
  );
  assert.ok(
    receipts.some(
      (receipt) =>
        receipt[0].result === "published" &&
        receipt.at(-1).result === "accepted"
    )
  );
  assert.ok(results.every((entry) => entry.result === "published"));
});

test("five-minute processing timeout retains accepted receipts and resume never republishes them", async () => {
  const candidates = entries();
  let time = 0;
  let receipt;
  const writes = [];
  await assert.rejects(
    distributeNpm(candidates, {
      publish: true,
      tokenAvailable: true,
      now: () => time,
      pause: async (milliseconds) => {
        time += milliseconds;
      },
      fetchImpl: async () => {
        assert.ok(
          time < 1_800_000,
          "No request may start after the processing window."
        );
        return { status: 404 };
      },
      run: (args) => {
        writes.push(args[1]);
      },
      record: (value) => {
        receipt = value;
      },
    }),
    /not visible after thirty minutes/
  );
  assert.equal(time, 1_800_000);
  assert.equal(writes.length, NPM_PACKAGES.length);
  assert.ok(receipt.every((entry) => entry.result === "accepted"));
  let reads = 0;
  const results = await distributeNpm(candidates, {
    publish: true,
    priorResults: receipt,
    run: () =>
      assert.fail(
        "Accepted archives must not be submitted again, even without a token."
      ),
    pause: async () => {},
    fetchImpl: async (url) => {
      if (++reads <= NPM_PACKAGES.length) return { status: 404 };
      const name = decodeURIComponent(new URL(url).pathname.split("/")[1]);
      return {
        ok: true,
        status: 200,
        json: async () =>
          metadata(candidates.find((entry) => entry.name === name)),
      };
    },
  });
  assert.ok(results.every((entry) => entry.result === "published"));
});

test("delayed registry mismatches and outages fail without retrying accepted writes", async () => {
  const candidates = entries();
  for (const status of [200, 500]) {
    let requests = 0;
    let writes = 0;
    let receipt;
    await assert.rejects(
      distributeNpm(candidates, {
        publish: true,
        tokenAvailable: true,
        run: () => {
          writes++;
        },
        record: (value) => {
          receipt = value;
        },
        fetchImpl: async () => {
          if (++requests <= NPM_PACKAGES.length) return { status: 404 };
          return {
            status,
            ok: status === 200,
            json: async () =>
              metadata({
                ...candidates[0],
                integrity: integrity("different archive"),
              }),
          };
        },
      })
    );
    assert.equal(writes, NPM_PACKAGES.length);
    assert.ok(receipt.every((entry) => entry.result === "accepted"));
  }
});

test("publication receipts bind candidate and archive identity and persist accepted processing state", async (t) => {
  const f = await fixture(t);
  const candidates = await loadNpmCandidate(f.manifestFile, sourceCommit);
  let saved = await npmPublicationRecorder(f.manifestFile, sourceCommit);
  assert.deepEqual(saved.priorResults, []);
  const states = candidates.map((entry) => ({
    name: entry.name,
    version: entry.version,
    integrity: entry.integrity,
    tag: "beta",
    result: "accepted",
  }));
  await saved.record(states);
  saved = await npmPublicationRecorder(f.manifestFile, sourceCommit);
  assert.deepEqual(saved.priorResults, states);
  await saved.record(
    states.map((entry) => ({ ...entry, result: "published" }))
  );
  assert.ok(
    (
      await npmPublicationRecorder(f.manifestFile, sourceCommit)
    ).priorResults.every((entry) => entry.result === "published")
  );
  await assert.rejects(
    npmPublicationRecorder(f.manifestFile, "b".repeat(40)),
    /different candidate/
  );
  for (const change of [
    { name: "@getpaseo/protocol" },
    { version: "1.0.0" },
    { integrity: integrity("other") },
    { tag: "latest" },
    { result: "forged" },
  ]) {
    const changed = structuredClone(states);
    Object.assign(changed[0], change);
    await assert.rejects(
      distributeNpm(candidates, {
        publish: true,
        priorResults: changed,
        fetchImpl: () =>
          assert.fail("Invalid receipt precedes registry queries."),
      })
    );
  }
  await writeFile(
    path.join(f.root, "npm-publication.json"),
    JSON.stringify({
      schemaVersion: 1,
      sourceCommit,
      manifestSha256: createHash("sha256")
        .update(await readFile(f.manifestFile))
        .digest("hex"),
      packages: [],
    })
  );
  await assert.rejects(
    npmPublicationRecorder(f.manifestFile, sourceCommit),
    /package count differs/
  );
  await saved.record(states);
  await writeFile(
    f.manifestFile,
    (await readFile(f.manifestFile, "utf8")) + "\n"
  );
  await assert.rejects(
    npmPublicationRecorder(f.manifestFile, sourceCommit),
    /different candidate/
  );
});

test("VSIX publication requires its owner readiness, credential and exact identity", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-vsix-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "artifacts"));
  const manifest = {
    publisher: "lyrestudio",
    name: "amble-studio",
    version: "0.1.0",
  };
  await writeFile(path.join(root, "package.json"), JSON.stringify(manifest));
  const vsix = path.join(root, "artifacts", "amble-studio-0.1.0.vsix");
  await writeFile(vsix, "checked producer fixture");
  await writeFile(
    vsix.replace(/\.vsix$/, ".audit.json"),
    JSON.stringify({
      passed: true,
      identity: "lyrestudio.amble-studio",
      version: manifest.version,
      sha256: createHash("sha256")
        .update("checked producer fixture")
        .digest("hex"),
    })
  );
  const candidate = await distributeVsix(root);
  assert.equal(candidate.vsix, vsix);
  const run = () => assert.fail("Deferred extension must not publish.");
  await assert.rejects(
    distributeVsix(root, { publish: true, tokenAvailable: true, run }),
    /readiness/
  );
  await assert.rejects(
    distributeVsix(root, { publish: true, ready: true, run }),
    /OIDC token/
  );
  let published;
  await distributeVsix(root, {
    publish: true,
    ready: true,
    tokenAvailable: true,
    run: (value) => {
      published = value.vsix;
    },
  });
  assert.equal(published, vsix);
  await writeFile(
    path.join(root, "package.json"),
    JSON.stringify({ ...manifest, publisher: "other" })
  );
  await assert.rejects(distributeVsix(root), /Unexpected Microsoft publisher/);
});

test("VSIX publication rejects missing, failed, mismatched and stale source audit evidence", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-vsix-audit-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "artifacts"));
  await writeFile(
    path.join(root, "package.json"),
    JSON.stringify({
      publisher: "lyrestudio",
      name: "amble-studio",
      version: "0.1.0",
    })
  );
  const vsix = path.join(root, "artifacts", "amble-studio-0.1.0.vsix");
  await writeFile(vsix, "checked bytes");
  const audit = vsix.replace(/\.vsix$/, ".audit.json");
  const receipt = {
    passed: true,
    identity: "lyrestudio.amble-studio",
    version: "0.1.0",
    sha256: createHash("sha256").update("checked bytes").digest("hex"),
  };
  const publish = () =>
    distributeVsix(root, {
      publish: true,
      ready: true,
      tokenAvailable: true,
      run: () => assert.fail("Unbound VSIX must not publish."),
    });
  await assert.rejects(publish(), /ENOENT/);
  for (const changed of [
    { ...receipt, passed: false },
    { ...receipt, identity: "other.amble-studio" },
    { ...receipt, version: "0.2.0" },
    { ...receipt, sha256: "0".repeat(64) },
  ]) {
    await writeFile(audit, JSON.stringify(changed));
    await assert.rejects(publish(), /audit/);
  }
  await writeFile(audit, JSON.stringify(receipt));
  await writeFile(vsix, "changed after audit");
  await assert.rejects(publish(), /VSIX bytes differ/);
});

async function vsixFixture(t, name, { dependencies, version = "0.1.0" } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), `amble-vsix-${name}-`));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "artifacts"));
  const manifest = {
    publisher: "lyrestudio",
    name,
    version,
    ...(dependencies ? { extensionDependencies: dependencies } : {}),
  };
  await writeFile(path.join(root, "package.json"), JSON.stringify(manifest));
  const vsix = path.join(root, "artifacts", `${name}-${version}.vsix`);
  await writeFile(vsix, `${name} checked bytes`);
  const sha256 = createHash("sha256")
    .update(`${name} checked bytes`)
    .digest("hex");
  const identity = `lyrestudio.${name}`;
  // The Agents producer appends the receipt suffix; the Studio producer replaces `.vsix`.
  const audit =
    name === "amble-agents"
      ? `${vsix}.audit.json`
      : vsix.replace(/\.vsix$/, ".audit.json");
  await writeFile(
    audit,
    JSON.stringify({ passed: true, identity, version, sha256 })
  );
  return { root, vsix, audit, identity, version, sha256 };
}

test("both approved extensions resolve through their own producer receipt layout", async (t) => {
  const studio = await vsixFixture(t, "amble-studio");
  const agents = await vsixFixture(t, "amble-agents", {
    dependencies: ["lyrestudio.amble-studio"],
  });
  const first = await resolveVsix(studio.root);
  assert.equal(first.audit, studio.audit);
  assert.deepEqual(first.dependencies, []);
  const second = await resolveVsix(agents.root);
  assert.equal(second.vsix, agents.vsix);
  assert.equal(second.audit, agents.audit);
  assert.equal(second.identity, "lyrestudio.amble-agents");
  assert.equal(second.sha256, agents.sha256);
  assert.deepEqual(second.dependencies, ["lyrestudio.amble-studio"]);
  // A receipt in the other producer's layout is not accepted.
  await rename(agents.audit, agents.vsix.replace(/\.vsix$/, ".audit.json"));
  await assert.rejects(resolveVsix(agents.root), /ENOENT/);
});

test("unapproved extension names and changed dependency sets are rejected", async (t) => {
  for (const name of ["amble-other", "constructor"])
    await assert.rejects(
      resolveVsix((await vsixFixture(t, name)).root),
      /Unexpected Microsoft extension name/
    );
  const missing = await vsixFixture(t, "amble-agents");
  await assert.rejects(resolveVsix(missing.root), /dependencies differ/);
  const extra = await vsixFixture(t, "amble-studio", {
    dependencies: ["lyrestudio.amble-agents"],
  });
  await assert.rejects(resolveVsix(extra.root), /dependencies differ/);
});

test("a dependent extension publishes only after dependency-first installed acceptance", async (t) => {
  const studio = await vsixFixture(t, "amble-studio");
  const agents = await vsixFixture(t, "amble-agents", {
    dependencies: ["lyrestudio.amble-studio"],
  });
  const published = [];
  const run = (value) => published.push(value.vsix);
  const publish = (overrides = {}) =>
    distributeVsix(agents.root, {
      publish: true,
      ready: true,
      tokenAvailable: true,
      dependency: studio.root,
      run,
      ...overrides,
    });
  // Private candidate checks work before any acceptance exists.
  assert.equal((await distributeVsix(agents.root)).vsix, agents.vsix);
  await assert.rejects(publish({ ready: false }), /readiness/);
  await assert.rejects(publish({ tokenAvailable: false }), /OIDC token/);
  await assert.rejects(
    publish({ dependency: undefined }),
    /requires its verified dependency/
  );
  await assert.rejects(
    publish({ dependency: agents.root }),
    /Dependency candidate differs/
  );
  await assert.rejects(
    publish(),
    /Cross-extension installed acceptance is required/
  );
  const entry = ({ identity, version, sha256 }) => ({
    identity,
    version,
    sha256,
  });
  const receipt = {
    passed: true,
    kind: "cross-extension-installed",
    extensions: [entry(studio), entry(agents)],
    checks: [...PAIR_ACCEPTANCE_CHECKS],
    hostBackedSharedConnection: false,
  };
  const file = agents.vsix.replace(/\.vsix$/, ".installed.json");
  for (const changed of [
    { ...receipt, passed: false },
    { ...receipt, kind: "unit" },
    { ...receipt, extensions: [...receipt.extensions].reverse() },
    { ...receipt, extensions: [receipt.extensions[0]] },
    {
      ...receipt,
      extensions: [{ ...entry(studio), sha256: "0".repeat(64) }, entry(agents)],
    },
    { ...receipt, checks: PAIR_ACCEPTANCE_CHECKS.slice(1) },
    { ...receipt, checks: undefined },
    { ...receipt, hostBackedSharedConnection: undefined },
  ]) {
    await writeFile(file, JSON.stringify(changed));
    await assert.rejects(publish(), /installed acceptance/i);
  }
  assert.deepEqual(
    published,
    [],
    "No unaccepted candidate may reach publication."
  );
  await writeFile(file, JSON.stringify(receipt));
  await publish();
  assert.deepEqual(published, [agents.vsix]);
  // The independent extension needs no receipt and takes no dependency argument.
  await distributeVsix(studio.root, {
    publish: true,
    ready: true,
    tokenAvailable: true,
    run,
  });
  assert.deepEqual(published, [agents.vsix, studio.vsix]);
  await assert.rejects(
    distributeVsix(studio.root, { dependency: agents.root }),
    /declares no extension dependency/
  );
});

test("a Marketplace publication attempt is recorded first and never repeated in the same tree", async (t) => {
  const studio = await vsixFixture(t, "amble-studio");
  const record = studio.vsix.replace(/\.vsix$/, ".publication.json");
  const options = { publish: true, ready: true, tokenAvailable: true };
  const seen = [];
  await assert.rejects(
    distributeVsix(studio.root, {
      ...options,
      run: async () => {
        seen.push(JSON.parse(await readFile(record, "utf8")).status);
        throw new Error("uncertain result");
      },
    }),
    /uncertain result/
  );
  assert.deepEqual(
    seen,
    ["attempting"],
    "The attempt is recorded before the write."
  );
  const stored = JSON.parse(await readFile(record, "utf8"));
  assert.equal(
    stored.status,
    "attempting",
    "An uncertain result is never recorded as accepted."
  );
  assert.deepEqual(
    {
      identity: stored.identity,
      version: stored.version,
      sha256: stored.sha256,
    },
    {
      identity: studio.identity,
      version: studio.version,
      sha256: studio.sha256,
    }
  );
  await assert.rejects(
    distributeVsix(studio.root, {
      ...options,
      run: () => assert.fail("A recorded attempt must not be republished."),
    }),
    /already records a publication attempt/
  );
  const clean = await vsixFixture(t, "amble-studio");
  await distributeVsix(clean.root, { ...options, run: () => {} });
  const accepted = JSON.parse(
    await readFile(clean.vsix.replace(/\.vsix$/, ".publication.json"), "utf8")
  );
  assert.equal(accepted.status, "accepted");
  const candidate = await vsixFixture(t, "amble-studio");
  await distributeVsix(candidate.root);
  await assert.rejects(
    readFile(candidate.vsix.replace(/\.vsix$/, ".publication.json")),
    /ENOENT/,
    "A private candidate check records no publication."
  );
});

test("the installed-pair producer extends the existing test:extension route without a manual receipt", () => {
  const read = (file) =>
    readFileSync(
      new URL(`../app/packages/vscode/${file}`, import.meta.url),
      "utf8"
    );
  const driver = read("scripts/test-extension.mjs");
  const entry = read("src/extension-tests.ts");
  const pair = read("src/extension-pair-tests.ts");
  const run = driver.indexOf("await runTests(");
  assert.ok(run > 0 && driver.includes('"--agents-vsix"'));
  assert.ok(
    driver.includes("[vsix, agentsVsix].filter(Boolean)"),
    "Studio is installed before Amble Agents."
  );
  assert.ok(
    driver.includes('agentsVsix?.replace(/\\.vsix$/, ".installed.json")')
  );
  assert.ok(
    driver.indexOf('"cross-extension-installed"') > run,
    "The receipt is written only after the installed run resolved."
  );
  assert.ok(
    !driver.slice(0, run).includes("passed: true"),
    "No pass is declared before the run."
  );
  for (const key of ["hostBackedSharedConnection", "checks: observed.checks"])
    assert.ok(driver.includes(key), `Receipt records ${key}.`);
  assert.ok(
    entry.includes("AMBLE_VSCODE_PAIR_TEST") && entry.includes("runPair")
  );
  for (const name of PAIR_ACCEPTANCE_CHECKS)
    assert.ok(
      pair.includes(`checks.push("${name}")`),
      `${name} is produced by the pair run.`
    );
  assert.ok(
    pair.includes("extensionDependencies"),
    "Dependency declaration is observed installed."
  );
});

test("both distribution entry points require shared qualification and desktop publication retains its guard", () => {
  const desktop = workflow("foundation-desktop-release");
  const manual = workflow("foundation-distribution-release");
  for (const caller of [desktop, manual]) {
    assert.equal(
      caller.jobs["release-checks"].uses,
      "./.github/workflows/release-checks.yml"
    );
    assert.ok(caller.jobs.distribution.needs.includes("release-checks"));
    assert.equal(
      caller.jobs.distribution.uses,
      "./.github/workflows/foundation-distribution-artifacts.yml"
    );
  }
  assert.ok(desktop.jobs.distribution.needs.includes("publish"));
  assert.ok(desktop.jobs.distribution.if.includes("inputs.publish"));
  // On: the package lane runs from the public repository and releases go to every channel.
  assert.equal(desktop.on.workflow_dispatch.inputs.update_npm.default, true);
  assert.equal(desktop.on.workflow_dispatch.inputs.update_vscode.default, true);
  assert.equal(manual.on.workflow_dispatch.inputs.publish.default, false);
  assert.equal(manual.on.workflow_dispatch.inputs.protocol_base.required, true);
});

test("the manual gate admits private extension checks while denying unready publication", async (t) => {
  const root = await mkdtemp(
    path.join(os.tmpdir(), "amble-distribution-gate-")
  );
  t.after(() => rm(root, { recursive: true, force: true }));
  const body = workflow("foundation-distribution-release").jobs.verify.steps[0]
    .run;
  const bash =
    process.platform === "win32"
      ? path.join(
          process.env.ProgramFiles ?? "C:/Program Files",
          "Git/bin/bash.exe"
        )
      : "bash";
  const evaluate = (overrides) =>
    spawnSync(bash, ["-c", body], {
      env: {
        ...process.env,
        GITHUB_REF: "refs/tags/desktop-v0.1.7",
        PUBLISH: "true",
        NPM: "true",
        VSCODE: "true",
        VSCODE_READY: "",
        GITHUB_STEP_SUMMARY: path.join(root, "summary.txt"),
        ...overrides,
      },
      encoding: "utf8",
    });
  assert.equal(evaluate({}).status, 0, "Unready extension does not block npm.");
  assert.equal(evaluate({ GITHUB_REF: "refs/heads/main" }).status, 1);
  assert.equal(evaluate({ GITHUB_REF: "refs/tags/unreviewed" }).status, 1);
  assert.equal(evaluate({ NPM: "false" }).status, 1);
  assert.equal(evaluate({ NPM: "false", VSCODE_READY: "true" }).status, 0);
  assert.equal(evaluate({ NPM: "false", VSCODE: "false" }).status, 1);
  assert.equal(
    evaluate({ PUBLISH: "false", GITHUB_REF: "refs/heads/main" }).status,
    0
  );
  assert.equal(
    evaluate({ PUBLISH: "false", NPM: "false", GITHUB_REF: "refs/heads/main" })
      .status,
    0,
    "A private VSIX check must work before Marketplace readiness."
  );
  assert.equal(
    evaluate({ GITHUB_REF: "refs/tags/distribution-v0.1.7-test.2" }).status,
    0
  );
});

test("producer uses source contracts and credentials only after installation and acceptance", () => {
  const producer = workflow("foundation-distribution-artifacts");
  assert.equal(
    producer.on.workflow_dispatch,
    undefined,
    "Producer is only called by guarded workflows."
  );
  const npm = producer.jobs.npm;
  const vscode = producer.jobs.vscode;
  assert.equal(
    npm["runs-on"],
    "windows-2025",
    "Keep the qualified Windows native CLI helpers."
  );
  assert.equal(npm.defaults.run.shell, "bash");
  assert.equal(npm.environment, "${{ inputs.publish && 'npm-release' || '' }}");
  assert.ok(vscode.if.includes("vars.AMBLE_VSCODE_RELEASE_READY == 'true'"));
  assert.ok(vscode.if.includes("!inputs.publish ||"));
  assert.equal(
    vscode.environment,
    "${{ inputs.publish && 'vscode-release' || '' }}"
  );
  assert.equal(npm.concurrency["cancel-in-progress"], false);
  const npmPublish = npm.steps.find((step) => step.env?.NODE_AUTH_TOKEN);
  const smokeIndex = npm.steps.findIndex((step) =>
    step.run?.includes("smoke-foundation-cli.mjs")
  );
  assert.ok(smokeIndex > 0 && npm.steps.indexOf(npmPublish) > smokeIndex);
  assert.equal(npmPublish.if, "inputs.publish");
  assert.equal(npmPublish.env.NODE_AUTH_TOKEN, "${{ secrets.NPM_TOKEN }}");
  assert.match(
    npmPublish.run,
    /--acceptance "\$RUNNER_TEMP\/npm-cli\/acceptance"/
  );
  const npmUpload = npm.steps.find((step) =>
    step.uses?.startsWith("actions/upload-artifact@")
  );
  assert.equal(npmUpload.if, "always()");
  assert.match(npmUpload.with.path, /npm-cli\/npm-publication\.json/);
  assert.ok(
    npm.steps.some(
      (step) => step.run?.includes("--acceptance") && !step.env?.NODE_AUTH_TOKEN
    )
  );
  const vscodePublish = vscode.steps.find(
    (step) => step.env?.AMBLE_VSCODE_RELEASE_READY
  );
  assert.equal(vscodePublish.if, "inputs.publish");
  assert.equal(
    vscodePublish.env.AMBLE_VSCODE_RELEASE_READY,
    "${{ vars.AMBLE_VSCODE_RELEASE_READY }}"
  );
  for (const job of [npm, vscode]) {
    assert.equal(job.steps[0].with.ref, "${{ github.sha }}");
    assert.equal(job.steps[0].with["persist-credentials"], false);
    assert.ok(!job.steps.some((step) => step.run?.includes("release:publish")));
  }
});

test("the npm producer prepares the qualified web UI after compilation and before archive staging", () => {
  const steps = workflow("foundation-distribution-artifacts").jobs.npm.steps;
  const compile = steps.findIndex(
    (step) => step.run === "npm --prefix app run build:server:clean"
  );
  const prepare = steps.findIndex((step) =>
    step.run?.includes("prepare-foundation-cli-web-ui.mjs")
  );
  const pack = steps.findIndex((step) =>
    step.run?.includes("scripts/package-foundation-cli.mjs")
  );
  assert.ok(compile >= 0 && prepare > compile && pack > prepare);
  assert.match(steps[pack].run, /amble-version\.json/);
  assert.match(steps[pack].run, /--release-version "\$release_version"/);
  assert.match(
    steps[prepare].run,
    /--foundation app --output "\$RUNNER_TEMP\/npm-cli-web-ui"/
  );
  assert.equal(steps[prepare].env?.NODE_AUTH_TOKEN, undefined);
  const uploaded = steps.find((step) =>
    step.uses?.startsWith("actions/upload-artifact@")
  );
  assert.equal(uploaded.if, "always()");
  assert.match(uploaded.with.path, /npm-cli-web-ui\/\*\.json/);
});

test("extension checks prepare its browser toolchain and require source and exact VSIX activation", () => {
  const { steps } = workflow("foundation-distribution-artifacts").jobs.vscode;
  const indexOf = (text) => steps.findIndex((step) => step.run?.includes(text));
  const shared = indexOf("npm --prefix app ci");
  const protocol = indexOf("build:protocol:clean");
  const isolated = indexOf("npm --prefix app/packages/vscode ci");
  const chromium = indexOf("cli.js install --with-deps chromium");
  const check = indexOf("run check");
  const build = indexOf("npm --prefix app/packages/vscode run build");
  const activation = indexOf("run test:extension");
  const pack = indexOf("run package");
  const identity = indexOf("vscode --extension");
  const installed = indexOf("test:extension -- --vsix");
  const publication = indexOf("--publish");
  assert.ok(shared >= 0 && protocol > shared && isolated > protocol);
  assert.match(steps[protocol].run, /build:relay:clean/);
  assert.match(steps[isolated].run, /ci --ignore-scripts --workspaces=false/);
  assert.ok(chromium > isolated && check > chromium);
  assert.match(steps[chromium].run, /apt-get install -y xauth libgtk-3-0t64/);
  assert.match(
    steps[chromium].run,
    /node app\/packages\/vscode\/node_modules\/playwright\/cli\.js install/
  );
  assert.ok(build > check && activation > build && pack > activation);
  assert.ok(identity > pack && installed > identity && publication > installed);
  assert.match(
    steps[activation].run,
    /^xvfb-run -a npm --prefix app\/packages\/vscode run test:extension$/
  );
  assert.equal(
    steps[installed].env.AMBLE_VSCODE_CANDIDATE,
    "${{ steps.extension.outputs.vsix }}"
  );
  assert.equal(
    steps[installed].run,
    'xvfb-run -a npm --prefix app/packages/vscode run test:extension -- --vsix "$AMBLE_VSCODE_CANDIDATE"'
  );
  const upload = steps.find((step) =>
    step.uses?.startsWith("actions/upload-artifact@")
  );
  assert.match(upload.with.path, /steps\.extension\.outputs\.audit/);
  for (const step of steps.slice(0, publication))
    assert.equal(
      step.env?.VSCE_PAT,
      undefined,
      "Installation and activation receive no publication token."
    );
});

test("the extension producer verifies both candidates and publishes the dependency first", () => {
  const { steps } = workflow("foundation-distribution-artifacts").jobs.vscode;
  const at = (text) => steps.findIndex((step) => step.run?.includes(text));
  const setup = steps.find((step) =>
    step.uses?.startsWith("actions/setup-node@")
  );
  assert.match(
    setup.with["cache-dependency-path"],
    /vscode-agents\/package-lock\.json/
  );
  const studioInstall = at("npm --prefix app/packages/vscode ci");
  const agentsInstall = at(
    "npm --prefix app/packages/vscode-agents ci --ignore-scripts"
  );
  const chromium = at("cli.js install --with-deps chromium");
  const installed = at("test:extension -- --vsix");
  const agentsCheck = at("npm --prefix app/packages/vscode-agents run check");
  const agentsPackage = at(
    "npm --prefix app/packages/vscode-agents run package"
  );
  const agentsValidate = at("vscode --extension app/packages/vscode-agents >>");
  const pair = at("--agents-vsix");
  const gate = steps.findIndex((step) =>
    step.run?.endsWith("--dependency app/packages/vscode")
  );
  const studioPublish = at("vscode --extension app/packages/vscode --publish");
  const agentsPublish = at(
    "vscode --extension app/packages/vscode-agents --dependency app/packages/vscode --publish"
  );
  assert.match(steps[agentsInstall].run, /--workspaces=false/);
  assert.ok(agentsInstall > studioInstall && chromium > agentsInstall);
  assert.ok(
    agentsCheck > installed &&
      agentsPackage > agentsCheck &&
      agentsValidate > agentsPackage
  );
  assert.ok(pair > agentsValidate && gate > pair && studioPublish > gate);
  assert.ok(agentsPublish > studioPublish);
  assert.equal(
    steps[pair].run,
    'xvfb-run -a npm --prefix app/packages/vscode run test:extension -- --vsix "$AMBLE_VSCODE_CANDIDATE" --agents-vsix "$AMBLE_AGENTS_CANDIDATE"'
  );
  assert.equal(
    steps[pair].env.AMBLE_VSCODE_CANDIDATE,
    "${{ steps.extension.outputs.vsix }}"
  );
  assert.equal(
    steps[pair].env.AMBLE_AGENTS_CANDIDATE,
    "${{ steps.agents.outputs.vsix }}"
  );
  assert.equal(
    steps[pair].if,
    undefined,
    "Private candidates run the installed pair too."
  );
  assert.equal(
    workflow("foundation-distribution-artifacts").jobs.vscode[
      "timeout-minutes"
    ],
    20
  );
  assert.equal(steps[gate].if, "inputs.publish");
  assert.equal(
    steps[gate].env,
    undefined,
    "The acceptance gate receives no publication token."
  );
  assert.equal(steps[agentsPublish].if, "inputs.publish");
  assert.equal(vsJobPermissions()["id-token"], "write");
  assert.ok(
    !JSON.stringify(steps).includes("VSCE_PAT"),
    "No stored Marketplace token."
  );
  assert.equal(
    steps[agentsPublish].env.AMBLE_VSCODE_RELEASE_READY,
    "${{ vars.AMBLE_VSCODE_RELEASE_READY }}"
  );
  for (const step of steps.slice(0, studioPublish))
    assert.equal(
      step.env?.VSCE_PAT,
      undefined,
      "No token reaches checks or the acceptance gate."
    );
  // Agents has no Extension Host script of its own; the pair run through Studio's is its test.
  assert.ok(
    !steps.some((step) =>
      step.run?.includes("vscode-agents run test:extension")
    )
  );
  const uploads = steps.filter((step) =>
    step.uses?.startsWith("actions/upload-artifact@")
  );
  assert.equal(uploads.length, 3);
  assert.match(uploads[1].with.name, /^vscode-agents-/);
  assert.match(uploads[1].with.path, /steps\.agents\.outputs\.audit/);
  assert.match(
    uploads[1].with.path,
    /vscode-agents\/artifacts\/\*\.installed\.json/
  );
  assert.ok(
    steps.indexOf(uploads[1]) > pair,
    "The upload retains the receipt the pair run wrote."
  );
  assert.match(uploads[2].with.name, /^vscode-publication-/);
  assert.equal(uploads[2].if, "always() && inputs.publish");
  assert.equal(uploads[2].with["if-no-files-found"], "ignore");
  assert.ok(
    steps.indexOf(uploads[2]) > agentsPublish,
    "Records are retained after any attempt."
  );
  const report = steps.find((step) =>
    step.run?.includes("GITHUB_STEP_SUMMARY")
  );
  assert.equal(report.if, "${{ !inputs.publish }}");
  assert.match(report.run, /installed together in an isolated VS Code/);
  assert.match(
    report.run,
    /real scratch host was not run here and remains an owner gate/
  );
});
