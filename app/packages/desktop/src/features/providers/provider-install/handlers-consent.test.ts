import { expect, test, vi } from "vitest";
// The desktop re-exports the server package build, which is not built in this checkout;
// run the same assertions against the server source that the build is made from.
vi.mock(
  "@getpaseo/server/provider-install",
  async () => import("../../../../../server/src/features/providers/provider-install/index.js"),
);

import { ProviderInstaller } from "./installer.js";
import { createProviderInstallHandler } from "./handlers.js";

function fixture() {
  const host = {
    check: vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true),
    configuration: vi.fn().mockResolvedValue("unchanged"),
    activate: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
  };
  const prepare = vi.fn().mockResolvedValue({
    command: ["/managed/node", "/managed/provider.js"],
    runtimePath: "/managed",
    discard: vi.fn().mockResolvedValue(undefined),
  });
  const probe = vi.fn().mockResolvedValue({ status: "missing" });
  const installer = new ProviderInstaller({
    destination: "/owned/tools",
    connect: vi.fn().mockResolvedValue(host),
    prepare,
    probe,
  });
  const frame = {};
  const event = { sender: { getType: () => "window", mainFrame: frame }, senderFrame: frame };
  const handler = createProviderInstallHandler(
    installer,
    () => true,
    () => 1,
  );
  return { installer, prepare, probe, handler, event };
}

test("an install without the flag keeps the previous behavior: no probe, no question", async () => {
  const f = fixture();
  f.handler(f.event, { action: "install", providerId: "claude", serverId: "host" });
  await f.installer.wait(1);
  expect(f.probe).not.toHaveBeenCalled();
  expect(f.installer.get(1).job?.phase).toBe("installed");
  await f.installer.close();
});

test("the flagged install asks, and only an exact consent request answers it", async () => {
  const f = fixture();
  f.handler(f.event, {
    action: "install",
    providerId: "claude",
    serverId: "host",
    consentCapable: true,
  });
  await vi.waitFor(() => expect(f.installer.get(1).job?.consent).toBeDefined());
  // Another provider or host in the request changes nothing.
  f.handler(f.event, {
    action: "consent",
    providerId: "codex",
    serverId: "host",
    decision: "allow",
  });
  f.handler(f.event, {
    action: "consent",
    providerId: "claude",
    serverId: "other",
    decision: "allow",
  });
  expect(f.installer.get(1).job?.consent).toBeDefined();
  expect(f.prepare).not.toHaveBeenCalled();
  f.handler(f.event, {
    action: "consent",
    providerId: "claude",
    serverId: "host",
    decision: "deny",
  });
  await f.installer.wait(1);
  expect(f.installer.get(1).job).toMatchObject({
    phase: "cancelled",
    code: "PROVIDER_INSTALL_NODE_DECLINED",
  });
  expect(f.prepare).not.toHaveBeenCalled();
  await f.installer.close();
});

test("Allow lets the installation continue", async () => {
  const f = fixture();
  f.handler(f.event, {
    action: "install",
    providerId: "claude",
    serverId: "host",
    consentCapable: true,
  });
  await vi.waitFor(() => expect(f.installer.get(1).job?.consent).toBeDefined());
  f.handler(f.event, {
    action: "consent",
    providerId: "claude",
    serverId: "host",
    decision: "allow",
  });
  await f.installer.wait(1);
  expect(f.installer.get(1).job?.phase).toBe("installed");
  expect(f.prepare).toHaveBeenCalledTimes(1);
  await f.installer.close();
});

test("malformed consent and flag requests are refused before any work", async () => {
  const f = fixture();
  for (const input of [
    { action: "consent", providerId: "claude", serverId: "host", decision: "maybe" },
    { action: "consent", providerId: "claude", serverId: "host" },
    { action: "consent", providerId: "claude", serverId: "host", decision: "allow", extra: 1 },
    { action: "consent", providerId: "claude", serverId: "https://remote", decision: "allow" },
    { action: "install", providerId: "claude", serverId: "host", consentCapable: false },
    { action: "install", providerId: "claude", serverId: "host", consentCapable: "yes" },
  ])
    expect(() => f.handler(f.event, input)).toThrow("PROVIDER_INSTALL_INVALID_REQUEST");
  expect(f.installer.get(1).job).toBeNull();
  await f.installer.close();
});
