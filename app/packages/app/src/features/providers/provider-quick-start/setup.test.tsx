/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { ProviderQuickStart } from "./index";

const fixture = vi.hoisted(() => ({
  entries: [] as ProviderSnapshotEntry[],
  online: true,
  manage: true,
  install: true,
  loading: false,
  error: null as string | null,
  patch: vi.fn(),
  refresh: vi.fn(),
  navigate: vi.fn(),
  select: vi.fn(),
}));
vi.mock("expo-router", () => ({ router: { push: fixture.navigate } }));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({
    entries: fixture.entries,
    isLoading: fixture.loading,
    error: fixture.error,
    refresh: fixture.refresh,
  }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => ({ patchDaemonConfig: fixture.patch }),
  useHostRuntimeIsConnected: () => fixture.online,
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => fixture.install }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: {
        one: { serverInfo: { permissions: fixture.manage ? ["daemon.manage"] : [] } },
        two: { serverInfo: { permissions: fixture.manage ? ["daemon.manage"] : [] } },
      },
    }),
}));
vi.mock("./surface", () => ({
  ProviderQuickStartContent: ({
    onSetUp,
    onConnect,
    busy,
    canSetUp,
    error,
    connectionState,
  }: {
    onSetUp: () => void;
    onConnect: () => void;
    busy: boolean;
    canSetUp: boolean;
    error: string;
    unavailable: boolean;
    connectionState?: string;
  }) => (
    <div>
      <span>{connectionState === "empty" ? "No providers" : connectionState}</span>
      {canSetUp ? (
        <button type="button" disabled={busy} onClick={onSetUp}>
          Set up free AI
        </button>
      ) : null}
      <button type="button" onClick={onConnect}>
        Connect
      </button>
      <span>{error}</span>
    </div>
  ),
}));
vi.mock("@/features/providers/provider-setup", () => ({
  ProviderSetupSheet: ({
    serverId,
    provider,
    onClose,
    onReady,
  }: {
    serverId: string;
    provider: string;
    onClose: () => void;
    onReady: () => Promise<void>;
  }) => (
    <div data-testid="setup">
      {serverId}/{provider}
      <button type="button" onClick={onClose}>
        Cancel setup
      </button>
      <button type="button" onClick={onReady}>
        Ready
      </button>
    </div>
  ),
}));

beforeEach(() => {
  fixture.entries = [
    { provider: "opencode", status: "unavailable", enabled: false, notInstalled: true },
  ];
  fixture.online = fixture.manage = fixture.install = true;
  fixture.loading = false;
  fixture.error = null;
  fixture.patch.mockReset().mockResolvedValue({ config: {} });
  fixture.refresh.mockReset().mockResolvedValue(undefined);
  fixture.navigate.mockReset();
  fixture.select.mockReset();
});
afterEach(cleanup);
const show = () =>
  render(<ProviderQuickStart serverId="one" cwd="/project" onSelect={fixture.select} />);

