import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { CLAUDE_MCP_SERVERS_VIA_INITIALIZE_MIN_VERSION } from "../../../server/agent/providers/claude/model-manifest.js";
import { createProviderInstallManifest } from "./manifest/index.mjs";
import { LEGACY_OPENCODE_INSTALL_RECIPE, PROVIDER_INSTALL_RECIPES } from "./recipes.js";

test.each([...PROVIDER_INSTALL_RECIPES, LEGACY_OPENCODE_INSTALL_RECIPE])(
  "$id has synchronized, registry-integrity locked dependencies and its declared binary",
  async (recipe) => {
    const assetName = "assetName" in recipe ? recipe.assetName : recipe.id;
    const lock = await readFile(path.join(__dirname, "assets", `${assetName}.json`), "utf8");
    expect(
      await readFile(
        path.resolve(
          __dirname,
          "../../../../../desktop/src/features/providers/provider-install/assets",
          `${assetName}.json`,
        ),
        "utf8",
      ),
    ).toBe(lock);
    const parsed = JSON.parse(lock);
    const manifest = createProviderInstallManifest(lock, recipe);
    expect(manifest.dependencies).toEqual(recipe.dependencies);
    expect(manifest.private).toBe(true);
    const pkg = parsed.packages[`node_modules/${recipe.package}`];
    expect(pkg.version).toBe(recipe.version);
    expect(pkg.bin[recipe.binary]).toBeTruthy();
    for (const [name, entry] of Object.entries(parsed.packages) as [
      string,
      { resolved: string; integrity: string },
    ][]) {
      if (!name) continue;
      expect(entry.resolved).toMatch(/^https:\/\/registry\.npmjs\.org\//);
      expect(entry.integrity).toMatch(/^sha512-/);
    }
  },
);

// The host refuses to start an older Claude Code, so Amble's own setup must never install one.
// The desktop installer re-exports these recipes, and the lock test above ties both locks to them.
test("the Claude Code that Amble installs is new enough for the host to start it", () => {
  const recipe = PROVIDER_INSTALL_RECIPES.find((item) => item.id === "claude")!;
  for (const version of [recipe.version, recipe.dependencies["@anthropic-ai/claude-code"]]) {
    expect(
      version.localeCompare(CLAUDE_MCP_SERVERS_VIA_INITIALIZE_MIN_VERSION, "en", { numeric: true }),
    ).toBeGreaterThanOrEqual(0);
  }
});

test("OpenCode defaults to v2 while retaining a fixed v1 update lock and managed-copy recognition", async () => {
  const recipe = PROVIDER_INSTALL_RECIPES.find((item) => item.id === "opencode")!;
  const lock = JSON.parse(await readFile(path.join(__dirname, "assets/opencode.json"), "utf8"));
  expect(recipe).toMatchObject({
    package: "@opencode/cli",
    version: "2.1.2",
    nativeMaterialization: "opencode-v2-locked",
    dependencies: { "@opencode/cli": "2.1.2" },
    legacyPackages: ["opencode-ai"],
  });
  expect(PROVIDER_INSTALL_RECIPES.filter((item) => item.id === "opencode")).toHaveLength(1);
  expect(lock.packages[`node_modules/${recipe.package}`].bin).toEqual({
    opencode: "bin/opencode.exe",
    opencode2: "bin/opencode.exe",
  });
  const optional = lock.packages[`node_modules/${recipe.package}`].optionalDependencies;
  expect(Object.keys(optional)).toHaveLength(12);
  for (const [name, version] of Object.entries(optional)) {
    expect(name).toMatch(/^@opencode\/cli-(?:darwin|linux|windows)-/);
    expect(version).toBe(recipe.version);
    expect(lock.packages[`node_modules/${name}`]).toMatchObject({
      version: recipe.version,
      optional: true,
    });
  }
  expect(LEGACY_OPENCODE_INSTALL_RECIPE).toMatchObject({
    id: "opencode",
    package: "opencode-ai",
    version: "1.18.30",
    assetName: "opencode-v1",
    dependencies: { "opencode-ai": "1.18.30" },
  });
});

test.each([...PROVIDER_INSTALL_RECIPES])(
  "$id never inherits lifecycle approval from lock metadata",
  async (recipe) => {
    const lock = JSON.parse(
      await readFile(path.join(__dirname, "assets", `${recipe.id}.json`), "utf8"),
    );
    lock.packages[""].allowScripts = { "*": true, "unreviewed-package": true, "any@*": true };
    const manifest = createProviderInstallManifest(JSON.stringify(lock), recipe);
    expect(manifest).not.toHaveProperty("allowScripts");
  },
);

test("retained v1 receives neither a lifecycle grant nor v2 materialization", async () => {
  const lock = JSON.parse(await readFile(path.join(__dirname, "assets/opencode-v1.json"), "utf8"));
  lock.packages[""].allowScripts = { "*": true, "opencode-ai@1.18.30": true };
  expect(
    createProviderInstallManifest(JSON.stringify(lock), LEGACY_OPENCODE_INSTALL_RECIPE),
  ).not.toHaveProperty("allowScripts");
  expect(LEGACY_OPENCODE_INSTALL_RECIPE).not.toHaveProperty("nativeMaterialization");
  expect(LEGACY_OPENCODE_INSTALL_RECIPE).not.toHaveProperty("allowScripts");
});

test("OpenCode v1 and v2 bundled locks cannot be interchanged", async () => {
  const recipe = PROVIDER_INSTALL_RECIPES.find((item) => item.id === "opencode")!;
  const current = await readFile(path.join(__dirname, "assets/opencode.json"), "utf8");
  const legacy = await readFile(path.join(__dirname, "assets/opencode-v1.json"), "utf8");
  expect(() => createProviderInstallManifest(current, LEGACY_OPENCODE_INSTALL_RECIPE)).toThrow(
    "PROVIDER_INSTALL_FAILED",
  );
  expect(() => createProviderInstallManifest(legacy, recipe)).toThrow("PROVIDER_INSTALL_FAILED");
});

test("Pi uses the maintained package and its published Node CLI entry", async () => {
  const recipe = PROVIDER_INSTALL_RECIPES.find((item) => item.id === "pi")!;
  const lock = JSON.parse(await readFile(path.join(__dirname, "assets/pi.json"), "utf8"));
  expect(recipe.package).toBe("@earendil-works/pi-coding-agent");
  expect(lock.packages[`node_modules/${recipe.package}`].bin).toEqual({ pi: "dist/bundle/cli.js" });
  for (const name of Object.keys(lock.packages)) {
    expect(name).not.toMatch(/node_modules\/(?:@mariozechner\/pi-|basic-ftp$|extract-zip$)/);
  }
});

test("OMP keeps its supported CLI and Bun while removing the vulnerable transitive graph", async () => {
  const recipe = PROVIDER_INSTALL_RECIPES.find((item) => item.id === "omp")!;
  const text = await readFile(path.join(__dirname, "assets/omp.json"), "utf8");
  const lock = JSON.parse(text);
  expect(recipe.dependencies).toEqual({ "@oh-my-pi/pi-coding-agent": "18.1.19", bun: "1.3.14" });
  expect(createProviderInstallManifest(text, recipe)).toMatchObject({
    overrides: { "onnxruntime-node@1.21.0": { "global-agent": "4.1.3" }, zod: "4.6.6" },
  });
  expect(lock.packages["node_modules/global-agent"].version).toBe("4.1.3");
  expect(lock.packages["node_modules/sharp"].version).toBe("0.35.5");
  expect(lock.packages["node_modules/adm-zip"].version).toBe("0.6.1");
  expect(lock.packages["node_modules/source-map-js"].version).toBe("1.2.4");
  for (const [name, entry] of Object.entries<{ version: string }>(lock.packages)) {
    if (name.endsWith("node_modules/zod")) expect(entry.version).toBe("4.6.6");
  }
  for (const name of Object.keys(lock.packages)) {
    expect(name).not.toMatch(/node_modules\/(?:sprintf-js|roarr)$/);
  }
});

test("a stale or mismatched bundled manifest is refused before installation", async () => {
  const recipe = PROVIDER_INSTALL_RECIPES.find((item) => item.id === "pi")!;
  const lock = JSON.parse(await readFile(path.join(__dirname, "assets/pi.json"), "utf8"));
  lock.packages[""].dependencies[recipe.package] = "0.73.1";
  expect(() => createProviderInstallManifest(JSON.stringify(lock), recipe)).toThrow(
    "PROVIDER_INSTALL_FAILED",
  );
  lock.packages[""].dependencies = recipe.dependencies;
  lock.packages[`node_modules/${recipe.package}`].version = "0.73.1";
  expect(() => createProviderInstallManifest(JSON.stringify(lock), recipe)).toThrow(
    "PROVIDER_INSTALL_FAILED",
  );
});
