import { test } from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { createRequire } from "node:module";
import { verify, inventory, boundedEntry, maximumEntryBytes } from "./audit-vsix.mjs";
const require = createRequire(new URL("../../vscode/package.json", import.meta.url));
const vsce = createRequire(require.resolve("@vscode/vsce"));
const { createDefaultProcessors, processFiles } = vsce("./package.js");
async function fixture() {
  const manifest = {
    name: "amble-agents",
    publisher: "lyrestudio",
    version: "0.2.2",
    engines: { vscode: "^1.105.0" },
    main: "./dist/extension.cjs",
    extensionDependencies: ["lyrestudio.amble-studio"],
    license: "Apache-2.0",
    icon: "assets/icon.png",
    repository: { type: "git", url: "https://github.com/AmbleCode/AmbleCode" },
  };
  const files = [...inventory].map(([path, source]) => ({
    path,
    contents: Buffer.from(source === "package.json" ? JSON.stringify(manifest) : "fixture"),
  }));
  const generated = await processFiles(
    createDefaultProcessors(manifest, { dependencies: false }),
    files,
  );
  const entries = new Map(generated.map((file) => [file.path, Buffer.from(file.contents)]));
  return { manifest, entries, read: () => Buffer.from("fixture") };
}
test("matched VSCE-generated metadata and canonical lowercase docs pass, identity tampering fails", async () => {
  const f = await fixture();
  assert.ok(f.entries.has("extension/readme.md"));
  verify(f.entries, f.manifest, f.read);
  const xml = f.entries.get("extension.vsixmanifest");
  f.entries.set(
    "extension.vsixmanifest",
    Buffer.from(xml.toString().replace('Version="0.2.2"', 'Version="9.9.9"')),
  );
  assert.throws(() => verify(f.entries, f.manifest, f.read), /IDENTITY/);
});
test("missing XML, extra private files, sensitive text and changed runtime bytes are denied", async () => {
  for (const change of [
    (entries) => entries.delete("[Content_Types].xml"),
    (entries) => entries.set("extension/.env", Buffer.from("private")),
    (entries) => entries.set("extension/media/view.js", Buffer.from("ghp_" + "x".repeat(36))),
    (entries) => entries.set("extension/dist/extension.cjs", Buffer.from("changed")),
  ]) {
    const f = await fixture();
    change(f.entries);
    assert.throws(() => verify(f.entries, f.manifest, f.read));
  }
});
test("actual streaming bytes are bounded independently of archive size metadata", async () => {
  await assert.rejects(
    boundedEntry(Readable.from([Buffer.alloc(maximumEntryBytes), Buffer.from("x")])),
    /ENTRY_TOO_LARGE/,
  );
});
