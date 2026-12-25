/** @vitest-environment jsdom */
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useProviderInstallation } from "./use-installation";
import type { ProviderInstallSnapshot } from "@/desktop/host";
const fixture = vi.hoisted(() => {
  const status = vi.fn(),
    start = vi.fn(),
    cancel = vi.fn();
  return {
    request: vi.fn(),
    local: "host",
    distribution: "direct" as "direct" | "mac-app-store-host",
    remoteFeature: false,
    consentFeature: false,
    status,
    start,
    cancel,
    consent: vi.fn(),
    client: {
      providerInstallStatus: status,
      providerInstallStart: start,
      providerInstallCancel: cancel,
      providerInstallConsent: (...args: unknown[]) => fixture.consent(...args),
    },
  };
});
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({ providerInstallation: fixture.request }),
}));
vi.mock("@/desktop/electron/host", () => ({
  getElectronHost: () => ({ distribution: fixture.distribution }),
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({ useLocalDaemonServerId: () => fixture.local }));
vi.mock("@/runtime/host-features", () => ({
  useHostFeature: (_serverId: string, name: string) =>
    name === "providerInstallConsent" ? fixture.consentFeature : fixture.remoteFeature,
}));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeClient: () => fixture.client }));
const empty: ProviderInstallSnapshot = {
  recipes: [{ id: "claude", label: "Claude", version: "1.0.0" }],
  job: null,
};
beforeEach(() => {
  fixture.local = "host";
  fixture.distribution = "direct";
  fixture.remoteFeature = false;
  fixture.consentFeature = false;
  fixture.consent.mockReset().mockResolvedValue(empty);
  fixture.request.mockReset().mockResolvedValue(empty);
  fixture.status.mockReset().mockResolvedValue(empty);
  fixture.start.mockReset().mockResolvedValue(empty);
  fixture.cancel.mockReset().mockResolvedValue(empty);
});

test("store local installer cannot fall back to the RPC even if a stale capability is true", async () => {
  fixture.distribution = "mac-app-store-host";
  fixture.remoteFeature = true;
  const { result } = renderHook(() => useProviderInstallation("host", "claude", async () => {}));
  await act(async () => result.current.install());
  expect(result.current.canInstall).toBe(false);
  expect(result.current.unavailableInStore).toBe(true);
  expect(fixture.request).not.toHaveBeenCalled();
  expect(fixture.status).not.toHaveBeenCalled();
  expect(fixture.start).not.toHaveBeenCalled();
});

