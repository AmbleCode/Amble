import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import test from "node:test";
import { copyProviderInstallAssets } from "./copy-provider-install-assets.mjs";

test("existing packaging copies the exact public manifest helper, types and seven locks", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-provider-package-"));
  try {
    const source = path.join(root, "src/features/providers/provider-install");
    const target = path.join(root, "dist/server/features/providers/provider-install");
    await mkdir(path.join(source, "assets"), { recursive: true });
    await mkdir(path.join(source, "manifest"));
    await mkdir(path.join(target, "manifest"), { recursive: true });
    await writeFile(path.join(target, "manifest/stale.mjs"), "stale");
    const assets = ["claude", "codex", "copilot", "omp", "opencode", "opencode-v1", "pi"];
    for (const id of assets) {
      await writeFile(path.join(source, "assets", `${id}.json`), JSON.stringify({ id }));
    }
    for (const name of ["index.mjs", "index.d.mts"]) {
      await writeFile(
        path.join(source, "manifest", name),
        await readFile(
          new URL(`../src/features/providers/provider-install/manifest/${name}`, import.meta.url),
        ),
      );
    }
    copyProviderInstallAssets({ packageRoot: root });
    assert.deepEqual((await readdir(path.join(target, "manifest"))).sort(), [
      "index.d.mts",
      "index.mjs",
    ]);
    for (const name of ["index.mjs", "index.d.mts"]) {
      assert.deepEqual(
        await readFile(path.join(target, "manifest", name)),
        await readFile(path.join(source, "manifest", name)),
      );
    }
    const { createProviderInstallManifest } = await import(
      pathToFileURL(path.join(target, "manifest/index.mjs"))
    );
    const recipe = {
      package: "fixture",
      version: "1.0.0",
      dependencies: { fixture: "1.0.0" },
      overrides: { fixture: { dependency: "2.0.0" } },
    };
    const lock = JSON.stringify({
      packages: {
        "": { dependencies: recipe.dependencies },
        "node_modules/fixture": { version: "1.0.0" },
      },
    });
    assert.deepEqual(createProviderInstallManifest(lock, recipe), {
      dependencies: recipe.dependencies,
      private: true,
      overrides: recipe.overrides,
    });
    assert.throws(
      () => createProviderInstallManifest(lock, { ...recipe, version: "2.0.0" }),
      /PROVIDER_INSTALL_FAILED/,
    );
    assert.deepEqual(
      (await readdir(path.join(target, "assets"))).sort(),
      assets.map((id) => `${id}.json`).sort(),
    );
    for (const id of assets) {
      assert.equal(
        await readFile(path.join(target, "assets", `${id}.json`), "utf8"),
        await readFile(path.join(source, "assets", `${id}.json`), "utf8"),
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
