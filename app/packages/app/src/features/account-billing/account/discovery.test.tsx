import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, expect, test, vi } from "vitest";
import type { AccountBridge } from "@/desktop/host";
import type { HostDirectoryStatus } from "@getpaseo/protocol/host-directory";
import type { HostProfile } from "@/types/host-connection";
import { i18n } from "@/i18n/i18next";
import { AccountDiscoverySection, hostIdentityKey } from "./discovery";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
const f = vi.hoisted(() => ({ hosts: [] as Array<Pick<HostProfile, "serverId" | "connections">> }));
const local = vi.hoisted(() => ({ serverId: null as string | null }));
vi.mock("@/runtime/host-runtime", () => ({ useHosts: () => f.hosts }));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerId: () => local.serverId,
}));
vi.mock("react-native", () => ({
  Platform: { select: (options: { default?: unknown }) => options.default },
  View: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  Pressable: ({
    children,
    onPress,
    accessibilityRole,
    accessibilityLabel,
    accessibilityState,
    disabled,
  }: {
    children: React.ReactNode;
    onPress?(): void;
    accessibilityRole?: string;
    accessibilityLabel?: string;
    accessibilityState?: { checked?: boolean };
    disabled?: boolean;
  }) => (
    <button
      type="button"
      role={accessibilityRole}
      aria-label={accessibilityLabel}
      aria-checked={accessibilityState?.checked}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  ),
}));
vi.mock("react-native-svg", async () => {
  const { createElement } = await import("react");
  const host =
    (tag: string) =>
    ({ children, ...props }: { children?: React.ReactNode } & Record<string, unknown>) =>
      createElement(tag, props, children);
  return { default: host("svg"), Svg: host("svg"), Path: host("path"), Rect: host("rect") };
});
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    disabled,
    loading,
    accessibilityLabel,
    onPress,
  }: {
    children?: React.ReactNode;
    disabled?: boolean;
    loading?: boolean;
    accessibilityLabel?: string;
    onPress(): void;
  }) => (
    <button
      type="button"
      aria-label={accessibilityLabel}
      disabled={disabled || loading}
      onClick={onPress}
    >
      {children}
    </button>
  ),
}));
const userA = "11111111-1111-4111-8111-111111111111",
  userB = "22222222-2222-4222-8222-222222222222";
const key = "A".repeat(43) + "=",
  otherKey = "B".repeat(42) + "A=";
const offer = {
  serverId: "fixture-computer",
  daemonPublicKeyB64: key,
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
  hostname: "Fixture Computer",
};
function status(userId = userA, duration = 90000): HostDirectoryStatus {
  return {
    phase: "available",
    userId,
    code: null,
    entries: [{ offer, expiresAt: new Date(Date.now() + duration).toISOString() }],
  };
}
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of cleanups.splice(0)) await close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  f.hosts = [];
  local.serverId = null;
});
async function fixture(
  directory?: NonNullable<AccountBridge["directory"]>,
  identity: string | null = userA,
  onDiscoveredHost?: (offer: HostDirectoryStatus["entries"][number]["offer"]) => void,
  options?: {
    selectedHostIds?: ReadonlySet<string>;
    onToggleHost?: (serverId: string) => void;
    onPair?: (offers: HostDirectoryStatus["entries"][number]["offer"][]) => Promise<void>;
    onSelectedOffersChange?: (offers: HostDirectoryStatus["entries"][number]["offer"][]) => void;
    onSelectedSavedHostIdsChange?: (ids: string[]) => void;
    pairingContinuation?: { pairLabel: string; continueLabel: string; onContinue(): void };
  },
) {
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!,
    root = createRoot(container);
  const bridge: AccountBridge = { request: vi.fn(), ...(directory ? { directory } : {}) };
  const render = async (
    accountIdentity: string | null = identity,
    nextBridge = bridge,
    visible = true,
  ) => {
    await act(async () =>
      root.render(
        <PanelVisibilityProvider visible={visible}>
          <AccountDiscoverySection
            bridge={nextBridge}
            accountIdentity={accountIdentity}
            onDiscoveredHost={onDiscoveredHost}
            onPair={options?.onPair}
            pairingContinuation={options?.pairingContinuation}
            onSelectedOffersChange={options?.onSelectedOffersChange}
            onSelectedSavedHostIdsChange={options?.onSelectedSavedHostIdsChange}
            selectedHostIds={options?.selectedHostIds}
            onToggleHost={options?.onToggleHost}
          />
        </PanelVisibilityProvider>,
      ),
    );
  };
  await render();
  cleanups.push(async () => {
    await act(async () => root.unmount());
    dom.window.close();
  });
  return {
    render,
    container,
    bridge,
    async refresh() {
      await act(async () =>
        (container.querySelector('[aria-label="Refresh computers"]') as HTMLButtonElement).click(),
      );
    },
  };
}
test("a selected computer pairs through the section's Pair action", async () => {
  const directory = vi.fn(async () => status());
  const onPair = vi.fn(async () => {});
  const onSelectedOffersChange = vi.fn();
  const ui = await fixture(directory, userA, undefined, {
    selectedHostIds: new Set([offer.serverId]),
    onToggleHost: vi.fn(),
    onPair,
    onSelectedOffersChange,
  });
  expect(ui.container.textContent).toContain("Select Computers To Pair With");
  expect(onSelectedOffersChange).toHaveBeenLastCalledWith([offer]);
  expect(ui.container.textContent).not.toContain("Select the computers to pair to automatically.");
  const pair = [...ui.container.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === "Pair",
  );
  expect(pair).toBeTruthy();
  await act(async () => (pair as HTMLButtonElement).click());
  expect(onPair).toHaveBeenCalledWith([offer]);
});

