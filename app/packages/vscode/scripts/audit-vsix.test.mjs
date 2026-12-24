import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyVsixEntries } from "./audit-vsix.mjs";
import { createStudioInventory } from "./studio-assets.mjs";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { tmpdir } from "node:os";

test("locked packager retains Studio assets and excludes arbitrary development outputs", async () => {
  const directory = mkdtempSync(join(tmpdir(), "amble-vsix-inventory-"));
  try {
    copyFileSync(new URL("../.vscodeignore", import.meta.url), join(directory, ".vscodeignore"));
    const names = [
      "package.json",
      "README.md",
      "dist/extension.cjs",
      "dist/studio-inventory.json",
      "dist/studio/assets/client.js",
      "dist/extension-tests.cjs",
      "dist/build-inputs.json",
      "dist/unknown-debug.js",
      "src/private.ts",
      ".env",
    ];
    for (const name of names) {
      const target = join(directory, name);
      mkdirSync(resolve(target, ".."), { recursive: true });
      writeFileSync(target, "fixture");
    }
    const require = createRequire(import.meta.resolve("@vscode/vsce"));
    const { listFiles } = require("./package.js");
    const result = await listFiles({ cwd: directory, dependencies: false, manifest: {} });
    assert.deepEqual(
      result.sort(),
      [
        "README.md",
        "dist/extension.cjs",
        "dist/studio-inventory.json",
        "dist/studio/assets/client.js",
        "package.json",
      ].sort(),
    );
  } finally {
    const target = resolve(directory);
    assert.ok(target.startsWith(resolve(tmpdir()) + sep));
    rmSync(target, { recursive: true, force: true });
  }
});

function fixture() {
  const manifest = {
    name: "fixture",
    publisher: "owner",
    version: "0.1.0",
    main: "./dist/extension.cjs",
  };
  const names = [
    "package.json",
    "readme.md",
    "changelog.md",
    "LICENSE.txt",
    "THIRD-PARTY-NOTICES.txt",
    "dist/extension.cjs",
    "assets/icon.png",
    "media/amble.svg",
    "media/view.css",
    "media/view.js",
    "media/walkthrough/agent.md",
    "media/walkthrough/agents.md",
    "media/walkthrough/connect.md",
    "media/walkthrough/open.md",
    "media/walkthrough/preview.md",
  ];
  const entries = new Map(names.map((name) => ["extension/" + name, Buffer.from("fixture")]));
  entries.set("extension/package.json", Buffer.from(JSON.stringify(manifest)));
  entries.set("[Content_Types].xml", Buffer.from("fixture"));
  entries.set("extension.vsixmanifest", xmlManifest(manifest));
  return { entries, manifest, readSource: () => Buffer.from("fixture") };
}
function xmlManifest(manifest) {
  const types = [
    "Microsoft.VisualStudio.Code.Manifest",
    "Microsoft.VisualStudio.Services.Content.Details",
    "Microsoft.VisualStudio.Services.Content.Changelog",
    "Microsoft.VisualStudio.Services.Content.License",
    "Microsoft.VisualStudio.Services.Icons.Default",
  ];
  const paths = [
    "extension/package.json",
    "extension/readme.md",
    "extension/changelog.md",
    "extension/LICENSE.txt",
    "extension/assets/icon.png",
  ];
  return Buffer.from(
    `<PackageManifest><Metadata><Identity Id="${manifest.name}" Version="${manifest.version}" Publisher="${manifest.publisher}"/><License>extension/LICENSE.txt</License><Icon>extension/assets/icon.png</Icon><Properties/></Metadata><Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation><Assets>${types.map((type, index) => `<Asset Type="${type}" Path="${paths[index]}" Addressable="true"/>`).join("")}</Assets></PackageManifest>`,
  );
}
test("rejects owner state and unexpected files instead of shipping them", () => {
  const f = fixture();
  f.entries.set("extension/.npmrc", Buffer.from("private"));
  assert.throws(
    () => verifyVsixEntries(f.entries, f.manifest, f.readSource),
    /AMBLE_VSIX_UNEXPECTED_ENTRY/,
  );
});
test("rejects a missing executable and changed bundle bytes", () => {
  const f = fixture();
  f.entries.delete("extension/dist/extension.cjs");
  assert.throws(
    () => verifyVsixEntries(f.entries, f.manifest, f.readSource),
    /AMBLE_VSIX_MISSING_ENTRY/,
  );
  f.entries.set("extension/dist/extension.cjs", Buffer.from("modified"));
  assert.throws(
    () => verifyVsixEntries(f.entries, f.manifest, f.readSource),
    /AMBLE_VSIX_SOURCE_MISMATCH/,
  );
});
test("rejects credential material and publisher identity tampering", () => {
  const f = fixture();
  f.entries.set("extension/readme.md", Buffer.from("ghp_" + "x".repeat(36)));
  assert.throws(
    () => verifyVsixEntries(f.entries, f.manifest, f.readSource),
    /AMBLE_VSIX_PRIVATE_DATA/,
  );
  f.entries.set("extension/readme.md", Buffer.from("fixture"));
  f.entries.set(
    "extension/package.json",
    Buffer.from(JSON.stringify({ ...f.manifest, publisher: "forged" })),
  );
  assert.throws(
    () => verifyVsixEntries(f.entries, f.manifest, f.readSource),
    /AMBLE_VSIX_IDENTITY_MISMATCH/,
  );
});
test("accepts the bounded clean inventory and bound runtime", () => {
  const f = fixture();
  assert.doesNotThrow(() => verifyVsixEntries(f.entries, f.manifest, f.readSource));
});

