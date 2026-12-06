/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { ProviderInstallSnapshot } from "@getpaseo/protocol/provider-install";
import { SidebarCliUpdateNotice } from "./sidebar-cli-update-notice";
Object.assign(globalThis, { React });

const fixture = vi.hoisted(() => ({
  connected: true,
  owner: true,
  updated: false,
  activeHost: "host",
  targetVersion: "0.154.0",
  phase: null as "installing" | "activating" | "installed" | "error" | "cancelled" | null,
  sameVersion: false,
  panelActive: true,
  confirm: vi.fn(async () => true),
  calls: [] as string[],
  refresh: vi.fn(async () => {}),
  stored: null as string | null,
}));

function snapshot(includeUpdates: boolean): ProviderInstallSnapshot {
  return {
    recipes: [
      {
        id: "codex" as const,
        label: "Codex",
        version: fixture.targetVersion,
        ...(includeUpdates
          ? {
              installedVersion:
                fixture.updated || fixture.sameVersion ? fixture.targetVersion : "0.100.0",
              source:
                fixture.updated || fixture.sameVersion ? ("managed" as const) : ("system" as const),
              updateAvailable: !fixture.updated,
            }
          : {}),
      },
    ],
    job: fixture.phase
      ? {
          providerId: "codex" as const,
          serverId: fixture.activeHost,
          phase: fixture.phase,
          message:
            fixture.phase === "error"
              ? "The installed version did not match. Try the update again."
              : "Checking the installation…",
          code: fixture.phase === "error" ? "PROVIDER_INSTALL_VERSION_CHECK" : null,
        }
      : null,
  };
}
const client = {
  providerInstallStatus: vi.fn(async (includeUpdates: boolean) => {
    fixture.calls.push(`status:${includeUpdates}`);
    return snapshot(includeUpdates);
  }),
  providerInstallStart: vi.fn(async (_provider: string, update: boolean) => {
    fixture.calls.push(`start:${update}`);
    fixture.updated = true;
    fixture.phase = "installed";
    return snapshot(false);
  }),
  providerInstallCancel: vi.fn(async () => {
    fixture.phase = "cancelled";
    return snapshot(false);
  }),
};
vi.mock("react-native-unistyles", () => ({ StyleSheet: { create: () => ({}) } }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => fixture.stored,
    setItem: async (_: string, value: string) => {
      fixture.stored = value;
    },
  },
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [{ serverId: "host" }, { serverId: "other" }],
  useHostRuntimeClient: () => client,
  useHostRuntimeIsConnected: () => fixture.connected,
}));
vi.mock("@/stores/navigation-active-workspace-store", () => ({
  useActiveWorkspaceSelection: () => ({ serverId: fixture.activeHost }),
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: { serverInfo: { permissions: fixture.owner ? ["daemon.manage"] : [] } },
        other: { serverInfo: { permissions: fixture.owner ? ["daemon.manage"] : [] } },
      },
    }),
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ refresh: fixture.refresh }),
}));
vi.mock("@/components/retained-panel", () => ({
  useRetainedPanelActive: () => fixture.panelActive,
}));
vi.mock("./update-progress", () => ({
  CliUpdateProgress: ({ label }: { label: string }) => (
    <div role="progressbar" aria-label={label} />
  ),
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: () => fixture.confirm() }));
vi.mock("@/components/sidebar-callout", () => ({
  SidebarCalloutDescriptionText: ({ children }: { children: React.ReactNode }) => (
    <span>{children}</span>
  ),
  SidebarCallout: ({
    title,
    description,
    actions,
    onDismiss,
  }: {
    title: string;
    description: React.ReactNode;
    actions: { label: string; onPress: () => void }[];
    onDismiss?: () => void;
  }) => (
    <aside>
      <p>{title}</p>
      <div>{description}</div>
      {actions.map((action) => (
        <button type="button" key={action.label} onClick={action.onPress}>
          {action.label}
        </button>
      ))}
      {onDismiss ? (
        <button type="button" onClick={onDismiss}>
          Dismiss
        </button>
      ) : null}
    </aside>
  ),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  fixture.connected = true;
  fixture.owner = true;
  fixture.updated = false;
  fixture.phase = null;
  fixture.sameVersion = false;
  fixture.panelActive = true;
  fixture.activeHost = "host";
  fixture.targetVersion = "0.154.0";
  fixture.confirm.mockReset().mockResolvedValue(true);
  fixture.calls = [];
  fixture.stored = null;
  fixture.refresh.mockClear();
  client.providerInstallStatus.mockClear();
  client.providerInstallStart.mockClear();
  client.providerInstallCancel.mockClear();
});

test("an older installed CLI offers explicit update and refreshes models only after verified completion", async () => {
  const view = render(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByText("Codex update available")).toBeTruthy());
  expect(view.getByText(/Installed 0.100.0; Amble supports v0.154.0/)).toBeTruthy();
  expect(fixture.refresh).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("Update now"));
  await waitFor(() => expect(fixture.calls).toContain("start:true"));
  await waitFor(() => expect(fixture.refresh).toHaveBeenCalledOnce());
  await waitFor(() => expect(view.getByText("Codex updated")).toBeTruthy());
  expect(view.getByText(/Verified v0.154.0/)).toBeTruthy();
  expect(view.queryByText(/Installed 0.100.0/)).toBeNull();
  expect(view.queryByText("Update now")).toBeNull();
  fireEvent.click(view.getByText("Dismiss"));
  expect(view.queryByText("Codex updated")).toBeNull();
});