test("the single header refresh checks computers without changing selection or pairing", async () => {
  const directory = vi.fn(async () => status());
  const onPair = vi.fn(async () => {});
  const onToggleHost = vi.fn();
  const ui = await fixture(directory, userA, undefined, {
    selectedHostIds: new Set([offer.serverId]),
    onToggleHost,
    onPair,
  });
  expect(ui.container.textContent).not.toContain("Your computers");
  expect(ui.container.textContent).not.toContain("Computers recently seen on this account");
  expect(ui.container.textContent).not.toContain("Refresh computers");
  expect(ui.container.querySelectorAll('[aria-label="Refresh computers"]')).toHaveLength(1);
  await ui.refresh();
  expect(directory).toHaveBeenCalledTimes(2);
  expect(directory).toHaveBeenLastCalledWith({ action: "refresh" });
  expect(onToggleHost).not.toHaveBeenCalled();
  expect(onPair).not.toHaveBeenCalled();
});

test("combined continuation without selected computers does not enroll", async () => {
  const onPair = vi.fn(async () => {});
  const onContinue = vi.fn();
  const ui = await fixture(async () => status(), userA, undefined, {
    selectedHostIds: new Set(),
    onToggleHost: vi.fn(),
    onPair,
    pairingContinuation: { pairLabel: "Pair and continue", continueLabel: "Continue", onContinue },
  });
  const tile = ui.container.querySelector('[role="checkbox"]')!;
  expect(tile.getAttribute("aria-checked")).toBe("false");
  const button = [...ui.container.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === "Continue",
  )!;
  await act(async () => button.click());
  expect(onContinue).toHaveBeenCalledOnce();
  expect(onPair).not.toHaveBeenCalled();
});

test("combined pairing holds startup on failure, prevents duplicates, and continues after retry", async () => {
  await i18n.changeLanguage("en");
  let resolve!: () => void;
  const onPair = vi
    .fn<() => Promise<void>>()
    .mockRejectedValueOnce(new Error("OWNER_ACCOUNT_DENIED"))
    .mockImplementation(
      () =>
        new Promise<void>((yes) => {
          resolve = yes;
        }),
    );
  const onContinue = vi.fn();
  const ui = await fixture(async () => status(), userA, undefined, {
    selectedHostIds: new Set([offer.serverId]),
    onToggleHost: vi.fn(),
    onPair,
    pairingContinuation: { pairLabel: "Pair and continue", continueLabel: "Continue", onContinue },
  });
  expect(ui.container.querySelector('[role="checkbox"]')!.getAttribute("aria-checked")).toBe(
    "true",
  );
  const button = [...ui.container.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === "Pair and continue",
  )!;
  await act(async () => button.click());
  expect(ui.container.textContent).toContain("OWNER_ACCOUNT_DENIED");
  expect(button.textContent).toBe("Pair and continue");
  expect(button.disabled).toBe(false);
  expect(onContinue).not.toHaveBeenCalled();
  await act(async () => {
    button.click();
    button.click();
  });
  expect(onPair).toHaveBeenCalledTimes(2);
  expect(button.textContent).toBe("Pairing");
  expect(button.disabled).toBe(true);
  await act(async () => resolve());
  expect(onContinue).toHaveBeenCalledOnce();
});