test("inspection does not change configuration or start setup; explicit setup enables only OpenCode", async () => {
  const view = show();
  expect(fixture.patch).not.toHaveBeenCalled();
  expect(view.queryByTestId("setup")).toBeNull();
  fireEvent.click(view.getByText("Set up free AI"));
  await waitFor(() => expect(view.getByTestId("setup").textContent).toContain("one/opencode"));
  expect(fixture.patch).toHaveBeenCalledExactlyOnceWith({
    providers: { opencode: { enabled: true } },
  });
  fireEvent.click(view.getByText("Cancel setup"));
  expect(view.queryByTestId("setup")).toBeNull();
});
test("an enabled provider opens its existing setup without a config write", async () => {
  fixture.entries[0].enabled = true;
  const view = show();
  fireEvent.click(view.getByText("Set up free AI"));
  await waitFor(() => expect(view.getByTestId("setup")).toBeTruthy());
  expect(fixture.patch).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("Ready"));
  await waitFor(() => expect(fixture.refresh).toHaveBeenCalledWith(["opencode"]));
});
test("connect opens the selected computer's existing AI settings", () => {
  const view = show();
  fireEvent.click(view.getByText("Connect"));
  expect(fixture.navigate).toHaveBeenCalledExactlyOnceWith("/settings/hosts/one/ai");
});
test.each(["offline", "loading", "failed", "ready"])(
  "does not claim missing connections while %s",
  (state) => {
    if (state === "offline") fixture.online = false;
    if (state === "loading") fixture.loading = true;
    if (state === "failed") fixture.error = "failed snapshot";
    if (state === "ready")
      fixture.entries = [
        {
          provider: "codex",
          enabled: true,
          status: "ready",
          models: [{ provider: "codex", id: "model", label: "Model" }],
        },
      ];
    expect(show().queryByText("No providers")).toBeNull();
  },
);
test.each(["developer", "older-host"])("keeps setup out of the %s surface", (state) => {
  if (state === "developer") fixture.manage = false;
  if (state === "older-host") fixture.install = false;
  expect(show().queryByText("Set up free AI")).toBeNull();
  expect(fixture.patch).not.toHaveBeenCalled();
});
test("config failure keeps a safe, retryable diagnostic instead of opening setup", async () => {
  fixture.patch.mockRejectedValueOnce(new Error("secret/path/private"));
  const view = show();
  fireEvent.click(view.getByText("Set up free AI"));
  await waitFor(() => expect(view.getByText(/PROVIDER_SETUP_FAILED/)).toBeTruthy());
  expect(view.container.textContent).not.toContain("secret");
  expect(view.queryByTestId("setup")).toBeNull();
  fireEvent.click(view.getByText("Set up free AI"));
  await waitFor(() => expect(view.getByTestId("setup")).toBeTruthy());
});
test("a late enable response cannot open setup for another host", async () => {
  let complete!: () => void;
  fixture.patch.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        complete = resolve;
      }),
  );
  const view = show();
  fireEvent.click(view.getByText("Set up free AI"));
  view.rerender(<ProviderQuickStart serverId="two" cwd="/other" onSelect={fixture.select} />);
  await act(async () => complete());
  expect(view.queryByTestId("setup")).toBeNull();
});
test("revocation dismisses setup and retires pending presentation", async () => {
  fixture.entries[0].enabled = true;
  const view = show();
  fireEvent.click(view.getByText("Set up free AI"));
  await waitFor(() => expect(view.getByTestId("setup")).toBeTruthy());
  fixture.manage = false;
  view.rerender(<ProviderQuickStart serverId="one" cwd="/project" onSelect={fixture.select} />);
  expect(view.queryByTestId("setup")).toBeNull();
});

test("finishing an explicit free setup selects its model through the existing draft owner", async () => {
  const view = show();
  fireEvent.click(view.getByText("Set up free AI"));
  await waitFor(() => expect(view.getByTestId("setup")).toBeTruthy());
  fixture.refresh.mockImplementationOnce(async () => {
    fixture.entries = [
      {
        provider: "opencode",
        enabled: true,
        status: "ready",
        models: [
          {
            provider: "opencode",
            id: "opencode/space-bunny-free",
            label: "Space Bunny Free",
            metadata: { cost: { input: 0, output: 0 }, supportsToolCall: true },
          },
        ],
      },
    ];
  });
  fireEvent.click(view.getByText("Ready"));
  await waitFor(() =>
    expect(fixture.select).toHaveBeenCalledExactlyOnceWith("opencode", "opencode/space-bunny-free"),
  );
});

test("a second provider arriving during setup restores normal selection", async () => {
  const view = show();
  fireEvent.click(view.getByText("Set up free AI"));
  await waitFor(() => expect(view.getByTestId("setup")).toBeTruthy());
  fixture.refresh.mockImplementationOnce(async () => {
    fixture.entries = [
      { provider: "opencode", enabled: true, status: "ready" },
      { provider: "codex", enabled: true, status: "ready" },
    ];
  });
  fireEvent.click(view.getByText("Ready"));
  await act(async () => {});
  expect(fixture.select).not.toHaveBeenCalled();
});

