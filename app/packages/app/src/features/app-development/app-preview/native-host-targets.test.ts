import { describe, expect, test, vi } from "vitest";
import { discoverConnectedNativeHosts, type ConnectedNativeRuntime } from "./native-host-targets";

function client(options: {
  serverId: string;
  platform: string;
  features?: Record<string, boolean>;
  workspaces?: Array<{
    id: string;
    projectId?: string;
    projectKey?: string;
    branch?: string;
    archivingAt?: string | null;
  }>;
  devices?: Array<{ id: string; platform: "ios" | "android"; label: string }>;
  targets?: Array<{
    id: string;
    platform: "ios" | "android" | "watchos" | "wearos";
    label: string;
    variants?: string[];
    schemes?: string[];
  }>;
  requirements?: Array<{
    id: string;
    platform?: "ios" | "android";
    label: string;
    status: "ready" | "missing" | "unknown" | "unsupported";
    detail: string;
  }>;
}) {
  const control = vi.fn(async ({ action }: { workspaceId: string; action: { kind: string } }) => {
    if (action.kind === "devices") return { ok: true, devices: options.devices ?? [] };
    if (action.kind === "inspect")
      return {
        ok: true,
        inventory: {
          targets: options.targets ?? [],
          requirements: options.requirements ?? [],
          setupRequired: false,
        },
      };
    throw new Error(`unexpected ${action.kind}`);
  });
  const workspaces = (options.workspaces ?? []).map((workspace) => ({
    id: workspace.id,
    projectId: workspace.projectId ?? `project-${workspace.id}`,
    projectDisplayName: "App",
    name: workspace.id,
    projectRootPath: `/remote/${workspace.id}`,
    workspaceDirectory: `/remote/${workspace.id}`,
    archivingAt: workspace.archivingAt ?? null,
    gitRuntime: workspace.branch ? { currentBranch: workspace.branch } : null,
    project: { projectKey: workspace.projectKey ?? "remote:github.com/acme/app" },
  }));
  return {
    control,
    client: {
      getConnectionState: () => ({ status: "connected" }),
      getLastServerInfoMessage: () => ({
        serverId: options.serverId,
        platform: options.platform,
        permissions: ["workspace.read", "workspace.write"],
        features: {
          nativePreviewTabs: true,
          nativePreviewHostDevices: true,
          connectedBuild: true,
          ...options.features,
        },
      }),
      fetchWorkspaces: async () => ({
        entries: workspaces,
        pageInfo: { hasMore: false, nextCursor: null },
      }),
      nativePreview: { control },
    },
  };
}

const source = {
  serverId: "windows",
  workspaceId: "source",
  projectId: "source-project",
  projectKey: "remote:github.com/acme/app",
  branch: "main",
};
const sourceClient = client({
  serverId: "windows",
  platform: "win32",
  workspaces: [],
});
const runtime = (hosts: Array<[string, unknown]>) =>
  ({
    getHosts: () => hosts.map(([serverId]) => ({ serverId, label: `${serverId} computer` })),
    getClient: (serverId: string) =>
      serverId === "windows"
        ? (sourceClient.client as never)
        : ((hosts.find(([id]) => id === serverId)?.[1] as never) ?? null),
  }) as ConnectedNativeRuntime;

describe("connected native host discovery", () => {
  test("offers Mac simulators and another connected host's Android emulator", async () => {
    const mac = client({
      serverId: "mac",
      platform: "macos",
      workspaces: [{ id: "mac-ws", projectId: "mac-project", branch: "main" }],
      devices: [
        { id: "ios_1", platform: "ios", label: "iPhone 17 / iOS 27.0" },
        { id: "android_1", platform: "android", label: "Android emulator · Pixel_8" },
      ],
      targets: [
        {
          id: "ios_app",
          platform: "ios",
          label: "App / App / iPhone 17 / iOS 27.0",
          variants: [],
          schemes: ["App"],
        },
      ],
      requirements: [{ id: "xcode", label: "Xcode", status: "ready", detail: "" }],
    });
    const linux = client({
      serverId: "linux",
      platform: "linux",
      workspaces: [{ id: "linux-ws", projectId: "linux-project", branch: "main" }],
      devices: [{ id: "android_2", platform: "android", label: "Android emulator · Pixel_9" }],
      targets: [
        {
          id: "android_app",
          platform: "android",
          label: "Android · app · debug",
          variants: ["debug"],
          schemes: [],
        },
      ],
      requirements: [],
    });
    const result = await discoverConnectedNativeHosts({
      runtime: runtime([
        ["mac", mac.client],
        ["linux", linux.client],
      ]),
      source,
    });
    expect(result.connectedMac).toBe(true);
    expect(result.targets.map((entry) => [entry.hostServerId, entry.target.id])).toEqual([
      ["mac", "ios_app"],
      ["linux", "android_app"],
    ]);
    expect(result.hostDevices).toMatchObject([
      {
        serverId: "mac",
        devices: [
          { platform: "ios", label: "iPhone 17 / iOS 27.0" },
          { platform: "android", label: "Android emulator · Pixel_8" },
        ],
      },
      {
        serverId: "linux",
        devices: [{ platform: "android", label: "Android emulator · Pixel_9" }],
      },
    ]);
    expect(mac.control).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: "mac-ws", action: { kind: "devices" } }),
    );
    expect(mac.control).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: "mac-ws",
        action: expect.objectContaining({ kind: "inspect" }),
      }),
    );
    expect(linux.control).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: expect.objectContaining({ includeWatchos: true }) }),
    );
  });

  test("a Mac without a matching workspace still reports its simulators for readiness", async () => {
    const mac = client({
      serverId: "mac",
      platform: "macos",
      workspaces: [{ id: "other", projectId: "other-project", projectKey: "other/repo" }],
      devices: [{ id: "ios_1", platform: "ios", label: "iPhone 17 / iOS 27.0" }],
    });
    const result = await discoverConnectedNativeHosts({
      runtime: runtime([["mac", mac.client]]),
      source,
    });
    expect(result.targets).toEqual([]);
    expect(result.connectedMac).toBe(true);
    expect(result.hostDevices[0]?.devices).toHaveLength(1);
    expect(mac.control).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: "other", action: { kind: "devices" } }),
    );
    expect(mac.control).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: expect.objectContaining({ kind: "inspect" }) }),
    );
  });

  test("does not send devices to an older host without the negotiated feature", async () => {
    const mac = client({
      serverId: "mac",
      platform: "macos",
      features: { nativePreviewHostDevices: false },
      workspaces: [{ id: "mac-ws", projectId: "mac-project", branch: "main" }],
      devices: [{ id: "ios_1", platform: "ios", label: "iPhone 17 / iOS 27.0" }],
    });
    const result = await discoverConnectedNativeHosts({
      runtime: runtime([["mac", mac.client]]),
      source,
    });
    expect(result.hostDevices[0]?.devices).toEqual([]);
    expect(mac.control).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: { kind: "devices" } }),
    );
  });

  test("never offers iOS targets from a non-Mac host", async () => {
    const linux = client({
      serverId: "linux",
      platform: "linux",
      workspaces: [{ id: "linux-ws", projectId: "linux-project", branch: "main" }],
      targets: [
        { id: "ios_app", platform: "ios", label: "App / iPhone", variants: [], schemes: ["App"] },
      ],
    });
    const result = await discoverConnectedNativeHosts({
      runtime: runtime([["linux", linux.client]]),
      source,
    });
    expect(result.targets).toEqual([]);
    expect(result.connectedMac).toBe(false);
  });
});