test("a retired account cannot finish startup when an old pairing resolves", async () => {
  let resolve!: () => void;
  const onContinue = vi.fn();
  const onPair = vi.fn(
    () =>
      new Promise<void>((yes) => {
        resolve = yes;
      }),
  );
  const ui = await fixture(async () => status(), userA, undefined, {
    selectedHostIds: new Set([offer.serverId]),
    onToggleHost: vi.fn(),
    onPair,
    pairingContinuation: { pairLabel: "Pair and continue", continueLabel: "Continue", onContinue },
  });
  const button = [...ui.container.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === "Pair and continue",
  )!;
  await act(async () => button.click());
  await ui.render(null);
  await act(async () => resolve());
  expect(onContinue).not.toHaveBeenCalled();
});

test("platforms without directory support still offer Continue after sign-in", async () => {
  const onContinue = vi.fn();
  const ui = await fixture(undefined, userA, undefined, {
    pairingContinuation: { pairLabel: "Pair and continue", continueLabel: "Continue", onContinue },
  });
  expect(ui.container.textContent).toContain("not available on this platform");
  await act(async () => ui.container.querySelector("button")!.click());
  expect(onContinue).toHaveBeenCalledOnce();
});

test("the open picker refreshes a newly joined computer within two seconds without pairing it", async () => {
  vi.useFakeTimers();
  const directory = vi.fn(async (input: { action: "status" | "refresh" }) =>
    input.action === "refresh" ? status() : { ...status(), entries: [] },
  );
  directory.mockResolvedValueOnce({ ...status(), entries: [] });
  const onPair = vi.fn();
  const ui = await fixture(directory, userA, undefined, { onPair });
  expect(ui.container.textContent).not.toContain("Fixture Computer");
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  expect(ui.container.textContent).toContain("Fixture Computer");
  expect(directory).toHaveBeenCalledTimes(2);
  expect(onPair).not.toHaveBeenCalled();
  await ui.render(userA, ui.bridge, false);
  await act(async () => vi.advanceTimersByTimeAsync(6000));
  expect(directory).toHaveBeenCalledTimes(2);
});

test("a refused pair shows its bounded diagnostic code", async () => {
  const directory = vi.fn(async () => status());
  const onPair = vi.fn(async () => {
    throw new Error("OWNER_ACCOUNT_DENIED");
  });
  const ui = await fixture(directory, userA, undefined, {
    selectedHostIds: new Set([offer.serverId]),
    onToggleHost: vi.fn(),
    onPair,
  });
  const pair = [...ui.container.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === "Pair",
  );
  await act(async () => (pair as HTMLButtonElement).click());
  expect(ui.container.textContent).toContain("OWNER_ACCOUNT_DENIED");
});

test("an unselected computer shows no Pair action", async () => {
  const directory = vi.fn(async () => status());
  const onPair = vi.fn(async () => {});
  const ui = await fixture(directory, userA, undefined, {
    selectedHostIds: new Set(),
    onToggleHost: vi.fn(),
    onPair,
  });
  expect(
    [...ui.container.querySelectorAll("button")].some(
      (candidate) => candidate.textContent === "Pair",
    ),
  ).toBe(false);
});

test("a newly discovered host is offered once for automatic account admission", async () => {
  const directory = vi.fn(async () => status());
  const onDiscoveredHost = vi.fn();
  await fixture(directory, userA, onDiscoveredHost);
  expect(onDiscoveredHost).toHaveBeenCalledTimes(1);
  expect(onDiscoveredHost).toHaveBeenCalledWith(offer);
});

