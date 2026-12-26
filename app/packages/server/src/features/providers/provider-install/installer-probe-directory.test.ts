import path from "node:path";
import { expect, test, vi } from "vitest";
import { ProviderInstaller } from "./installer.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

// Uses the real Node.js probe: it is the one step that needs the install folder to exist.
test("the Node.js check works before the first install has created the install folder", async () => {
  const root = await createTempDir("provider-probe-", { cleanup: "manual" });
  let activated = false;
  const installer = new ProviderInstaller({
    destination: path.join(root, "provider-tools"),
    connect: async () => ({
      check: async () => activated,
      configuration: async () => "previous",
      activate: async () => {
        activated = true;
      },
      close: async () => {},
    }),
    prepare: async () => ({
      command: ["codex"],
      runtimePath: root,
      discard: async () => {},
    }),
  });
  try {
    installer.start("o", "h", "codex", false, { consentCapable: true });
    await vi.waitFor(
      () => expect(installer.get("o").job?.runtime?.source).toMatch(/^(?!checking)/),
      { timeout: 30_000 },
    );
    // "unusable" means the probe commands could not run at all.
    expect(installer.get("o").job?.runtime?.source).not.toBe("unusable");
  } finally {
    await installer.close();
    await removeTempDir(root);
  }
}, 60_000);
