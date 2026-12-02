import { beforeEach, expect, test, vi } from "vitest";
import { connectProviderInstallationHost } from "./host.js";
const fixture = vi.hoisted(() => ({
  status: { status: "running", listen: "/tmp/amble-fixture.sock" },
  client: {
    connect: vi.fn(),
    close: vi.fn(),
    getLastServerInfoMessage: vi.fn(),
    getDaemonConfig: vi.fn(),
    setupProvider: vi.fn(),
    patchDaemonConfig: vi.fn(),
  },
}));
vi.mock("../../../daemon/daemon-manager.js", () => ({
  resolveDesktopDaemonStatus: async () => fixture.status,
}));
vi.mock("@getpaseo/client/internal/daemon-client", () => ({
  DaemonClient: function DaemonClient() {
    return fixture.client;
  },
}));
beforeEach(() => {
  fixture.status = { status: "running", listen: "/tmp/amble-fixture.sock" };
  for (const value of Object.values(fixture.client)) value.mockReset();
  fixture.client.getLastServerInfoMessage.mockReturnValue({ serverId: "host" });
  fixture.client.getDaemonConfig.mockResolvedValue({
    config: { providers: { claude: { enabled: true, env: { EXISTING_SETTING: "keep" } } } },
  });
});
test("installation refuses network transports and a different local host identity", async () => {
  fixture.status.listen = "127.0.0.1:6767";
  await expect(connectProviderInstallationHost("host")).rejects.toThrow(
    "PROVIDER_INSTALL_LOCAL_HOST_REQUIRED",
  );
  expect(fixture.client.connect).not.toHaveBeenCalled();
  fixture.status.listen = "/tmp/amble-fixture.sock";
  await expect(connectProviderInstallationHost("another")).rejects.toThrow(
    "PROVIDER_INSTALL_LOCAL_HOST_REQUIRED",
  );
  expect(fixture.client.close).toHaveBeenCalled();
});
test("host permission denial remains a denial and custom commands are never replaced", async () => {
  const host = await connectProviderInstallationHost("host");
  fixture.client.setupProvider.mockRejectedValue(new Error("daemon.manage required"));
  await expect(host.check("claude")).rejects.toThrow("daemon.manage");
  fixture.client.getDaemonConfig.mockResolvedValue({
    config: { providers: { claude: { command: ["custom"] } } },
  });
  await expect(host.configuration("claude")).rejects.toThrow("PROVIDER_INSTALL_CUSTOM_COMMAND");
  expect(fixture.client.patchDaemonConfig).not.toHaveBeenCalled();
});
test("activation preserves settings and refuses config changed during installation", async () => {
  const host = await connectProviderInstallationHost("host");
  const original = await host.configuration("claude");
  await host.activate("claude", original, ["/managed/claude"], "/managed/bin");
  expect(fixture.client.patchDaemonConfig).toHaveBeenCalledWith({
    providers: {
      claude: {
        command: ["/managed/claude"],
        env: { EXISTING_SETTING: "keep", PATH: expect.stringContaining("/managed/bin") },
      },
    },
  });
  fixture.client.patchDaemonConfig.mockClear();
  fixture.client.getDaemonConfig.mockResolvedValue({
    config: { providers: { claude: { enabled: false } } },
  });
  await expect(
    host.activate("claude", original, ["/managed/claude"], "/managed/bin"),
  ).rejects.toThrow("PROVIDER_INSTALL_CONFIG_CHANGED");
  expect(fixture.client.patchDaemonConfig).not.toHaveBeenCalled();
});

test("fresh OpenCode activation uses installer storage defaults and retains explicit locations", async () => {
  fixture.client.getDaemonConfig.mockResolvedValue({ config: { providers: {} } });
  const host = await connectProviderInstallationHost("host");
  const defaults = { XDG_DATA_HOME: "/managed/opencode-v1-data" };
  await host.activate("opencode", "null", ["/managed/opencode"], "/managed/bin", defaults);
  expect(fixture.client.patchDaemonConfig).toHaveBeenLastCalledWith({
    providers: {
      opencode: {
        command: ["/managed/opencode"],
        env: { ...defaults, PATH: expect.stringContaining("/managed/bin") },
      },
    },
  });
  const previous = { env: { XDG_DATA_HOME: "/chosen", OPENCODE_DB: "/chosen/native.db" } };
  fixture.client.getDaemonConfig.mockResolvedValue({
    config: { providers: { opencode: previous } },
  });
  await host.activate(
    "opencode",
    JSON.stringify(previous),
    ["/managed/opencode"],
    "/managed/bin",
    defaults,
  );
  expect(fixture.client.patchDaemonConfig).toHaveBeenLastCalledWith({
    providers: {
      opencode: {
        command: ["/managed/opencode"],
        env: { ...previous.env, PATH: expect.stringContaining("/managed/bin") },
      },
    },
  });
});