test("closing during the final refresh cannot change the draft selection", async () => {
  let complete!: () => void;
  fixture.refresh.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        complete = resolve;
      }),
  );
  const view = show();
  fireEvent.click(view.getByText("Set up free AI"));
  await waitFor(() => expect(view.getByTestId("setup")).toBeTruthy());
  fireEvent.click(view.getByText("Ready"));
  fireEvent.click(view.getByText("Cancel setup"));
  fixture.entries = [
    {
      provider: "opencode",
      enabled: true,
      status: "ready",
      models: [
        {
          provider: "opencode",
          id: "opencode/space-bunny-free",
          label: "Free",
          metadata: { cost: { input: 0, output: 0 }, supportsToolCall: true },
        },
      ],
    },
  ];
  await act(async () => complete());
  expect(fixture.select).not.toHaveBeenCalled();
});

test("a project change retires its pending final selection", async () => {
  let complete!: () => void;
  fixture.refresh.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        complete = resolve;
      }),
  );
  const view = show();
  fireEvent.click(view.getByText("Set up free AI"));
  await waitFor(() => expect(view.getByTestId("setup")).toBeTruthy());
  fireEvent.click(view.getByText("Ready"));
  view.rerender(
    <ProviderQuickStart serverId="one" cwd="/other-project" onSelect={fixture.select} />,
  );
  await act(async () => complete());
  expect(fixture.select).not.toHaveBeenCalled();
});

test("revocation retires a pending enable even if authority returns later", async () => {
  let complete!: () => void;
  fixture.patch.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        complete = resolve;
      }),
  );
  const view = show();
  fireEvent.click(view.getByText("Set up free AI"));
  fixture.manage = false;
  view.rerender(<ProviderQuickStart serverId="one" cwd="/project" onSelect={fixture.select} />);
  fixture.manage = true;
  view.rerender(<ProviderQuickStart serverId="one" cwd="/project" onSelect={fixture.select} />);
  await act(async () => complete());
  expect(view.queryByTestId("setup")).toBeNull();
});

test("Connect AI keeps provider connections reachable with an existing model and hides free setup", () => {
  const view = render(<ProviderQuickStart serverId="one" hasModels onSelect={fixture.select} />);
  expect(view.getByText("Connect")).toBeTruthy();
  expect(view.queryByText("Set up free AI")).toBeNull();
  expect(fixture.patch).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("Connect"));
  expect(fixture.navigate).toHaveBeenCalledExactlyOnceWith("/settings/hosts/one/ai");
  expect(fixture.select).not.toHaveBeenCalled();
});

test.each(["loading", "failed", "provider-error", "offline", "grouped-model"])(
  "Connect AI does not infer missing models from %s and keeps connections available",
  (state) => {
    if (state === "loading") fixture.loading = true;
    if (state === "failed") fixture.error = "snapshot failed";
    if (state === "provider-error")
      fixture.entries.push({ provider: "codex", enabled: true, status: "error" });
    if (state === "offline") fixture.online = false;
    const view = render(
      <ProviderQuickStart
        serverId="one"
        hasModels={state === "grouped-model"}
        onSelect={fixture.select}
      />,
    );
    expect(view.getByText("Connect")).toBeTruthy();
    expect(view.queryByText("Set up free AI")).toBeNull();
    expect(fixture.patch).not.toHaveBeenCalled();
    fireEvent.click(view.getByText("Connect"));
    expect(fixture.navigate).toHaveBeenCalledExactlyOnceWith("/settings/hosts/one/ai");
  },
);

test("a ready provider without selectable models still permits explicit free setup", () => {
  fixture.entries.push({ provider: "codex", enabled: true, status: "ready", models: [] });
  const view = render(<ProviderQuickStart serverId="one" onSelect={fixture.select} />);
  expect(view.getByText("Set up free AI")).toBeTruthy();
  expect(fixture.patch).not.toHaveBeenCalled();
});
