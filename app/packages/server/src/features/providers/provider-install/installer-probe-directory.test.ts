import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { ProviderInstaller } from "./installer.js";

// Uses the real Node.js probe: it is the one step that needs the install folder to exist.
test("the Node.js check works before the first install has created the install folder", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "provider-probe-"));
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
    await rm(root, { recursive: true, force: true });
  }
}, 60_000);
