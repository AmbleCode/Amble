const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { copyLegalAssets } = require("./with-legal-assets");

// Every legal document the app ships, by name, so a notice cannot be dropped or swapped
// without this test changing too.
const REQUIRED_DOCUMENTS = [
  "CMUdict-NOTICE.txt",
  "DeskPad-LICENSE.txt",
  "HeadTTS-English-LICENSE.txt",
  "OpenDots-LICENSE.txt",
  "Orca-LICENSE.txt",
  "PASEO-LICENSE.txt",
  "astro-LICENSE.txt",
  "expo-two-way-audio-LICENSE.txt",
  "third-party-notices.generated.txt",
  "third-party-notices.txt",
];

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "amble-legal-plugin-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const source = path.join(root, "assets", "legal");
  const android = path.join(root, "android");
  const destination = path.join(android, "app", "src", "main", "assets", "legal");
  await fs.mkdir(source, { recursive: true });
  const files = [];
  for (const file of REQUIRED_DOCUMENTS) {
    const bytes = Buffer.from(`Copyright — ${file}\r\nLicense\n`, "utf8");
    await fs.writeFile(path.join(source, file), bytes);
    files.push({
      file,
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      source: "descriptive-only/not-read",
    });
  }
  const manifest = { schemaVersion: 1, coverage: "identified-components-only", files };
  const writeManifest = () =>
    fs.writeFile(path.join(source, "manifest.json"), JSON.stringify(manifest, null, 2));
  await writeManifest();
  return { root, source, android, destination, manifest, writeManifest };
}

test("copies the exact document and manifest bytes offline, preserving other assets", async (t) => {
  const f = await fixture(t);
  await fs.mkdir(f.destination, { recursive: true });
  await fs.writeFile(path.join(f.destination, "other-notice.txt"), "retained");
  await fs.writeFile(path.join(f.source, "private.txt"), "never copied");
  await copyLegalAssets(f.root, f.android);
  await copyLegalAssets(f.root, f.android);
  assert.deepEqual(
    (await fs.readdir(f.destination)).sort(),
    [...f.manifest.files.map((entry) => entry.file), "manifest.json", "other-notice.txt"].sort(),
  );
  for (const file of [...f.manifest.files.map((entry) => entry.file), "manifest.json"]) {
    assert.deepEqual(
      await fs.readFile(path.join(f.destination, file)),
      await fs.readFile(path.join(f.source, file)),
    );
  }
  assert.equal(await fs.readFile(path.join(f.destination, "other-notice.txt"), "utf8"), "retained");
  await assert.rejects(fs.stat(path.join(f.destination, "private.txt")), { code: "ENOENT" });
});

test("accepts the approved app legal manifest used by Android prebuild", async (t) => {
  const project = path.resolve(__dirname, "..");
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "amble-real-legal-plugin-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const android = path.join(root, "android");
  const source = path.join(project, "assets", "legal");
  const destination = path.join(android, "app", "src", "main", "assets", "legal");
  const manifest = JSON.parse(await fs.readFile(path.join(source, "manifest.json"), "utf8"));
  assert.deepEqual(manifest.files.map((entry) => entry.file).sort(), REQUIRED_DOCUMENTS);
  await copyLegalAssets(project, android);
  const expectedFiles = [...REQUIRED_DOCUMENTS, "manifest.json"];
  assert.deepEqual((await fs.readdir(destination)).sort(), expectedFiles.sort());
  for (const file of [...manifest.files.map((entry) => entry.file), "manifest.json"]) {
    assert.deepEqual(
      await fs.readFile(path.join(destination, file)),
      await fs.readFile(path.join(source, file)),
    );
  }
});

for (const corruption of [
  "missing",
  "missing-opendots",
  "tampered-opendots",
  "missing-orca",
  "tampered-orca",
  "tampered-orca-same-length",
  "missing-orca-entry",
  "hash",
  "bytes",
  "duplicate",
  "traversal",
  "coverage",
  "schema",
]) {
  test(`rejects ${corruption} before modifying native output`, async (t) => {
    const f = await fixture(t);
    await fs.mkdir(f.destination, { recursive: true });
    await fs.writeFile(path.join(f.destination, "third-party-notices.txt"), "previous valid build");
    if (corruption === "missing") await fs.unlink(path.join(f.source, "astro-LICENSE.txt"));
    if (corruption === "missing-opendots")
      await fs.unlink(path.join(f.source, "OpenDots-LICENSE.txt"));
    if (corruption === "tampered-opendots")
      await fs.appendFile(path.join(f.source, "OpenDots-LICENSE.txt"), "tampered");
    if (corruption === "missing-orca") await fs.unlink(path.join(f.source, "Orca-LICENSE.txt"));
    if (corruption === "tampered-orca")
      await fs.appendFile(path.join(f.source, "Orca-LICENSE.txt"), "tampered");
    if (corruption === "tampered-orca-same-length") {
      const file = path.join(f.source, "Orca-LICENSE.txt");
      const bytes = await fs.readFile(file);
      bytes[0] ^= 1;
      await fs.writeFile(file, bytes);
    }
    if (corruption === "missing-orca-entry")
      f.manifest.files = f.manifest.files.filter((entry) => entry.file !== "Orca-LICENSE.txt");
    if (corruption === "hash") f.manifest.files[3].sha256 = "0".repeat(64);
    if (corruption === "bytes") f.manifest.files[3].bytes += 1;
    if (corruption === "duplicate") f.manifest.files[3] = f.manifest.files[0];
    if (corruption === "traversal") f.manifest.files[3].file = "../../private.txt";
    if (corruption === "coverage") f.manifest.coverage = "complete";
    if (corruption === "schema") f.manifest.schemaVersion = 2;
    await f.writeManifest();
    await assert.rejects(copyLegalAssets(f.root, f.android), /LEGAL_ASSETS_INVALID/);
    assert.deepEqual(await fs.readdir(f.destination), ["third-party-notices.txt"]);
    assert.equal(
      await fs.readFile(path.join(f.destination, "third-party-notices.txt"), "utf8"),
      "previous valid build",
    );
  });
}