test("discovery shows saved matches and immediately reclassifies changed keys without connecting", async () => {
  f.hosts = [
    {
      serverId: offer.serverId,
      connections: [
        {
          id: "relay",
          type: "relay",
          relayEndpoint: "saved.example.test:443",
          daemonPublicKeyB64: key,
        },
      ],
    },
  ];
  const directory = vi.fn(async () => status());
  const onSelectedSavedHostIdsChange = vi.fn();
  const ui = await fixture(directory, userA, undefined, {
    selectedHostIds: new Set([offer.serverId]),
    onToggleHost: vi.fn(),
    onSelectedSavedHostIdsChange,
  });
  expect(ui.container.textContent).toContain("Fixture Computer");
  expect(ui.container.textContent).toContain("Select Computers To Pair With");
  expect(onSelectedSavedHostIdsChange).toHaveBeenLastCalledWith([offer.serverId]);
  expect(directory).toHaveBeenCalledWith({ action: "refresh" });
  f.hosts = [
    {
      serverId: offer.serverId,
      connections: [
        {
          id: "relay",
          type: "relay",
          relayEndpoint: "saved.example.test:443",
          daemonPublicKeyB64: otherKey,
        },
      ],
    },
  ];
  await ui.render();
  expect(ui.container.textContent).toContain("Key changed");
  expect(onSelectedSavedHostIdsChange).toHaveBeenLastCalledWith([]);
  expect(ui.container.textContent).not.toMatch(/Connected|Ready/);
  expect(directory).toHaveBeenCalledOnce();
});

test("a saved pinned computer stays visible as offline through failed and empty directory snapshots", async () => {
  f.hosts = [
    {
      serverId: offer.serverId,
      connections: [
        {
          id: "relay",
          type: "relay",
          relayEndpoint: "saved.example.test:443",
          daemonPublicKeyB64: key,
        },
      ],
    },
  ];
  const directory = vi.fn(async () => status());
  const onDiscoveredHost = vi.fn();
  const ui = await fixture(directory, userA, onDiscoveredHost);
  expect(ui.container.textContent).toContain("Fixture Computer");
  expect(ui.container.textContent).not.toContain("Offline");

  directory.mockRejectedValueOnce(new Error("network unavailable"));
  await ui.refresh();
  expect(ui.container.textContent).toContain("Fixture Computer");
  expect(ui.container.textContent).toContain("Saved connection · Offline");
  expect(ui.container.textContent).not.toContain("network unavailable");

  directory.mockResolvedValueOnce({ ...status(), entries: [] });
  await ui.refresh();
  expect(ui.container.textContent).toContain("Saved connection · Offline");
  expect(ui.container.textContent).not.toContain("No computers were recently seen");

  await ui.refresh();
  expect(ui.container.textContent).toContain("Fixture Computer");
  expect(ui.container.textContent).not.toContain("Saved connection · Offline");
  expect(ui.container.textContent?.match(/Fixture Computer/g)).toHaveLength(1);
  expect(onDiscoveredHost).not.toHaveBeenCalled();
});