test("a store client retains a remote computer's advertised provider installation", async () => {
  fixture.distribution = "mac-app-store-host";
  fixture.remoteFeature = true;
  const { result } = renderHook(() => useProviderInstallation("remote", "claude", async () => {}));
  await waitFor(() => expect(result.current.canInstall).toBe(true));
  await act(async () => result.current.install());
  expect(fixture.start).toHaveBeenCalledWith("claude");
  expect(fixture.request).not.toHaveBeenCalled();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test.each(["local", "remote"])(
  "%s installation retains the host's specific failure and recovery",
  async (transport) => {
    fixture.remoteFeature = transport === "remote";
    const host = transport === "remote" ? "remote" : "host";
    const failed = {
      ...empty,
      job: {
        providerId: "claude" as const,
        serverId: host,
        phase: "error" as const,
        code: "PROVIDER_INSTALL_DISK_FULL",
        message: "The host ran out of storage. Free disk space, then try again.",
      },
    };
    fixture.request.mockResolvedValue(failed);
    fixture.status.mockResolvedValue(failed);
    const installed = vi.fn(async () => {});
    const { result } = renderHook(() => useProviderInstallation(host, "claude", installed));
    await waitFor(() => expect(result.current.error).toContain("Free disk space"));
    expect(result.current.error).toBe(failed.job.message);
    expect(result.current.error).not.toContain("PROVIDER_INSTALL_");
    expect(result.current.error).not.toContain("Check your connection");
    expect(installed).not.toHaveBeenCalled();
  },
);

test.each(["local", "remote"])(
  "%s busy rejection is distinct from an unknown start result",
  async (transport) => {
    fixture.remoteFeature = transport === "remote";
    const host = transport === "remote" ? "remote" : "host";
    const { result } = renderHook(() => useProviderInstallation(host, "claude", async () => {}));
    await waitFor(() => expect(result.current.canInstall).toBe(true));
    fixture.request.mockRejectedValue(
      new Error(
        "Error invoking remote method 'amble:provider-install': Error: PROVIDER_INSTALL_BUSY",
      ),
    );
    fixture.start.mockRejectedValue(
      Object.assign(new Error("private response"), { code: "PROVIDER_INSTALL_BUSY" }),
    );
    await act(async () => result.current.install());
    expect(result.current.error).toContain("Another provider installation");
    expect(result.current.error).not.toContain("PROVIDER_INSTALL_");
    expect(result.current.error).not.toContain("private response");
  },
);

test("an unknown start failure never assumes the installer is busy or leaks its error", async () => {
  const { result } = renderHook(() => useProviderInstallation("host", "claude", async () => {}));
  await waitFor(() => expect(result.current.canInstall).toBe(true));
  fixture.request.mockRejectedValue(new Error("private credential/path"));
  await act(async () => result.current.install());
  expect(result.current.error).toContain("could not confirm whether installation started");
  expect(result.current.error).not.toContain("PROVIDER_INSTALL_");
  expect(result.current.error).not.toMatch(/private|credential|Another provider installation/);
});

test("a recovered status read clears its transport error", async () => {
  fixture.request.mockRejectedValueOnce(new Error("private transport"));
  const { result } = renderHook(() => useProviderInstallation("host", "claude", async () => {}));
  await waitFor(() => expect(result.current.error).toContain("could not read installation status"));
  expect(result.current.error).not.toContain("PROVIDER_INSTALL_");
  await act(async () => window.dispatchEvent(new Event("focus")));
  await waitFor(() => expect(result.current.canInstall).toBe(true));
  expect(result.current.error).toBe("");
});

test("a successful explicit recheck can acknowledge a failed job without installing, and a new attempt restores errors", async () => {
  const failure = {
    ...empty,
    job: {
      providerId: "claude" as const,
      serverId: "host",
      phase: "error" as const,
      code: "PROVIDER_INSTALL_DISK_FULL",
      message: "Free disk space, then try again.",
    },
  };
  fixture.request.mockResolvedValue(failure);
  const { result } = renderHook(() => useProviderInstallation("host", "claude", async () => {}));
  await waitFor(() => expect(result.current.error).toBe(failure.job.message));
  await act(async () => result.current.dismissError(failure.job.message));
  expect(result.current.error).toBe("");
  expect(result.current.retryAvailable).toBe(true);
  expect(fixture.request).not.toHaveBeenCalledWith(expect.objectContaining({ action: "install" }));
  await act(async () => result.current.install());
  expect(result.current.error).toBe(failure.job.message);
  expect(result.current.retryAvailable).toBe(false);
});

test("acknowledging an unconfirmed start permits a fresh explicit attempt without a prior job", async () => {
  const { result } = renderHook(() => useProviderInstallation("host", "claude", async () => {}));
  await waitFor(() => expect(result.current.canInstall).toBe(true));
  fixture.request.mockRejectedValueOnce(new Error("private transport details"));
  await act(async () => result.current.install());
  await act(async () => result.current.dismissError(result.current.error));
  expect(result.current.error).toBe("");
  expect(result.current.retryAvailable).toBe(true);
  expect(
    fixture.request.mock.calls.filter(([request]) => request.action === "install"),
  ).toHaveLength(1);
});

test("another provider's active job cannot clear this provider's request failure", async () => {
  const { result } = renderHook(() => useProviderInstallation("host", "claude", async () => {}));
  await waitFor(() => expect(result.current.canInstall).toBe(true));
  fixture.request.mockRejectedValueOnce(new Error("PROVIDER_INSTALL_BUSY"));
  await act(async () => result.current.install());
  fixture.request.mockResolvedValue({
    ...empty,
    job: {
      providerId: "codex",
      serverId: "host",
      phase: "installing",
      code: null,
      message: "Installing Codex",
    },
  });
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(result.current.error).toContain("Another provider installation");
  expect(result.current.error).not.toContain("PROVIDER_INSTALL_");
  expect(result.current.installing).toBe(false);
});
test("a status read from before Install cannot hide the active job or stop completion polling", async () => {
  vi.useFakeTimers();
  let finish!: (value: ProviderInstallSnapshot) => void;
  fixture.request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const working: ProviderInstallSnapshot = {
    ...empty,
    job: {
      providerId: "claude",
      serverId: "host",
      phase: "installing",
      message: "Working",
      code: null,
    },
  };
  fixture.request.mockResolvedValue(working);
  const installed = vi.fn(async () => {});
  const { result } = renderHook(() => useProviderInstallation("host", "claude", installed));
  await act(async () => result.current.install());
  await act(async () => finish(empty));
  expect(result.current.installing).toBe(true);
  expect(result.current.message).toBe("Working");
  fixture.request.mockResolvedValue({
    ...working,
    job: { ...working.job!, phase: "installed", message: "Ready" },
  });
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(installed).toHaveBeenCalledTimes(1);
});

test("an old completion status cannot override cancellation or resume setup", async () => {
  vi.useFakeTimers();
  let finish!: (value: ProviderInstallSnapshot) => void;
  fixture.request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  fixture.request.mockResolvedValue({
    ...empty,
    job: {
      providerId: "claude",
      serverId: "host",
      phase: "cancelled",
      message: "Cancelled",
      code: null,
    },
  });
  const installed = vi.fn(async () => {});
  const { result } = renderHook(() => useProviderInstallation("host", "claude", installed));
  await act(async () => result.current.cancel());
  await act(async () =>
    finish({
      ...empty,
      job: {
        providerId: "claude",
        serverId: "host",
        phase: "installed",
        message: "Ready",
        code: null,
      },
    }),
  );
  expect(result.current.message).toBe("Cancelled");
  expect(installed).not.toHaveBeenCalled();
  const calls = fixture.request.mock.calls.length;
  await act(async () => vi.advanceTimersByTimeAsync(3000));
  expect(fixture.request).toHaveBeenCalledTimes(calls);
});
test("idle polling stops, active progress continues without cancelling, and completion stops polling", async () => {
  vi.useFakeTimers();
  let state = empty;
  fixture.request.mockImplementation(async () => structuredClone(state));
  const installed = vi.fn(async () => {});
  const { result, unmount } = renderHook(() =>
    useProviderInstallation("host", "claude", installed),
  );
  await act(async () => {});
  await act(async () => vi.advanceTimersByTimeAsync(4000));
  expect(fixture.request).toHaveBeenCalledTimes(1);
  state = {
    ...empty,
    job: {
      providerId: "claude",
      serverId: "host",
      phase: "installing",
      message: "Downloading",
      code: null,
    },
  };
  await act(async () => result.current.install());
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(result.current.message).toBe("Downloading");
  state = { ...state, job: { ...state.job!, phase: "activating", message: "Activating" } };
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(result.current.activating).toBe(true);
  expect(fixture.request).not.toHaveBeenCalledWith(expect.objectContaining({ action: "cancel" }));
  state = { ...state, job: { ...state.job!, phase: "installed", message: "Ready" } };
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(installed).toHaveBeenCalledTimes(1);
  const calls = fixture.request.mock.calls.length;
  await act(async () => vi.advanceTimersByTimeAsync(4000));
  expect(fixture.request).toHaveBeenCalledTimes(calls);
  unmount();
  expect(fixture.request).toHaveBeenLastCalledWith({
    action: "cancel",
    providerId: "claude",
    serverId: "host",
  });
});
test("status waits for pending mutations and a delayed Install response cannot undo Cancel", async () => {
  vi.useFakeTimers();
  const { result } = renderHook(() => useProviderInstallation("host", "claude", async () => {}));
  await act(async () => {});
  let finish!: (value: ProviderInstallSnapshot) => void;
  fixture.request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  let installing!: Promise<void>;
  act(() => {
    installing = result.current.install();
  });
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  expect(fixture.request).toHaveBeenCalledTimes(2);
  fixture.request.mockResolvedValue({
    ...empty,
    job: {
      providerId: "claude",
      serverId: "host",
      phase: "cancelled",
      message: "Cancelled",
      code: null,
    },
  });
  await act(async () => result.current.cancel());
  await act(async () => {
    finish({
      ...empty,
      job: {
        providerId: "claude",
        serverId: "host",
        phase: "installing",
        message: "Old install",
        code: null,
      },
    });
    await installing;
  });
  expect(result.current.message).toBe("Cancelled");
  await act(async () => vi.advanceTimersByTimeAsync(3000));
  expect(fixture.request).toHaveBeenCalledTimes(3);
});

test("failed initial status and unknown install results retain status recovery", async () => {
  vi.useFakeTimers();
  fixture.request.mockRejectedValueOnce(new Error("temporarily unavailable"));
  const { result } = renderHook(() => useProviderInstallation("host", "claude", async () => {}));
  await act(async () => {});
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(result.current.canInstall).toBe(true);
  fixture.request.mockRejectedValueOnce(new Error("lost install response"));
  await act(async () => result.current.install());
  const calls = fixture.request.mock.calls.length;
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(fixture.request).toHaveBeenCalledTimes(calls + 1);
  await act(async () => vi.advanceTimersByTimeAsync(3000));
  expect(fixture.request).toHaveBeenCalledTimes(calls + 1);
});
test("only explicit consent starts installation and completion automatically resumes setup once", async () => {
  const installed = vi.fn(async () => {});
  const { result } = renderHook(() => useProviderInstallation("host", "claude", installed));
  await waitFor(() => expect(result.current.canInstall).toBe(true));
  expect(fixture.request).toHaveBeenCalledWith({ action: "status" });
  expect(fixture.request).not.toHaveBeenCalledWith(expect.objectContaining({ action: "install" }));
  fixture.request.mockResolvedValue({
    ...empty,
    job: {
      providerId: "claude",
      serverId: "host",
      phase: "installed",
      message: "Installed",
      code: null,
    },
  });
  await act(async () => result.current.install());
  expect(fixture.request).toHaveBeenCalledWith({
    action: "install",
    providerId: "claude",
    serverId: "host",
    consentCapable: true,
  });
  await waitFor(() => expect(installed).toHaveBeenCalledTimes(1));
});
test("remote host setup cannot install locally or cancel another provider", async () => {
  const { result, unmount } = renderHook(() =>
    useProviderInstallation("remote", "claude", async () => {}),
  );
  await act(async () => result.current.install());
  expect(result.current.canInstall).toBe(false);
  unmount();
  expect(fixture.request).not.toHaveBeenCalled();
});
test("advertised remote host installs through its own RPC and never invokes desktop IPC", async () => {
  fixture.remoteFeature = true;
  const installed = vi.fn(async () => {});
  const { result, unmount } = renderHook(() =>
    useProviderInstallation("remote", "claude", installed),
  );
  await waitFor(() => expect(result.current.canInstall).toBe(true));
  expect(fixture.status).toHaveBeenCalled();
  await act(async () => result.current.install());
  expect(fixture.start).toHaveBeenCalledWith("claude");
  expect(fixture.request).not.toHaveBeenCalled();
  unmount();
  expect(fixture.cancel).toHaveBeenCalledWith("claude");
});
test("closing cancels the exact installation and late status cannot advance another host", async () => {
  let finish!: (value: ProviderInstallSnapshot) => void;
  fixture.request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const installed = vi.fn(async () => {});
  const { rerender } = renderHook(
    ({ host }) => useProviderInstallation(host, "claude", installed),
    { initialProps: { host: "host" } },
  );
  rerender({ host: "remote" });
  await act(async () =>
    finish({
      ...empty,
      job: {
        providerId: "claude",
        serverId: "host",
        phase: "installed",
        message: "Installed",
        code: null,
      },
    }),
  );
  expect(installed).not.toHaveBeenCalled();
  expect(fixture.request).toHaveBeenCalledWith({
    action: "cancel",
    providerId: "claude",
    serverId: "host",
  });
});

test.each(
  (["local", "remote"] as const).flatMap((transport) =>
    (["install", "cancel"] as const).flatMap((action) =>
      (["idle", "other-provider"] as const).map((status) => ({ transport, action, status })),
    ),
  ),
)(
  "$transport $action uncertainty survives a failed status poll and $status recovery",
  async ({ transport, action, status }) => {
    vi.useFakeTimers();
    fixture.remoteFeature = transport === "remote";
    const host = transport === "remote" ? "remote" : "host";
    const statusRequest = transport === "remote" ? fixture.status : fixture.request;
    let mutationRequest = fixture.request;
    if (transport === "remote") {
      mutationRequest = action === "install" ? fixture.start : fixture.cancel;
    }
    const { result } = renderHook(() => useProviderInstallation(host, "claude", async () => {}));
    await act(async () => {});
    expect(result.current.canInstall).toBe(true);
    mutationRequest.mockRejectedValueOnce(new Error("private lost mutation response"));
    await act(async () => result.current[action]());
    const warning = result.current.error;
    expect(warning).toContain(
      action === "install"
        ? "could not confirm whether installation started"
        : "could not confirm cancellation",
    );
    expect(warning).not.toContain("private");

    statusRequest.mockRejectedValueOnce(new Error("private failed status response"));
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(result.current.error).toBe(warning);
    statusRequest.mockResolvedValue(
      status === "idle"
        ? empty
        : {
            ...empty,
            job: {
              serverId: host,
              providerId: "codex",
              phase: "installing",
              message: "Installing Codex",
              code: null,
            },
          },
    );
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(result.current.error).toBe(warning);
    expect(result.current.installing).toBe(false);

    statusRequest.mockResolvedValue({
      ...empty,
      job: {
        serverId: host,
        providerId: "claude",
        phase: "installing",
        message: "Installing Claude",
        code: null,
      },
    });
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(result.current.error).toBe("");
    expect(result.current.installing).toBe(true);
  },
);

test("a local install asks the desktop bridge for the consent flow and can answer it", async () => {
  const { result } = renderHook(() => useProviderInstallation("host", "claude", async () => {}));
  await waitFor(() => expect(result.current.canInstall).toBe(true));
  await act(async () => result.current.install());
  expect(fixture.request).toHaveBeenCalledWith({
    action: "install",
    providerId: "claude",
    serverId: "host",
    consentCapable: true,
  });
  await act(async () => result.current.respondToConsent("deny"));
  expect(fixture.request).toHaveBeenLastCalledWith({
    action: "consent",
    providerId: "claude",
    serverId: "host",
    decision: "deny",
  });
});

test("a remote host that advertises the consent flow gets the flag and the answer", async () => {
  fixture.remoteFeature = true;
  fixture.consentFeature = true;
  const { result } = renderHook(() => useProviderInstallation("remote", "claude", async () => {}));
  await waitFor(() => expect(result.current.canInstall).toBe(true));
  await act(async () => result.current.install());
  expect(fixture.start).toHaveBeenCalledWith("claude", false, { consentCapable: true });
  await act(async () => result.current.respondToConsent("allow"));
  expect(fixture.consent).toHaveBeenCalledWith("claude", "allow");
});

test("an older remote host never receives the consent flag or a consent request", async () => {
  fixture.remoteFeature = true;
  fixture.consentFeature = false;
  const { result } = renderHook(() => useProviderInstallation("remote", "claude", async () => {}));
  await waitFor(() => expect(result.current.canInstall).toBe(true));
  await act(async () => result.current.install());
  expect(fixture.start).toHaveBeenCalledWith("claude");
  await act(async () => result.current.respondToConsent("allow"));
  expect(fixture.consent).not.toHaveBeenCalled();
  // The steps keep the original six rows for that host.
  expect(result.current.steps).toBeNull();
});

test("a pending host question is exposed with its job and the runtime that was found", async () => {
  const waiting = {
    ...empty,
    job: {
      providerId: "claude" as const,
      serverId: "host",
      phase: "installing" as const,
      code: null,
      message: "Waiting for your OK to install Node.js and npm.",
      runtime: { source: "missing" as const },
      consent: { kind: "node-install" as const, secondsLeft: 540 },
    },
  };
  fixture.request.mockResolvedValue(waiting);
  const { result } = renderHook(() => useProviderInstallation("host", "claude", async () => {}));
  await waitFor(() => expect(result.current.consent).toEqual({ secondsLeft: 540 }));
  expect(result.current.runtime).toEqual({ source: "missing" });
  expect(result.current.installing).toBe(true);
  expect(result.current.steps?.map((step) => `${step.id}:${step.state}`)).toContain(
    "consent:waiting",
  );
});
