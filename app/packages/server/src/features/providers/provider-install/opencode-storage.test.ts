import path from "node:path";
import { expect, test, vi } from "vitest";
import { ProviderInstaller } from "./installer.js";
import { createProviderInstallationHost } from "./host.js";
import { LEGACY_OPENCODE_INSTALL_RECIPE, PROVIDER_INSTALL_RECIPES } from "./recipes.js";

test.each([
  { update: false, previous: null, isolated: true },
  { update: true, previous: null, isolated: false },
  { update: true, legacyOpenCode: true, previous: null, isolated: false },
  {
    update: true,
    legacyOpenCode: true,
    previous: {
      command: ["old-managed-opencode"],
      env: { XDG_DATA_HOME: "/saved/opencode-v1-data" },
    },
    isolated: false,
  },
  { update: false, previous: { command: ["old-opencode"] }, isolated: false },
  { update: false, previous: { env: { XDG_DATA_HOME: "/chosen" } }, isolated: false },
  { update: false, previous: { env: { OPENCODE_DB: "/chosen/native.db" } }, isolated: false },
])(
  "managed OpenCode preserves storage ownership: %j",
  async ({ update, previous, isolated, legacyOpenCode }) => {
    let value: unknown = previous;
    const config = {
      get: () => ({ providers: { opencode: value } }),
      patch: vi.fn((patch: { providers: { opencode: unknown } }) => {
        value = patch.providers.opencode;
      }),
    };
    const destination = path.resolve("managed-provider-tools");
    const host = createProviderInstallationHost(config as never);
    // Exercise real activation without reading a real CLI or account.
    host.check = update
      ? vi.fn().mockResolvedValue(true)
      : vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    host.configuration = async () => JSON.stringify(previous);
    const recipe = legacyOpenCode
      ? LEGACY_OPENCODE_INSTALL_RECIPE
      : PROVIDER_INSTALL_RECIPES.find((item) => item.id === "opencode")!;
    host.inspect = async () => ({ installedVersion: recipe.version, source: "managed" });
    const installer = new ProviderInstaller({
      destination,
      connect: async () => host,
      prepare: async () => ({
        command: [path.join(destination, "opencode-fixture", "opencode.exe")],
        runtimePath: path.join(destination, "runtime"),
        discard: vi.fn(),
      }),
    });
    try {
      installer.start("owner", "host", "opencode", update, { legacyOpenCode });
      await installer.wait("owner");
      expect(installer.get("owner").job?.phase).toBe("installed");
      const env = (value as { env: Record<string, string> }).env;
      if (isolated) expect(env.XDG_DATA_HOME).toBe(path.join(destination, "opencode-v2-data"));
      else expect(env.XDG_DATA_HOME).toBe(previous?.env?.XDG_DATA_HOME);
      expect(env.PATH).toContain(path.join(destination, "runtime"));
    } finally {
      await installer.close();
    }
  },
);