test("only current-account pinned saved entries survive directory outage, not unsaved or removed peers", async () => {
  f.hosts = [
    {
      serverId: offer.serverId,
      connections: [
        {
          id: "relay",
          type: "relay",
          relayEndpoint: "saved.example.test:443",
          daemonPublicKeyB64: key,
        },
      ],
    },
  ];
  const unsaved = {
    ...offer,
    serverId: "unsaved-peer",
    hostname: "Unsaved Peer",
    daemonPublicKeyB64: otherKey,
  };
  const directory = vi.fn(async () => ({
    ...status(),
    entries: [
      { offer, expiresAt: new Date(Date.now() + 90_000).toISOString() },
      { offer: unsaved, expiresAt: new Date(Date.now() + 90_000).toISOString() },
    ],
  }));
  const ui = await fixture(directory);
  expect(ui.container.textContent).toContain("Unsaved Peer");

  directory.mockRejectedValueOnce(new Error("offline"));
  await ui.refresh();
  expect(ui.container.textContent).toContain("Saved connection · Offline");
  expect(ui.container.textContent).not.toContain("Unsaved Peer");

  f.hosts = [];
  await ui.render();
  expect(ui.container.textContent).not.toContain("Fixture Computer");

  await ui.render(userB, {
    request: vi.fn(),
    directory: vi.fn(async () => ({ ...status(userB), entries: [] })),
  });
  expect(ui.container.textContent).not.toContain("Fixture Computer");
});
test("a directory response for another account clears last-known saved entries", async () => {
  f.hosts = [
    {
      serverId: offer.serverId,
      connections: [
        {
          id: "relay",
          type: "relay",
          relayEndpoint: "saved.example.test:443",
          daemonPublicKeyB64: key,
        },
      ],
    },
  ];
  const directory = vi.fn(async () => status());
  const ui = await fixture(directory);
  expect(ui.container.textContent).toContain("Fixture Computer");

  directory.mockResolvedValueOnce(status(userB));
  await ui.refresh();
  expect(ui.container.textContent).not.toContain("Fixture Computer");
  expect(ui.container.textContent).toContain("unavailable");
});
test("unavailable platforms and signed-out accounts never initiate directory work", async () => {
  const unavailable = await fixture();
  expect(unavailable.container.textContent).toContain("not available on this platform");
  const directory = vi.fn(async () => status());
  await unavailable.render(null, { request: vi.fn(), directory });
  expect(directory).not.toHaveBeenCalled();
  expect(unavailable.container.textContent).toBe("");
});
test("raw errors and malformed or wrong-account responses cannot become visible metadata", async () => {
  const directory = vi.fn(async () => status());
  directory.mockRejectedValueOnce(new Error("private token and response body"));
  const ui = await fixture(directory);
  expect(ui.container.textContent).toContain("Account discovery is unavailable");
  expect(ui.container.textContent).not.toContain("private token");
  directory.mockResolvedValueOnce(status(userB));
  await ui.refresh();
  expect(ui.container.textContent).not.toContain(offer.serverId);
  directory.mockResolvedValueOnce({ ...status(), accessToken: "private" } as HostDirectoryStatus);
  await ui.refresh();
  expect(ui.container.textContent).not.toContain(offer.serverId);
  await ui.refresh();
  expect(ui.container.textContent).toContain("Fixture Computer");
});
test("an old account or replaced bridge cannot apply a late discovery result", async () => {
  let resolve!: (value: HostDirectoryStatus) => void;
  const old = vi.fn(
    () =>
      new Promise<HostDirectoryStatus>((yes) => {
        resolve = yes;
      }),
  );
  const ui = await fixture(old);
  const current = vi.fn(async () => ({ ...status(userB), entries: [] }));
  await ui.render(userB, { request: vi.fn(), directory: current });
  await act(async () => resolve(status(userA)));
  expect(ui.container.textContent).not.toContain(offer.serverId);
  expect(ui.container.textContent).toContain("No computers were recently seen");
  await ui.render(null);
  expect(ui.container.textContent).toBe("");
});
test("a computer that publishes after the screen is open is offered once on a later poll", async () => {
  vi.useFakeTimers();
  const directory = vi
    .fn(async () => status())
    .mockResolvedValueOnce({ phase: "available", userId: userA, code: null, entries: [] });
  const onDiscoveredHost = vi.fn();
  await fixture(directory, userA, onDiscoveredHost);
  expect(onDiscoveredHost).not.toHaveBeenCalled();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000);
  });
  expect(onDiscoveredHost).toHaveBeenCalledTimes(1);
  expect(onDiscoveredHost).toHaveBeenCalledWith(offer);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000);
  });
  expect(onDiscoveredHost).toHaveBeenCalledTimes(1);
});

const PLATFORM_MARK_PATHS = {
  macos: "M12.152",
  windows: "M0,0H11.377",
  linux: "M12.504",
} as const;

test("each host platform renders its own authentic platform mark", async () => {
  const platforms = ["macos", "windows", "linux"] as const;
  const directory = vi.fn(
    async (): Promise<HostDirectoryStatus> => ({
      phase: "available",
      userId: userA,
      code: null,
      entries: platforms.map((platform) => ({
        offer: { ...offer, serverId: `host-${platform}`, platform },
        expiresAt: new Date(Date.now() + 90000).toISOString(),
      })),
    }),
  );
  const ui = await fixture(directory);
  const marks = [...ui.container.querySelectorAll("svg path")].map((path) =>
    path.getAttribute("d"),
  );
  expect(marks).toHaveLength(platforms.length);
  for (const platform of platforms) {
    expect(marks.some((d) => d?.startsWith(PLATFORM_MARK_PATHS[platform]))).toBe(true);
  }
});

test("a host without a known platform keeps the neutral fallback, never a platform mark", async () => {
  const directory = vi.fn(
    async (): Promise<HostDirectoryStatus> => ({
      phase: "available",
      userId: userA,
      code: null,
      entries: [
        {
          offer: { ...offer, serverId: "unknown-platform" },
          expiresAt: new Date(Date.now() + 90000).toISOString(),
        },
      ],
    }),
  );
  const ui = await fixture(directory);
  expect(ui.container.textContent).toContain("Fixture Computer");
  expect(ui.container.querySelectorAll("svg path")).toHaveLength(0);
});

