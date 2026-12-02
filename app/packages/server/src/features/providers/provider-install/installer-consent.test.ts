import { afterEach, expect, test, vi } from "vitest";
import { ProviderInstaller } from "./installer.js";
import type { SystemNodeProbe } from "./system-node.js";

const SYSTEM: SystemNodeProbe = {
  status: "usable",
  node: "/opt/node/bin/node",
  nodeVersion: "22.20.0",
  npmCli: "/opt/node/lib/node_modules/npm/bin/npm-cli.js",
  npmVersion: "10.9.2",
};

function setup(probeResult: SystemNodeProbe | (() => Promise<SystemNodeProbe>), timeout?: number) {
  let activated = false;
  const host = {
    check: vi.fn(async () => activated),
    configuration: vi.fn(async () => "previous"),
    activate: vi.fn(async () => {
      activated = true;
    }),
    close: vi.fn(async () => {}),
  };
  const prepare = vi.fn(async () => ({
    command: ["/managed/codex"],
    runtimePath: "/managed",
    discard: vi.fn(async () => {}),
  }));
  const probe = vi.fn(async () =>
    typeof probeResult === "function" ? await probeResult() : probeResult,
  );
  const installer = new ProviderInstaller({
    destination: "/managed",
    connect: async () => host,
    prepare,
    probe,
    consentTimeoutMs: timeout,
  });
  return { installer, host, prepare, probe };
}

let current: ProviderInstaller | undefined;
afterEach(async () => {
  await current?.close();
  current = undefined;
});

const MISSING: SystemNodeProbe = { status: "missing" };
const asked = (installer: ProviderInstaller) =>
  vi.waitFor(() => expect(installer.get("o").job?.consent).toBeDefined());

test("a usable system npm is used without asking and without a private copy", async () => {
  const { installer, prepare, host } = setup(SYSTEM);
  current = installer;
  installer.start("o", "h", "codex", false, { consentCapable: true });
  await installer.wait("o");
  const job = installer.get("o").job!;
  expect(job).toMatchObject({
    phase: "installed",
    runtime: { source: "system", nodeVersion: "22.20.0", npmVersion: "10.9.2" },
  });
  expect(job.consent).toBeUndefined();
  expect(prepare).toHaveBeenCalledTimes(1);
  expect(prepare.mock.calls[0]![4]).toEqual({ systemRuntime: SYSTEM });
  expect(host.activate).toHaveBeenCalled();
});

test("a missing npm pauses for consent; Allow installs the private copy and continues", async () => {
  const { installer, prepare } = setup(MISSING);
  current = installer;
  installer.start("o", "h", "codex", false, { consentCapable: true });
  await asked(installer);
  expect(installer.get("o").job).toMatchObject({
    phase: "installing",
    runtime: { source: "missing" },
    consent: { kind: "node-install" },
  });
  expect(prepare).not.toHaveBeenCalled();
  installer.respondToConsent("o", "codex", true);
  await installer.wait("o");
  const job = installer.get("o").job!;
  expect(job.phase).toBe("installed");
  expect(job.runtime?.source).toBe("private");
  expect(job.consent).toBeUndefined();
  // Same four-argument call as before this feature: the private runtime path is unchanged.
  expect(prepare.mock.calls[0]).toHaveLength(4);
});

test("Not now stops with nothing installed and a clear, non-error outcome", async () => {
  const { installer, prepare, host } = setup({
    status: "too-old",
    component: "node",
    node: "/usr/bin/node",
    nodeVersion: "18.0.0",
    npmVersion: null,
  });
  current = installer;
  installer.start("o", "h", "codex", false, { consentCapable: true });
  await asked(installer);
  expect(installer.get("o").job?.runtime).toMatchObject({
    source: "too-old",
    nodeVersion: "18.0.0",
  });
  installer.respondToConsent("o", "codex", false);
  await installer.wait("o");
  expect(installer.get("o").job).toMatchObject({
    phase: "cancelled",
    code: "PROVIDER_INSTALL_NODE_DECLINED",
  });
  expect(prepare).not.toHaveBeenCalled();
  expect(host.activate).not.toHaveBeenCalled();
  expect(installer.isBusy()).toBe(false);
});

test("cancelling while the question is open ends the job as cancelled", async () => {
  const { installer, prepare } = setup(MISSING);
  current = installer;
  installer.start("o", "h", "codex", false, { consentCapable: true });
  await asked(installer);
  installer.cancel("o");
  await installer.wait("o");
  expect(installer.get("o").job).toMatchObject({
    phase: "cancelled",
    code: "PROVIDER_INSTALL_CANCELLED",
  });
  expect(installer.get("o").job?.consent).toBeUndefined();
  expect(prepare).not.toHaveBeenCalled();
});

test("an unanswered question expires as not-now instead of holding the installer", async () => {
  const { installer, prepare } = setup(MISSING, 25);
  current = installer;
  installer.start("o", "h", "codex", false, { consentCapable: true });
  await installer.wait("o");
  expect(installer.get("o").job).toMatchObject({
    phase: "cancelled",
    code: "PROVIDER_INSTALL_NODE_CONSENT_EXPIRED",
  });
  expect(prepare).not.toHaveBeenCalled();
  expect(installer.isBusy()).toBe(false);
});

test("an older client is never asked: no probe, no wait, previous behavior", async () => {
  const { installer, prepare, probe } = setup(MISSING);
  current = installer;
  installer.start("o", "h", "codex");
  await installer.wait("o");
  expect(probe).not.toHaveBeenCalled();
  expect(prepare.mock.calls[0]).toHaveLength(4);
  const job = installer.get("o").job!;
  expect(job.phase).toBe("installed");
  expect(job.runtime).toBeUndefined();
  expect(job.consent).toBeUndefined();
});

test("answers from another owner, for another provider, repeated or late are ignored", async () => {
  const { installer, prepare } = setup(MISSING);
  current = installer;
  installer.start("o", "h", "codex", false, { consentCapable: true });
  await asked(installer);
  installer.respondToConsent("someone-else", "codex", true);
  installer.respondToConsent("o", "claude", true);
  expect(installer.get("o").job?.consent).toBeDefined();
  expect(prepare).not.toHaveBeenCalled();
  installer.respondToConsent("o", "codex", true);
  installer.respondToConsent("o", "codex", false);
  await installer.wait("o");
  expect(installer.get("o").job?.phase).toBe("installed");
  installer.respondToConsent("o", "codex", false);
  expect(installer.get("o").job?.phase).toBe("installed");
});

test("a pending question holds the single install slot", async () => {
  const { installer } = setup(MISSING);
  current = installer;
  installer.start("o", "h", "codex", false, { consentCapable: true });
  await asked(installer);
  expect(() => installer.start("p", "h", "claude")).toThrow("PROVIDER_INSTALL_BUSY");
});

test("a probe that throws fails the job instead of hanging or installing", async () => {
  const { installer, prepare } = setup(async () => {
    throw new Error("boom");
  });
  current = installer;
  installer.start("o", "h", "codex", false, { consentCapable: true });
  await installer.wait("o");
  expect(installer.get("o").job?.phase).toBe("error");
  expect(prepare).not.toHaveBeenCalled();
});
