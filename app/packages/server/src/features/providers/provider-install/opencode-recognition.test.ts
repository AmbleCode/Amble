import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { createProviderInstallationHost } from "./host.js";
import { LEGACY_OPENCODE_INSTALL_RECIPE, PROVIDER_INSTALL_RECIPES } from "./recipes.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

test.each([
  PROVIDER_INSTALL_RECIPES.find((item) => item.id === "opencode")!,
  LEGACY_OPENCODE_INSTALL_RECIPE,
])(
  "pre-receipt OpenCode $package remains managed only with its exact locked identity and bin",
  async (recipe) => {
    const destination = await createTempDir("amble-opencode-recognition-", { cleanup: "manual" });
    try {
      const tools = path.join(destination, "opencode-abcdef", ".amble", "tools");
      const packageRoot = path.join(tools, "node_modules", recipe.package);
      const bin = path.join(packageRoot, "bin", "opencode.exe");
      await mkdir(path.dirname(bin), { recursive: true });
      await writeFile(bin, "native fixture; never executed");
      const pkg = {
        name: recipe.package,
        version: recipe.version,
        bin: { opencode: "bin/opencode.exe" },
      };
      await writeFile(path.join(packageRoot, "package.json"), JSON.stringify(pkg));
      await writeFile(
        path.join(tools, "package-lock.json"),
        JSON.stringify({
          packages: {
            "": { dependencies: recipe.dependencies },
            [`node_modules/${recipe.package}`]: { version: recipe.version },
          },
        }),
      );
      const command = [bin];
      const config = {
        get: () => ({ providers: { opencode: { command, env: { KEEP: "yes" } } } }),
        patch: vi.fn(),
      };
      const probe = vi.fn(async () => ({ stdout: recipe.version, stderr: "" }));
      const host = createProviderInstallationHost(
        config as never,
        async () => bin,
        destination,
        probe,
      );
      expect(await host.inspect!("opencode")).toEqual({
        installedVersion: recipe.version,
        source: "managed",
      });
      expect(JSON.parse(await host.configuration("opencode"))).toMatchObject({
        command,
        env: { KEEP: "yes" },
      });
      await writeFile(
        path.join(packageRoot, "package.json"),
        JSON.stringify({ ...pkg, name: "unreviewed-opencode" }),
      );
      expect(await host.inspect!("opencode")).toEqual({ installedVersion: null, source: "custom" });
      await expect(host.configuration("opencode")).rejects.toThrow(
        "PROVIDER_INSTALL_CUSTOM_COMMAND",
      );
      expect(probe).toHaveBeenCalledOnce();
      expect(config.patch).not.toHaveBeenCalled();
    } finally {
      await removeTempDir(destination);
    }
  },
);