test("the local computer is never listed or announced as its own peer", async () => {
  local.serverId = offer.serverId;
  const directory = vi.fn(async () => status());
  const onDiscoveredHost = vi.fn();
  const ui = await fixture(directory, userA, onDiscoveredHost);
  expect(onDiscoveredHost).not.toHaveBeenCalled();
  expect(ui.container.textContent).not.toContain("Fixture Computer");
  expect(ui.container.textContent).toContain("No computers were recently seen");
});

test("host identity ignores the lease expiry and separates distinct hosts", () => {
  const withExpiry = (expiresAt: string) => ({ offer, expiresAt });
  const identity = withExpiry("2030-01-01T00:00:00.000Z");
  // (a) The same host with a new expiry is the same identity.
  expect(hostIdentityKey(identity)).toBe(hostIdentityKey(withExpiry("2031-06-01T00:00:00.000Z")));
  // (c) A different pinned key or server id is a different identity.
  expect(hostIdentityKey(identity)).not.toBe(
    hostIdentityKey({
      offer: { ...offer, daemonPublicKeyB64: otherKey },
      expiresAt: identity.expiresAt,
    }),
  );
  expect(hostIdentityKey(identity)).not.toBe(
    hostIdentityKey({
      offer: { ...offer, serverId: "other-computer" },
      expiresAt: identity.expiresAt,
    }),
  );
});

test("a lease refresh with a new expiry does not re-announce the same host", async () => {
  vi.useFakeTimers();
  const first = new Date(Date.now() + 60_000).toISOString(),
    refreshed = new Date(Date.now() + 120_000).toISOString();
  const directory = vi
    .fn(async () => status())
    .mockResolvedValueOnce({
      phase: "available",
      userId: userA,
      code: null,
      entries: [{ offer, expiresAt: first }],
    })
    .mockResolvedValueOnce({
      phase: "available",
      userId: userA,
      code: null,
      entries: [{ offer, expiresAt: refreshed }],
    });
  const onDiscoveredHost = vi.fn();
  await fixture(directory, userA, onDiscoveredHost);
  expect(onDiscoveredHost).toHaveBeenCalledTimes(1);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000);
  });
  expect(directory).toHaveBeenCalledTimes(2);
  expect(first).not.toBe(refreshed);
  expect(onDiscoveredHost).toHaveBeenCalledTimes(1);
  expect(onDiscoveredHost).toHaveBeenCalledWith(offer);
});

test("an expired directory entry is never announced or offered", async () => {
  const directory = vi.fn(
    async (): Promise<HostDirectoryStatus> => ({
      phase: "available",
      userId: userA,
      code: null,
      entries: [{ offer, expiresAt: new Date(Date.now() - 1000).toISOString() }],
    }),
  );
  const onDiscoveredHost = vi.fn();
  const ui = await fixture(directory, userA, onDiscoveredHost);
  expect(onDiscoveredHost).not.toHaveBeenCalled();
  expect(ui.container.textContent).not.toContain("Fixture Computer");
  expect(ui.container.textContent).toContain("No computers were recently seen");
});

test("genuinely different hosts keep distinct identities and are announced separately", async () => {
  const other = { ...offer, serverId: "other-computer", daemonPublicKeyB64: otherKey };
  const directory = vi.fn(
    async (): Promise<HostDirectoryStatus> => ({
      phase: "available",
      userId: userA,
      code: null,
      entries: [
        { offer, expiresAt: new Date(Date.now() + 90_000).toISOString() },
        { offer: other, expiresAt: new Date(Date.now() + 90_000).toISOString() },
      ],
    }),
  );
  const onDiscoveredHost = vi.fn();
  await fixture(directory, userA, onDiscoveredHost);
  expect(onDiscoveredHost).toHaveBeenCalledTimes(2);
  expect(onDiscoveredHost.mock.calls.map(([value]) => value.serverId).sort()).toEqual([
    "fixture-computer",
    "other-computer",
  ]);
});

test("rows disappear at their own expiry before the next directory poll", async () => {
  vi.useFakeTimers();
  const directory = vi.fn(async () => status(userA, 1000)),
    ui = await fixture(directory);
  expect(ui.container.textContent).toContain("Fixture Computer");
  expect(ui.container.textContent).not.toContain(offer.serverId);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1001);
  });
  expect(ui.container.textContent).not.toContain("Fixture Computer");
  expect(directory).toHaveBeenCalledOnce();
});