test("dismissal is scoped to the target version and owner access gates checking", async () => {
  const view = render(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByText("Codex update available")).toBeTruthy());
  fireEvent.click(view.getByText("Dismiss"));
  expect(fixture.stored).toContain("host:codex:0.154.0");
  expect(view.queryByText("Codex update available")).toBeNull();
  fixture.owner = false;
  view.rerender(<SidebarCliUpdateNotice />);
  expect(view.queryByText("Codex update available")).toBeNull();
});

test("switching computers during update review cannot start the old host update", async () => {
  let release!: (value: boolean) => void;
  fixture.confirm.mockImplementationOnce(
    () =>
      new Promise<boolean>((resolve) => {
        release = resolve;
      }),
  );
  const view = render(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByText("Codex update available")).toBeTruthy());
  fireEvent.click(view.getByText("Update now"));
  fixture.activeHost = "other";
  view.rerender(<SidebarCliUpdateNotice />);
  release(true);
  await waitFor(() =>
    expect(fixture.calls.filter((call) => call === "start:true")).toHaveLength(0),
  );
});

test("a later target version refreshes models after a second verified update", async () => {
  const view = render(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByText("Codex update available")).toBeTruthy());
  fireEvent.click(view.getByText("Update now"));
  await waitFor(() => expect(fixture.refresh).toHaveBeenCalledTimes(1));
  fixture.connected = false;
  view.rerender(<SidebarCliUpdateNotice />);
  fixture.targetVersion = "0.155.0";
  fixture.updated = false;
  fixture.phase = null;
  fixture.connected = true;
  view.rerender(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByText(/Amble supports v0.155.0/)).toBeTruthy());
  fireEvent.click(view.getByText("Update now"));
  await waitFor(() => expect(fixture.refresh).toHaveBeenCalledTimes(2));
});

test("job-only responses retain progress through installation, activation and version verification", async () => {
  client.providerInstallStart.mockImplementationOnce(async () => {
    fixture.phase = "installing";
    return snapshot(false);
  });
  const view = render(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByText("Update now")).toBeTruthy());
  fireEvent.click(view.getByText("Update now"));
  await waitFor(() =>
    expect(view.getByRole("progressbar", { name: "Updating Codex" })).toBeTruthy(),
  );
  await waitFor(() => expect(view.getByText("Cancel")).toBeTruthy());
  expect(view.queryByText("Dismiss")).toBeNull();
  fixture.phase = "activating";
  await waitFor(() => expect(view.queryByText("Cancel")).toBeNull(), { timeout: 2500 });
  expect(view.getByRole("progressbar")).toBeTruthy();
  fixture.phase = "installed";
  fixture.updated = true;
  await waitFor(() => expect(view.getByText("Codex updated")).toBeTruthy(), { timeout: 3500 });
  expect(view.queryByRole("progressbar")).toBeNull();
  expect(view.getByText(/Verified v0.154.0/)).toBeTruthy();
  expect(fixture.refresh).toHaveBeenCalledOnce();
});