test("requires the bound Studio tree and refuses additional or changed assets", () => {
  const f = fixture();
  f.manifest.version = "0.2.1";
  f.manifest.contributes = { commands: [{ command: "amble.openStudio" }] };
  f.entries.set("extension.vsixmanifest", xmlManifest(f.manifest));
  f.entries.set("extension/package.json", Buffer.from(JSON.stringify(f.manifest)));
  assert.throws(() => verifyVsixEntries(f.entries, f.manifest, f.readSource), /STUDIO_MISSING/);
  const assets = new Map([
    ["index.html", Buffer.from("<div id=root></div>")],
    ["studio-bootstrap.js", Buffer.from("void 0")],
    ["_expo/static/js/web/main.js", Buffer.from("void 0")],
  ]);
  const inventory = createStudioInventory(
    assets,
    {
      version: 1,
      scripts: ["_expo/static/js/web/main.js"],
      styles: [],
      bootstrap: "studio-bootstrap.js",
    },
    "a".repeat(64),
  );
  const descriptor = Buffer.from(JSON.stringify(inventory));
  f.entries.set("extension/dist/studio-inventory.json", descriptor);
  for (const [name, bytes] of assets) f.entries.set(`extension/dist/studio/${name}`, bytes);
  const read = (name) => {
    if (name === "dist/studio-inventory.json") return descriptor;
    if (name.startsWith("dist/studio/")) return assets.get(name.slice(12));
    return f.readSource(name);
  };
  assert.doesNotThrow(() => verifyVsixEntries(f.entries, f.manifest, read, inventory));
  f.entries.set("extension/dist/studio/_expo/static/js/web/main.js", Buffer.from("forged"));
  assert.throws(() => verifyVsixEntries(f.entries, f.manifest, read, inventory), /SOURCE_MISMATCH/);
  f.entries.set("extension/dist/studio/_expo/extra.js", Buffer.from("extra"));
  assert.throws(
    () => verifyVsixEntries(f.entries, f.manifest, read, inventory),
    /UNEXPECTED_ENTRY/,
  );
});

test("rejects changed activation/browser metadata and VSIX installation/asset identity", () => {
  const f = fixture();
  for (const altered of [{ activationEvents: ["*"] }, { browser: "./browser.js" }]) {
    f.entries.set(
      "extension/package.json",
      Buffer.from(JSON.stringify({ ...f.manifest, ...altered })),
    );
    assert.throws(
      () => verifyVsixEntries(f.entries, f.manifest, f.readSource),
      /IDENTITY_MISMATCH/,
    );
  }
  f.entries.set("extension/package.json", Buffer.from(JSON.stringify(f.manifest)));
  for (const [from, to] of [
    [`Publisher="owner"`, `Publisher="other"`],
    ['Microsoft.VisualStudio.Code"/>', 'Microsoft.Other"/>'],
    ["extension/LICENSE.txt", "https://example.test/license"],
  ]) {
    f.entries.set(
      "extension.vsixmanifest",
      Buffer.from(xmlManifest(f.manifest).toString().replace(from, to)),
    );
    assert.throws(
      () => verifyVsixEntries(f.entries, f.manifest, f.readSource),
      /AMBLE_VSIX_(?:IDENTITY|XML)_MISMATCH/,
    );
  }
});
