import { expect, test, vi } from "vitest";
import { ProviderInstaller } from "./installer.js";
import { createProviderInstallHandler } from "./handlers.js";
function fixture() {
  const host = {
    check: vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true),
    configuration: vi.fn().mockResolvedValue("unchanged"),
    activate: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
  };
  const prepared = {
    command: ["/managed/node", "/managed/provider.js"],
    runtimePath: "/managed",
    discard: vi.fn().mockResolvedValue(undefined),
  };
  const prepare = vi.fn().mockResolvedValue(prepared);
  const connect = vi.fn().mockResolvedValue(host);
  const installer = new ProviderInstaller({ destination: "/owned/tools", connect, prepare });
  return { installer, host, prepare, prepared, connect };
}
test("reading installer status has no install side effects; consent installs, activates and verifies", async () => {
  const f = fixture();
  expect(f.installer.get(1).recipes.map((item) => item.id)).toContain("claude");
  expect(f.prepare).not.toHaveBeenCalled();
  f.installer.start(1, "host", "claude");
  await vi.waitFor(() => expect(f.installer.get(1).job?.phase).toBe("installed"));
  expect(f.connect).toHaveBeenCalledWith("host");
  expect(f.host.activate).toHaveBeenCalledWith(
    "claude",
    "unchanged",
    f.prepared.command,
    "/managed",
  );
  expect(f.host.check).toHaveBeenCalledTimes(2);
  expect(f.prepared.discard).not.toHaveBeenCalled();
  await f.installer.close();
});
test("already installed providers are checked without reinstalling or changing their config", async () => {
  const f = fixture();
  f.host.check.mockReset().mockResolvedValue(true);
  f.installer.start(1, "host", "codex");
  await vi.waitFor(() => expect(f.installer.get(1).job?.phase).toBe("installed"));
  expect(f.prepare).not.toHaveBeenCalled();
  expect(f.host.activate).not.toHaveBeenCalled();
  await f.installer.close();
});
test("cancellation before preparation returns cannot activate; other windows cannot cancel", async () => {
  const f = fixture();
  let finish!: (value: typeof f.prepared) => void;
  f.prepare.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  f.installer.start(1, "host", "claude");
  await vi.waitFor(() => expect(f.prepare).toHaveBeenCalled());
  f.installer.cancel(2);
  expect(f.prepare.mock.calls[0]?.[2].aborted).toBe(false);
  expect(() => f.installer.start(2, "host", "codex")).toThrow("PROVIDER_INSTALL_BUSY");
  f.installer.cancel(1);
  finish(f.prepared);
  await vi.waitFor(() => expect(f.installer.get(1).job?.phase).toBe("cancelled"));
  expect(f.host.activate).not.toHaveBeenCalled();
  expect(f.prepared.discard).toHaveBeenCalled();
  await f.installer.close();
});
test("closed or unauthorized hosts never reach downloads and raw failures stay private", async () => {
  const f = fixture();
  f.connect.mockRejectedValue(new Error("private path or credential"));
  f.installer.start(1, "other", "claude");
  await vi.waitFor(() => expect(f.installer.get(1).job?.phase).toBe("error"));
  expect(JSON.stringify(f.installer.get(1))).not.toContain("private");
  expect(f.prepare).not.toHaveBeenCalled();
  await f.installer.close();
  expect(() => f.installer.start(1, "host", "claude")).toThrow();
});

test("desktop status preserves a specific shared-installer failure without private details", async () => {
  const f = fixture();
  f.prepare.mockRejectedValue(
    Object.assign(new Error("private installation path"), { code: "ENOSPC" }),
  );
  f.installer.start(1, "host", "claude");
  await f.installer.wait(1);
  expect(f.installer.get(1).job).toMatchObject({
    phase: "error",
    code: "PROVIDER_INSTALL_DISK_FULL",
    message: expect.stringContaining("Free disk space"),
  });
  expect(JSON.stringify(f.installer.get(1))).not.toContain("private installation path");
  expect(f.host.activate).not.toHaveBeenCalled();
  await f.installer.close();
});
test("an uncertain activation never deletes an installation the host may have committed", async () => {
  const f = fixture();
  f.host.activate.mockRejectedValue(new Error("connection lost"));
  f.installer.start(1, "host", "claude");
  await vi.waitFor(() => expect(f.installer.get(1).job?.phase).toBe("error"));
  expect(f.prepared.discard).not.toHaveBeenCalled();
  await f.installer.close();
});
test("IPC authenticates main-frame ownership before parsing and refuses executable inputs", async () => {
  const f = fixture();
  const frame = {};
  const event = { sender: { getType: () => "window", mainFrame: frame }, senderFrame: frame };
  const trusted = vi.fn(() => true);
  const handler = createProviderInstallHandler(f.installer, trusted, () => 1);
  let inspected = false;
  const payload = Object.defineProperty({}, "action", {
    enumerable: true,
    get() {
      inspected = true;
      throw new Error("parsed");
    },
  });
  expect(() => handler({ ...event, senderFrame: {} }, payload)).toThrow(
    "PROVIDER_INSTALL_UNTRUSTED_REQUEST",
  );
  expect(inspected).toBe(false);
  expect(trusted).not.toHaveBeenCalled();
  for (const input of [
    { action: "install", providerId: "claude", serverId: "host", command: "evil" },
    { action: "install", providerId: "../../../evil", serverId: "host" },
    { action: "install", providerId: "claude", serverId: "https://remote" },
  ])
    expect(() => handler(event, input)).toThrow();
  expect(f.connect).not.toHaveBeenCalled();
  await f.installer.close();
});