test("start acknowledgement has visible progress and duplicate clicks cannot start another update", async () => {
  let finish!: (value: ReturnType<typeof snapshot>) => void;
  client.providerInstallStart.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const view = render(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByText("Update now")).toBeTruthy());
  fireEvent.click(view.getByText("Update now"));
  fireEvent.click(view.getByText("Update now"));
  await waitFor(() => expect(view.getByText("Starting CLI update…")).toBeTruthy());
  expect(view.getByRole("progressbar")).toBeTruthy();
  expect(fixture.confirm).toHaveBeenCalledOnce();
  fixture.phase = "installing";
  await act(async () => finish(snapshot(false)));
  await waitFor(() => expect(view.getByText("Cancel")).toBeTruthy());
});

test("same-version dependency refresh explains the unchanged CLI version", async () => {
  fixture.sameVersion = true;
  const view = render(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByText(/The CLI version stays at v0.154.0/)).toBeTruthy());
  fireEvent.click(view.getByText("Update now"));
  await waitFor(() => expect(view.getByText("Codex updated")).toBeTruthy());
});

test("unchanged CLI after completion cannot be presented as a successful update", async () => {
  client.providerInstallStart.mockImplementationOnce(async () => {
    fixture.phase = "installed";
    return snapshot(false);
  });
  const view = render(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByText("Update now")).toBeTruthy());
  fireEvent.click(view.getByText("Update now"));
  await waitFor(() => expect(view.getByText(/Could not confirm Codex v0.154.0/)).toBeTruthy());
  expect(view.queryByText("Codex updated")).toBeNull();
  expect(view.queryByRole("progressbar")).toBeNull();
});

test("cancellation retains the update offer when its response omits version metadata", async () => {
  client.providerInstallStart.mockImplementationOnce(async () => {
    fixture.phase = "installing";
    return snapshot(false);
  });
  const view = render(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByText("Update now")).toBeTruthy());
  fireEvent.click(view.getByText("Update now"));
  await waitFor(() => expect(view.getByText("Cancel")).toBeTruthy());
  fireEvent.click(view.getByText("Cancel"));
  await waitFor(() => expect(view.getByText("Update now")).toBeTruthy());
  expect(client.providerInstallCancel).toHaveBeenCalledWith("codex");
  expect(view.queryByRole("progressbar")).toBeNull();
});

test("a stale inspection cannot restore the old version offer over a newer job", async () => {
  vi.useFakeTimers();
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(<SidebarCliUpdateNotice />);
  });
  expect(view.getByText("Update now")).toBeTruthy();
  let finish!: (value: ReturnType<typeof snapshot>) => void;
  client.providerInstallStatus.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
  });
  client.providerInstallStart.mockImplementationOnce(async () => {
    fixture.phase = "installing";
    return snapshot(false);
  });
  await act(async () => fireEvent.click(view.getByText("Update now")));
  expect(client.providerInstallStart).toHaveBeenCalledTimes(1);
  await act(async () => finish({ ...snapshot(true), job: null }));
  expect(view.getByRole("progressbar")).toBeTruthy();
  expect(view.getByText("Cancel")).toBeTruthy();
});

test("an active automatic job stays visible even if the version offer was dismissed", async () => {
  fixture.stored = JSON.stringify(["host:codex:0.154.0"]);
  fixture.phase = "installing";
  const view = render(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByRole("progressbar")).toBeTruthy());
  expect(view.queryByText("Dismiss")).toBeNull();
});

test("a lost start acknowledgement recovers the active job without starting another update", async () => {
  client.providerInstallStart.mockImplementationOnce(async () => {
    fixture.phase = "installing";
    throw new Error("connection lost");
  });
  const view = render(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByText("Update now")).toBeTruthy());
  fireEvent.click(view.getByText("Update now"));
  await waitFor(() => expect(view.getByText("Cancel")).toBeTruthy());
  expect(view.getByRole("progressbar")).toBeTruthy();
  expect(client.providerInstallStart).toHaveBeenCalledOnce();
  expect(fixture.calls.at(-1)).toBe("status:true");
});

test("host verification failure stays visible and offers retry", async () => {
  client.providerInstallStart.mockImplementationOnce(async () => {
    fixture.phase = "error";
    return snapshot(false);
  });
  const view = render(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByText("Update now")).toBeTruthy());
  fireEvent.click(view.getByText("Update now"));
  await waitFor(() =>
    expect(
      view.getByText("The installed version did not match. Try the update again."),
    ).toBeTruthy(),
  );
  expect(view.getByText("Update now")).toBeTruthy();
  expect(view.queryByRole("progressbar")).toBeNull();
  expect(view.queryByText(/PROVIDER_INSTALL_VERSION_CHECK/)).toBeNull();
});

test("late status from the previous computer cannot replace the selected computer", async () => {
  let finish!: (value: ReturnType<typeof snapshot>) => void;
  client.providerInstallStatus.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const view = render(<SidebarCliUpdateNotice />);
  fixture.activeHost = "other";
  fixture.targetVersion = "0.155.0";
  view.rerender(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByText(/Amble supports v0.155.0/)).toBeTruthy());
  await act(async () =>
    finish({
      recipes: [
        {
          id: "codex",
          label: "Old computer",
          version: "0.154.0",
          installedVersion: "0.100.0",
          source: "system",
          updateAvailable: true,
        },
      ],
      job: null,
    }),
  );
  expect(view.queryByText(/Old computer/)).toBeNull();
  expect(view.getByText(/Amble supports v0.155.0/)).toBeTruthy();
});

test("permission revocation retires a pending start result", async () => {
  let finish!: (value: ReturnType<typeof snapshot>) => void;
  client.providerInstallStart.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const view = render(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByText("Update now")).toBeTruthy());
  fireEvent.click(view.getByText("Update now"));
  await waitFor(() => expect(view.getByRole("progressbar")).toBeTruthy());
  fixture.owner = false;
  view.rerender(<SidebarCliUpdateNotice />);
  fixture.phase = "installed";
  fixture.updated = true;
  await act(async () => finish(snapshot(false)));
  expect(view.queryByRole("progressbar")).toBeNull();
  expect(view.queryByText("Codex updated")).toBeNull();
  expect(fixture.refresh).not.toHaveBeenCalled();
});

test("model refresh failure remains visible after the installed version is checked", async () => {
  fixture.refresh.mockRejectedValueOnce(new Error("models unavailable"));
  const view = render(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByText("Update now")).toBeTruthy());
  fireEvent.click(view.getByText("Update now"));
  await waitFor(() => expect(view.getByText("Codex updated")).toBeTruthy());
  // The refresh rejects after the card shows "updated", so its message arrives a render later.
  await waitFor(() =>
    expect(
      view.getByText("The CLI updated, but models could not refresh. Open AI & Agents to retry."),
    ).toBeTruthy(),
  );
});

test("cancelling a download names the pending action", async () => {
  fixture.phase = "installing";
  let finish!: (value: ReturnType<typeof snapshot>) => void;
  client.providerInstallCancel.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const view = render(<SidebarCliUpdateNotice />);
  await waitFor(() => expect(view.getByText("Cancel")).toBeTruthy());
  fireEvent.click(view.getByText("Cancel"));
  await waitFor(() => expect(view.getByText("Cancelling CLI update…")).toBeTruthy());
  fixture.phase = "cancelled";
  await act(async () => finish(snapshot(false)));
  await waitFor(() => expect(view.getByText("Update now")).toBeTruthy());
});

test("a completed CLI card yields to a subsequent OpenCode update", async () => {
  vi.useFakeTimers();
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(<SidebarCliUpdateNotice />);
  });
  await act(async () => fireEvent.click(view.getByText("Update now")));
  expect(view.getByText("Codex updated")).toBeTruthy();
  client.providerInstallStatus.mockResolvedValueOnce({
    recipes: [
      ...snapshot(true).recipes,
      {
        id: "opencode",
        label: "OpenCode",
        version: "1.18.30",
        installedVersion: "1.18.29",
        source: "managed",
        updateAvailable: true,
      },
    ],
    job: {
      providerId: "opencode",
      serverId: "host",
      phase: "installing",
      message: "Installing OpenCode…",
      code: null,
    },
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
  });
  expect(view.getByRole("progressbar", { name: "Updating OpenCode" })).toBeTruthy();
  expect(view.getByText("Installing OpenCode…")).toBeTruthy();
  expect(view.queryByText("Codex updated")).toBeNull();
});
