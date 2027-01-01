/** @vitest-environment jsdom */
import React from "react";
import { act, render, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { beforeEach, afterEach, expect, test, vi } from "vitest";
import { ConnectAiSheet, ProviderSetupSheet } from "./index";
import { getAcpProviderCatalog } from "@/hooks/use-acp-provider-catalog";
const state = vi.hoisted(() => ({
  client: {
    setupProvider: vi.fn(),
    restartServer: vi.fn(),
    getDaemonStatus: vi.fn(),
    getLastServerInfoMessage: vi.fn(),
  },
  refresh: vi.fn(),
  push: vi.fn(),
  permissions: ["daemon.manage"],
  open: vi.fn(),
  installed: undefined as (() => Promise<void>) | undefined,
  installationProvider: "",
  installation: {
    unavailableInStore: false,
    canInstall: true,
    installing: false,
    activating: false,
    message: "",
    error: "",
    retryAvailable: false,
    dismissError: vi.fn(),
    install: vi.fn(),
    cancel: vi.fn(),
  },
  entries: [] as Array<{
    provider: string;
    enabled?: boolean;
    label?: string;
    cliAccountSource?: "codex" | "claude";
    directKeySource?: string;
    notInstalled?: boolean;
    managed?: boolean;
    error?: string;
    status: string;
    models: { id: string; label?: string; aliases?: string[] }[];
  }>,
}));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeClient: () => state.client }));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ entries: state.entries, refresh: state.refresh }),
}));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: state.open }));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({ sessions: { host: { serverInfo: { permissions: state.permissions } } } }),
}));
vi.mock("./use-installation", () => ({
  useProviderInstallation: (
    _serverId: string,
    provider: string,
    installed: () => Promise<void>,
  ) => {
    state.installed = installed;
    state.installationProvider = provider;
    return state.installation;
  },
}));
// The optional guide has its own focused tests; this suite exercises provider setup RPCs.
vi.mock("./local-model-guide", () => ({
  useLocalModels: () => ({ open: () => {}, sheets: null }),
}));
vi.mock("./installation-help", () => ({
  InstallationHelp: ({ onPress }: { onPress: () => void }) => (
    <button type="button" aria-label="Installation instructions" onClick={onPress}>
      ?
    </button>
  ),
}));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  withUnistyles: () => () => null,
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    children,
    visible = true,
    onClose,
    header,
  }: {
    children: React.ReactNode;
    visible?: boolean;
    onClose: () => void;
    header?: { actions?: React.ReactNode };
  }) =>
    visible ? (
      <div>
        <button type="button" aria-label="Close" onClick={onClose} />
        {header?.actions}
        {children}
      </div>
    ) : null,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
    accessibilityLabel,
  }: {
    children: React.ReactNode;
    onPress: () => void;
    disabled: boolean;
    accessibilityLabel?: string;
  }) => (
    <button type="button" onClick={onPress} disabled={disabled} aria-label={accessibilityLabel}>
      {children}
    </button>
  ),
}));
const ready = {
  installed: true,
  auth: "authenticated",
  canLogin: true,
  login: "idle",
  instructions: "Account connected.",
};
beforeEach(() => {
  state.permissions = ["daemon.manage"];
  state.push.mockClear();
  vi.stubGlobal("React", React);
  state.client.setupProvider.mockReset().mockResolvedValue(ready);
  state.client.restartServer.mockReset().mockResolvedValue({});
  state.client.getLastServerInfoMessage
    .mockReset()
    .mockReturnValue({ serverId: "host", version: "1.0.0" });
  state.client.getDaemonStatus.mockReset().mockImplementation(async () => ({
    pid: state.client.restartServer.mock.calls.length ? 11 : 10,
    serverId: "host",
    version: "1.0.0",
  }));
  state.refresh.mockReset().mockResolvedValue(undefined);
  state.installation.canInstall = true;
  state.installation.unavailableInStore = false;
  state.installation.installing = false;
  state.installation.error = "";
  state.installation.retryAvailable = false;
  state.installation.dismissError.mockReset().mockImplementation(() => {
    state.installation.error = "";
    state.installation.retryAvailable = true;
  });
  state.installation.install.mockReset();
  state.installation.cancel.mockReset();
  state.open.mockReset().mockResolvedValue(undefined);
  state.entries = [{ provider: "codex", status: "ready", models: [{ id: "model" }] }];
});

test.each(["ready", "unavailable", "error"])(
  "Connect AI leaves native accounts in provider settings when their catalog is %s",
  (status) => {
    state.entries = [
      {
        provider: "codex",
        label: "Codex",
        enabled: true,
        status,
        models: [{ id: "model" }],
      },
      { provider: "claude", label: "Claude", enabled: true, status, models: [{ id: "model" }] },
    ];
    const connect = vi.fn();
    const close = vi.fn();
    const view = render(
      <>
        <textarea defaultValue="A habit tracker" aria-label="Idea" />
        <ConnectAiSheet visible onClose={close}>
          <button type="button" onClick={connect}>
            Connect a provider
          </button>
        </ConnectAiSheet>
      </>,
    );
    expect(state.client.setupProvider).not.toHaveBeenCalled();
    expect(view.queryByText("Choose an AI to help with your app.")).toBeNull();
    expect(view.queryByRole("button", { name: /^(codex|claude)$/i })).toBeNull();
    fireEvent.click(view.getByRole("button", { name: "Connect a provider" }));
    expect(connect).toHaveBeenCalledOnce();
    fireEvent.click(view.getByRole("button", { name: "Close" }));
    expect(close).toHaveBeenCalledOnce();
    expect(state.client.setupProvider).not.toHaveBeenCalled();
    expect((view.getByLabelText("Idea") as HTMLTextAreaElement).value).toBe("A habit tracker");
  },
);

test.each(["unavailable", "error"])(
  "Connect AI offers provider navigation without starting native setup when management is denied (%s)",
  (status) => {
    state.permissions = [];
    state.entries = [
      { provider: "codex", label: "Codex", enabled: true, status, models: [{ id: "cached" }] },
    ];
    const view = render(
      <ConnectAiSheet visible onClose={vi.fn()}>
        <span>Connect a provider</span>
      </ConnectAiSheet>,
    );
    expect(view.queryByRole("button", { name: "Codex" })).toBeNull();
    expect(state.client.setupProvider).not.toHaveBeenCalled();
  },
);

test("Connect AI visibility is controlled without starting a provider check", () => {
  const element = (visible: boolean) => (
    <ConnectAiSheet visible={visible} onClose={vi.fn()}>
      <span>Connect a provider</span>
    </ConnectAiSheet>
  );
  const view = render(element(false));
  expect(view.queryByText("Connect a provider")).toBeNull();
  view.rerender(element(true));
  expect(view.getByText("Connect a provider")).toBeTruthy();
  view.rerender(element(false));
  expect(view.queryByText("Connect a provider")).toBeNull();
  expect(state.client.setupProvider).not.toHaveBeenCalled();
  expect(state.refresh).not.toHaveBeenCalled();
});

afterEach(cleanup);
const close = () => {};
const show = () => render(<ProviderSetupSheet serverId="host" provider="codex" onClose={close} />);

test.each([
  { cliAccountSource: "codex" as const, expected: "codex" },
  { cliAccountSource: "claude" as const, expected: "claude" },
  { directKeySource: "codex", expected: "codex" },
  { directKeySource: "deepseek", expected: "pi" },
  { directKeySource: "opencode-zen", expected: "opencode" },
])("named connection resolves its tool from $expected metadata", async (source) => {
  state.entries = [
    { provider: "opaque-profile", label: "Tedt", status: "disabled", models: [], ...source },
  ];
  state.client.setupProvider.mockResolvedValue({
    ...ready,
    installed: false,
    auth: "unknown",
    canLogin: false,
  });
  const view = render(
    <ProviderSetupSheet serverId="host" provider="opaque-profile" onClose={close} />,
  );
  await view.findByText("Install and continue");
  expect(state.installationProvider).toBe(source.expected);
  expect(state.client.setupProvider).toHaveBeenCalledWith("opaque-profile", "check");
  expect(state.installation.install).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("Install and continue"));
  expect(state.installation.install).toHaveBeenCalledTimes(1);
});

test("an authenticated inactive account activates before its first catalog refresh", async () => {
  state.entries = [{ provider: "account", status: "disabled", models: [] }];
  const steps: string[] = [];
  const onAuthenticated = vi.fn(async () => {
    steps.push("activate");
    state.entries = [{ provider: "account", status: "ready", models: [{ id: "model" }] }];
  });
  state.refresh.mockImplementation(async () => {
    steps.push("refresh");
  });
  const onReady = vi.fn(async () => {});
  const onClose = vi.fn();
  const view = render(
    <ProviderSetupSheet
      serverId="host"
      provider="account"
      onClose={onClose}
      onAuthenticated={onAuthenticated}
      onReady={onReady}
    />,
  );
  await waitFor(() => expect(steps).toEqual(["activate", "refresh"]));
  await waitFor(() => expect(view.getByText("Done")).toBeDefined());
  fireEvent.click(view.getByText("Done"));
  await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
  expect(onClose).toHaveBeenCalledTimes(1);
});
test("activation failure keeps the native setup open and does not claim catalog readiness", async () => {
  const onAuthenticated = vi.fn(async () => {
    throw new Error("private account path");
  });
  const view = render(
    <ProviderSetupSheet
      serverId="host"
      provider="account"
      onClose={close}
      onAuthenticated={onAuthenticated}
    />,
  );
  await waitFor(() => expect(view.getByText(/PROVIDER_SETUP_FAILED/)).toBeDefined());
  expect(state.refresh).not.toHaveBeenCalled();
  expect(view.queryByText(/private account path/)).toBeNull();
});
test("missing providers ask for installation and do nothing until consent", async () => {
  state.client.setupProvider.mockResolvedValue({
    ...ready,
    installed: false,
    auth: "unknown",
    canLogin: false,
    installUrl: "https://example.com/install",
  });
  const view = show();
  await view.findByText("Install codex?");
  expect(state.installation.install).not.toHaveBeenCalled();
  expect(view.queryByText("2. Connect your account")).toBeNull();
  fireEvent.click(view.getByText("Install and continue"));
  expect(state.installation.install).toHaveBeenCalledTimes(1);
  expect(state.open).not.toHaveBeenCalled();
  expect(state.refresh).not.toHaveBeenCalled();
  expect(state.client.setupProvider).toHaveBeenCalledWith("codex", "check");
});

test("a missing store provider has truthful availability without installer or install-help actions", async () => {
  state.installation.unavailableInStore = true;
  state.installation.canInstall = false;
  state.client.setupProvider.mockResolvedValue({
    ...ready,
    installed: false,
    auth: "unknown",
    canLogin: false,
    installUrl: "https://example.com/install",
  });
  const view = show();
  await view.findByText("Provider installation is unavailable in the Mac App Store edition.");
  expect(view.queryByText("Install and continue")).toBeNull();
  expect(view.queryByText("Open installation instructions")).toBeNull();
  expect(view.queryByRole("button", { name: "Installation instructions" })).toBeNull();
  expect(state.installation.install).not.toHaveBeenCalled();
  expect(state.open).not.toHaveBeenCalled();
});

test.each([true, false])(
  "failed installation has only Check again; fresh installed=%s determines the next step",
  async (installed) => {
    const missing = {
      ...ready,
      installed: false,
      auth: "unknown",
      canLogin: false,
      installUrl: "https://opencode.ai/docs/cli/",
    };
    state.installation.error = "The host ran out of storage. Free disk space, then try again.";
    state.client.setupProvider.mockResolvedValue(missing);
    const view = show();
    await view.findByText("Check again");
    expect(view.queryByText("Install and continue")).toBeNull();
    expect(view.queryByText("Open installation instructions")).toBeNull();
    fireEvent.click(view.getByRole("button", { name: "Installation instructions" }));
    await waitFor(() => expect(state.open).toHaveBeenCalledWith(missing.installUrl));
    expect(state.installation.dismissError).not.toHaveBeenCalled();
    state.client.setupProvider.mockResolvedValue(installed ? ready : missing);
    fireEvent.click(view.getByText("Check again"));
    await waitFor(() => expect(state.installation.dismissError).toHaveBeenCalledTimes(1));
    view.rerender(<ProviderSetupSheet serverId="host" provider="codex" onClose={close} />);
    if (installed) {
      await view.findByText("1 model loaded");
      expect(view.queryByText("Install and continue")).toBeNull();
    } else {
      await view.findByText("Install and continue");
      expect(view.queryByText("Check again")).toBeNull();
    }
    expect(state.installation.install).not.toHaveBeenCalled();
  },
);

test("a failed recheck retains Check again and cannot enable installation", async () => {
  state.installation.error = "Installation could not finish.";
  state.client.setupProvider.mockResolvedValue({
    ...ready,
    installed: false,
    auth: "unknown",
    canLogin: false,
  });
  const view = show();
  await view.findByText("Check again");
  state.client.setupProvider.mockRejectedValueOnce(new Error("private host details"));
  fireEvent.click(view.getByText("Check again"));
  await view.findByText(/Setup could not be checked/);
  expect(view.queryByText("Install and continue")).toBeNull();
  expect(state.installation.dismissError).not.toHaveBeenCalled();
  expect(state.installation.install).not.toHaveBeenCalled();
});
test.each(["install", "close"])(
  "OpenCode asks for npm and OpenCode together before %s",
  async (action) => {
    state.client.setupProvider.mockResolvedValue({
      ...ready,
      installed: false,
      canLogin: false,
      auth: "unknown",
    });
    const view = render(<ProviderSetupSheet serverId="host" provider="opencode" onClose={close} />);
    await view.findByText("Install npm and OpenCode?");
    expect(view.getByText(/Node.js \(including npm\)/)).toBeDefined();
    view.getByText(/New Amble terminals can use them; your existing Node.js and npm keep priority/);
    expect(state.installation.install).not.toHaveBeenCalled();
    expect(state.client.setupProvider).toHaveBeenCalledWith("opencode", "check");
    expect(state.client.setupProvider).not.toHaveBeenCalledWith("opencode", "login");
    if (action === "install") fireEvent.click(view.getByText("Install and continue"));
    else fireEvent.click(view.getByRole("button", { name: "Close" }));
    expect(view.queryByText("Not now")).toBeNull();
    expect(state.installation.install).toHaveBeenCalledTimes(action === "install" ? 1 : 0);
    expect(state.refresh).not.toHaveBeenCalled();
  },
);

test("installed OpenCode reuses setup without asking to install npm", async () => {
  state.entries = [{ provider: "opencode", status: "ready", models: [{ id: "free-model" }] }];
  const view = render(<ProviderSetupSheet serverId="host" provider="opencode" onClose={close} />);
  await view.findByText("1 model loaded");
  expect(view.queryByText("Install npm and OpenCode?")).toBeNull();
  expect(state.installation.install).not.toHaveBeenCalled();
});

test("OpenCode installation automatically checks and loads models without restarting Amble", async () => {
  state.entries = [];
  state.client.setupProvider
    .mockResolvedValueOnce({ ...ready, installed: false, auth: "unknown", canLogin: false })
    .mockResolvedValue({ ...ready, auth: "unknown", canLogin: false });
  state.refresh.mockImplementation(async () => {
    state.entries = [{ provider: "opencode", status: "ready", models: [{ id: "free-model" }] }];
  });
  state.installation.install.mockImplementation(async () => state.installed?.());
  const view = render(<ProviderSetupSheet serverId="host" provider="opencode" onClose={close} />);
  fireEvent.click(await view.findByText("Install and continue"));
  await view.findByText("1 model loaded");
  expect(view.getByText("free-model")).toBeDefined();
  expect(view.getByText("Done")).toBeDefined();
  expect(state.client.setupProvider).toHaveBeenCalledTimes(2);
  expect(state.refresh).toHaveBeenCalledExactlyOnceWith(["opencode"]);
  expect(state.client.restartServer).not.toHaveBeenCalled();
});

test.each(["missing", "failed"])(
  "installation completion waits for a pending %s check, then loads fresh OpenCode models",
  async (outcome) => {
    state.entries = [];
    let settle!: () => void;
    state.client.setupProvider.mockImplementationOnce(
      () =>
        new Promise((resolve, reject) => {
          settle =
            outcome === "failed"
              ? () => reject(new Error("old check failed"))
              : () => resolve({ ...ready, installed: false, auth: "unknown", canLogin: false });
        }),
    );
    state.client.setupProvider.mockResolvedValue({ ...ready, auth: "unknown", canLogin: false });
    state.refresh.mockImplementation(async () => {
      state.entries = [{ provider: "opencode", status: "ready", models: [{ id: "fresh-model" }] }];
    });
    const view = render(<ProviderSetupSheet serverId="host" provider="opencode" onClose={close} />);
    await act(async () => {
      await state.installed?.();
      await state.installed?.();
    });
    expect(state.client.setupProvider).toHaveBeenCalledTimes(1);
    expect(state.refresh).not.toHaveBeenCalled();
    await act(async () => settle());
    await view.findByText("1 model loaded");
    expect(view.getByText("fresh-model")).toBeDefined();
    expect(view.queryByText(/PROVIDER_SETUP_FAILED/)).toBeNull();
    expect(state.client.setupProvider).toHaveBeenCalledTimes(2);
    expect(state.refresh).toHaveBeenCalledExactlyOnceWith(["opencode"]);
    expect(state.client.restartServer).not.toHaveBeenCalled();
  },
);

test.each(["close", "change host"])(
  "%s retires an installation recheck queued behind an older check",
  async (action) => {
    let settle!: (value: typeof ready) => void;
    state.client.setupProvider.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          settle = resolve;
        }),
    );
    const view = render(<ProviderSetupSheet serverId="host" provider="opencode" onClose={close} />);
    await act(async () => state.installed?.());
    if (action === "close") view.unmount();
    else {
      view.rerender(<ProviderSetupSheet serverId="other-host" provider="codex" onClose={close} />);
      await view.findByText("1 model loaded");
    }
    const checks = state.client.setupProvider.mock.calls.length;
    const refreshes = state.refresh.mock.calls.length;
    await act(async () => settle(ready));
    expect(state.client.setupProvider).toHaveBeenCalledTimes(checks);
    expect(state.client.setupProvider).toHaveBeenCalledWith("opencode", "cancel");
    expect(state.refresh).toHaveBeenCalledTimes(refreshes);
    expect(state.client.restartServer).not.toHaveBeenCalled();
  },
);

test("a failed post-install check stays retryable without restarting or claiming cached models", async () => {
  state.entries = [{ provider: "opencode", status: "ready", models: [{ id: "cached-model" }] }];
  state.client.setupProvider
    .mockResolvedValueOnce({ ...ready, installed: false, auth: "unknown", canLogin: false })
    .mockRejectedValueOnce(new Error("private failure"));
  state.installation.install.mockImplementation(async () => state.installed?.());
  const view = render(<ProviderSetupSheet serverId="host" provider="opencode" onClose={close} />);
  fireEvent.click(await view.findByText("Install and continue"));
  await view.findByText(/PROVIDER_SETUP_FAILED/);
  expect(view.queryByText("Done")).toBeNull();
  expect(view.queryByText("cached-model")).toBeNull();
  expect(view.queryByText(/private failure/)).toBeNull();
  expect(state.client.setupProvider).toHaveBeenCalledTimes(2);
  expect(state.refresh).not.toHaveBeenCalled();
  expect(state.client.restartServer).not.toHaveBeenCalled();
});

test("signed-out CLI automatically starts browser login and waits before refreshing models", async () => {
  state.client.setupProvider
    .mockResolvedValueOnce({ ...ready, auth: "required" })
    .mockResolvedValue({
      ...ready,
      auth: "required",
      login: "running",
      instructions: "Finish signing in on the host.",
    });
  const view = show();
  await view.findByText("Finish signing in on the host.");
  expect(state.client.setupProvider).toHaveBeenCalledWith("codex", "login");
  expect(state.refresh).not.toHaveBeenCalled();
  state.client.setupProvider.mockResolvedValue(ready);
  await view.findByText("1 model loaded", {}, { timeout: 4000 });
  expect(state.refresh).toHaveBeenCalledWith(["codex"]);
});
test("signed-in provider refreshes models without signing in again", async () => {
  const view = show();
  await view.findByText("1 model loaded");
  expect(state.client.setupProvider).not.toHaveBeenCalledWith("codex", "login");
  expect(state.client.restartServer).not.toHaveBeenCalled();
});

test.each(["unknown", "authenticated"])(
  "completed setup lists only this provider's refreshed models with %s auth",
  async (auth) => {
    state.client.setupProvider.mockResolvedValue({
      ...ready,
      auth,
      installUrl: "https://example.com/setup",
    });
    state.entries = [
      {
        provider: "codex",
        status: "ready",
        models: [
          { id: "model-a", label: "Model Alpha" },
          { id: "model-b", label: "" },
        ],
      },
      { provider: "other", status: "ready", models: [{ id: "other-model", label: "Other model" }] },
    ];
    const view = show();
    await view.findByText("2 models loaded");
    const list = view.getByRole("list", { name: "Loaded models" });
    expect(list.textContent).toContain("Model Alpha");
    expect(list.textContent).toContain("model-b");
    expect(view.queryByText("Other model")).toBeNull();
    expect(view.queryByText("Provider setup instructions")).toBeNull();
    expect(view.queryByText(/Sign-in status/)).toBeNull();
    expect(
      view
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label") ?? button.textContent),
    ).toEqual(["Close", "Installation instructions", "Done"]);
    expect(state.open).not.toHaveBeenCalled();
  },
);

test("unavailable provider never displays its cached model list as loaded", async () => {
  state.entries = [{ provider: "codex", status: "unavailable", models: [{ id: "cached-model" }] }];
  const view = show();
  await view.findByText("Restart host to reload models");
  expect(view.queryByRole("list", { name: "Loaded models" })).toBeNull();
  expect(view.queryByText("cached-model")).toBeNull();
  expect(view.queryByText("Done")).toBeNull();
});
test("missing models offer an explicit restart prompt, never an automatic restart", async () => {
  state.entries = [];
  const view = show();
  fireEvent.click(await view.findByText("Restart host to reload models"));
  expect(state.client.restartServer).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("Restart now"));
  await waitFor(() => expect(state.client.restartServer).toHaveBeenCalledTimes(1));
});
test("restart waits for the replacement host and automatically rechecks OpenCode models", async () => {
  state.entries = [];
  let replace!: (status: { pid: number; serverId: string; version: string }) => void;
  state.client.getDaemonStatus
    .mockResolvedValueOnce({ pid: 10, serverId: "host", version: "1.0.0" })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          replace = resolve;
        }),
    );
  const view = render(<ProviderSetupSheet serverId="host" provider="opencode" onClose={vi.fn()} />);
  fireEvent.click(await view.findByText("Restart host to reload models"));
  fireEvent.click(view.getByText("Restart now"));
  await waitFor(() => expect(state.client.getDaemonStatus).toHaveBeenCalledTimes(2));
  expect(state.client.setupProvider).toHaveBeenCalledTimes(1);
  expect(state.refresh).toHaveBeenCalledTimes(1);
  state.entries = [{ provider: "opencode", status: "ready", models: [{ id: "fresh-model" }] }];
  await act(async () => replace({ pid: 11, serverId: "host", version: "1.0.0" }));
  await view.findByText("1 model loaded");
  expect(state.client.setupProvider).toHaveBeenCalledTimes(2);
  expect(state.refresh).toHaveBeenLastCalledWith(["opencode"]);
});
test("a lost restart acknowledgment still rechecks the confirmed replacement", async () => {
  state.entries = [];
  state.client.restartServer.mockRejectedValue(
    Object.assign(new Error("Disconnected"), {
      code: "DAEMON_CONNECTION_LOST",
    }),
  );
  const view = show();
  fireEvent.click(await view.findByText("Restart host to reload models"));
  fireEvent.click(view.getByText("Restart now"));
  await waitFor(() => expect(state.client.setupProvider).toHaveBeenCalledTimes(2));
  expect(state.refresh).toHaveBeenCalledTimes(2);
  expect(view.queryByText(/restart could not be confirmed/)).toBeNull();
});
test("a denied restart preflight never sends the restart or rechecks models", async () => {
  state.entries = [];
  state.client.getDaemonStatus.mockRejectedValue(
    Object.assign(new Error("Denied"), { code: "permission_denied" }),
  );
  const view = show();
  fireEvent.click(await view.findByText("Restart host to reload models"));
  fireEvent.click(view.getByText("Restart now"));
  await view.findByText(/Host restart could not be confirmed/);
  expect(state.client.restartServer).not.toHaveBeenCalled();
  expect(state.client.setupProvider).toHaveBeenCalledTimes(1);
});
test.each([null, { serverId: "other-host", version: "1.0.0" }])(
  "restart requires the selected host's current connection identity: %j",
  async (serverInfo) => {
    state.entries = [];
    state.client.getLastServerInfoMessage.mockReturnValue(serverInfo);
    const view = show();
    fireEvent.click(await view.findByText("Restart host to reload models"));
    fireEvent.click(view.getByText("Restart now"));
    await view.findByText(/Host restart could not be confirmed/);
    expect(state.client.getDaemonStatus).toHaveBeenCalledOnce();
    expect(state.client.restartServer).not.toHaveBeenCalled();
    expect(state.client.setupProvider).toHaveBeenCalledTimes(1);
  },
);
test("changing hosts during restart retires the old host's pending model recheck", async () => {
  state.entries = [];
  let replace!: (status: { pid: number; serverId: string; version: string }) => void;
  state.client.getDaemonStatus
    .mockResolvedValueOnce({ pid: 10, serverId: "host", version: "1.0.0" })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          replace = resolve;
        }),
    );
  const view = show();
  fireEvent.click(await view.findByText("Restart host to reload models"));
  fireEvent.click(view.getByText("Restart now"));
  await waitFor(() => expect(state.client.getDaemonStatus).toHaveBeenCalledTimes(2));
  view.rerender(<ProviderSetupSheet serverId="other-host" provider="codex" onClose={vi.fn()} />);
  await waitFor(() => expect(state.client.setupProvider).toHaveBeenCalledTimes(3));
  const checks = state.client.setupProvider.mock.calls.length;
  const refreshes = state.refresh.mock.calls.length;
  await act(async () => replace({ pid: 11, serverId: "host", version: "1.0.0" }));
  expect(state.client.setupProvider).toHaveBeenCalledTimes(checks);
  expect(state.refresh).toHaveBeenCalledTimes(refreshes);
  expect(view.queryByText(/restart could not be confirmed/)).toBeNull();
});
test("catalog provider with no guided install offers its official setup route instead of a restart", async () => {
  const catalog = getAcpProviderCatalog()[0]!;
  state.installation.canInstall = false;
  state.entries = [];
  const view = render(<ProviderSetupSheet serverId="host" provider={catalog.id} onClose={close} />);
  await view.findByText(`Install ${catalog.id}?`);
  expect(view.queryByText("Restart host to reload models")).toBeNull();
  expect(view.queryByText(/Models aren't available yet/)).toBeNull();
  expect(view.getByText("Check again")).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Installation instructions" }));
  await waitFor(() => expect(state.open).toHaveBeenCalledWith(catalog.installLink));
  expect(state.client.restartServer).not.toHaveBeenCalled();
});
test("refresh failure does not report cached models as verified", async () => {
  state.refresh.mockRejectedValue(new Error("private provider error"));
  const view = show();
  await view.findByText(/Setup could not be checked/);
  expect(view.queryByRole("list", { name: "Loaded models" })).toBeNull();
  expect(view.queryByText(/private provider error/)).toBeNull();
  await view.findByText("Restart host to reload models");
});
test("closing prevents a late authentication result from starting login", async () => {
  let resolve!: (value: unknown) => void;
  state.client.setupProvider.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const view = show();
  view.unmount();
  resolve({ ...ready, auth: "required" });
  await Promise.resolve();
  expect(state.client.setupProvider).not.toHaveBeenCalledWith("codex", "login");
  expect(state.client.setupProvider).toHaveBeenCalledWith("codex", "cancel");
});

test("Done saves a ready provider selection before dismissing", async () => {
  const onClose = vi.fn();
  let finish!: () => void;
  const onReady = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const view = render(
    <ProviderSetupSheet serverId="host" provider="codex" onClose={onClose} onReady={onReady} />,
  );
  fireEvent.click(await view.findByText("Done"));
  expect(onReady).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
  finish();
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
});
test("selection persistence failure stays open and retries without another login", async () => {
  const onClose = vi.fn();
  const onReady = vi
    .fn()
    .mockRejectedValueOnce(new Error("private path"))
    .mockResolvedValue(undefined);
  const view = render(
    <ProviderSetupSheet serverId="host" provider="codex" onClose={onClose} onReady={onReady} />,
  );
  fireEvent.click(await view.findByText("Done"));
  await view.findByText(/ONBOARDING_STORAGE_UNAVAILABLE/);
  expect(onClose).not.toHaveBeenCalled();
  expect(view.queryByText(/private path/)).toBeNull();
  fireEvent.click(view.getByText("Done"));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(state.client.setupProvider).not.toHaveBeenCalledWith("codex", "login");
});
test.each(["running", "failed"])(
  "login %s cannot claim ready or save a selection",
  async (login) => {
    state.client.setupProvider.mockResolvedValue({ ...ready, login });
    const onReady = vi.fn();
    const onClose = vi.fn();
    const view = render(
      <ProviderSetupSheet serverId="host" provider="codex" onClose={onClose} onReady={onReady} />,
    );
    await waitFor(() => expect(view.getByText("Check again")).toBeTruthy());
    expect(view.queryByText("Done")).toBeNull();
    expect(view.queryByText("Finish later")).toBeNull();
    fireEvent.click(view.getByRole("button", { name: "Close" }));
    expect(onReady).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(state.refresh).not.toHaveBeenCalled();
  },
);

test("installation progress replaces future steps and offers cancellation", async () => {
  state.installation.installing = true;
  state.installation.message = "Installing Codex…";
  const view = show();
  await view.findByText("Installing Codex…");
  expect(view.queryByText("Install and continue")).toBeNull();
  fireEvent.click(view.getByText("Cancel installation"));
  expect(state.installation.cancel).toHaveBeenCalledTimes(1);
});

async function flushSheet() {
  for (let round = 0; round < 3; round += 1) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }
}

test("successful check runs once on open and never re-checks on its own", async () => {
  vi.useFakeTimers();
  try {
    const view = show();
    await flushSheet();
    view.getByText("1 model loaded");
    expect(state.client.setupProvider).toHaveBeenCalledTimes(1);
    expect(state.client.setupProvider).toHaveBeenCalledWith("codex", "check");
    expect(state.refresh).toHaveBeenCalledTimes(1);
    expect(state.refresh).toHaveBeenCalledWith(["codex"]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(state.client.setupProvider).toHaveBeenCalledTimes(1);
    expect(state.refresh).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

test("sign-in polls automatically, refreshes models on success and stops when ready", async () => {
  vi.useFakeTimers();
  try {
    state.client.setupProvider.mockResolvedValue({
      ...ready,
      auth: "required",
      login: "running",
      instructions: "Finish signing in on the host.",
    });
    const view = show();
    await flushSheet();
    view.getByText("Finish signing in on the host.");
    view.getByText("Check again");
    expect(state.client.setupProvider).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(state.client.setupProvider).toHaveBeenCalledTimes(4);
    expect(state.refresh).not.toHaveBeenCalled();
    state.client.setupProvider.mockResolvedValue(ready);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    await flushSheet();
    view.getByText("1 model loaded");
    expect(state.refresh).toHaveBeenCalledExactlyOnceWith(["codex"]);
    expect(state.client.setupProvider).toHaveBeenCalledTimes(5);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(state.client.setupProvider).toHaveBeenCalledTimes(5);
  } finally {
    vi.useRealTimers();
  }
});

test("closing a sign-in stops polling and retires a late authenticated result", async () => {
  vi.useFakeTimers();
  try {
    state.client.setupProvider.mockResolvedValue({ ...ready, auth: "required", login: "running" });
    const view = show();
    await flushSheet();
    let complete!: (value: unknown) => void;
    state.client.setupProvider.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    view.unmount();
    await act(async () => {
      complete(ready);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(state.client.setupProvider).toHaveBeenCalledTimes(3);
    expect(state.client.setupProvider).toHaveBeenLastCalledWith("codex", "cancel");
    expect(state.refresh).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

test("automatic sign-in checks do not overlap a slow check", async () => {
  vi.useFakeTimers();
  try {
    state.client.setupProvider.mockResolvedValue({ ...ready, auth: "required", login: "running" });
    const view = show();
    await flushSheet();
    let complete!: (value: unknown) => void;
    state.client.setupProvider.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(state.client.setupProvider).toHaveBeenCalledTimes(2);
    await act(async () => {
      complete(ready);
    });
    await flushSheet();
    view.getByText("1 model loaded");
  } finally {
    vi.useRealTimers();
  }
});

test("a stuck sign-in has a bounded wait and offers retry", async () => {
  vi.useFakeTimers();
  try {
    state.client.setupProvider.mockResolvedValue({ ...ready, auth: "required", login: "running" });
    const view = show();
    await flushSheet();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(190_000);
    });
    expect(view.getByRole("alert").textContent).toContain("Sign-in did not finish in time");
    const calls = state.client.setupProvider.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(state.client.setupProvider).toHaveBeenCalledTimes(calls);
    view.getByText("Open browser sign-in on host");
  } finally {
    vi.useRealTimers();
  }
});

test("failed check stops, names the cause, and re-checks only on Check again", async () => {
  vi.useFakeTimers();
  try {
    state.client.setupProvider.mockRejectedValueOnce(
      Object.assign(new Error("private daemon details"), { code: "DAEMON_CONNECTION_LOST" }),
    );
    const view = show();
    await flushSheet();
    const alert = view.getByRole("alert");
    expect(alert.textContent).toMatch(/Setup could not be checked/);
    expect(alert.textContent).toMatch(/Cause: DAEMON_CONNECTION_LOST/);
    expect(alert.textContent).toMatch(/PROVIDER_SETUP_FAILED/);
    expect(alert.textContent).not.toMatch(/private daemon details/);
    view.getByText("Check again");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });
    expect(state.client.setupProvider).toHaveBeenCalledTimes(1);
    state.client.setupProvider.mockResolvedValue(ready);
    fireEvent.click(view.getByText("Check again"));
    // While the explicit re-check is in flight there is a single checking
    // state and no second enabled check control, so no duplicate can start.
    expect(view.queryByText("Check again")).toBeNull();
    view.getByText("Checking setup…");
    await flushSheet();
    view.getByText("1 model loaded");
    expect(state.client.setupProvider).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

// A just-installed provider can still be starting when its first model check runs.
async function installOpenCode(
  setup: ReturnType<typeof vi.fn> = state.client.setupProvider,
  refreshWith: (call: number) => void = () => {},
) {
  state.entries = [];
  setup
    .mockResolvedValueOnce({ ...ready, installed: false, auth: "unknown", canLogin: false })
    .mockResolvedValue({ ...ready, auth: "unknown", canLogin: false });
  let calls = 0;
  state.refresh.mockImplementation(async () => {
    refreshWith(++calls);
  });
  state.installation.install.mockImplementation(async () => state.installed?.());
  const view = render(<ProviderSetupSheet serverId="host" provider="opencode" onClose={close} />);
  await flushSheet();
  fireEvent.click(view.getByText("Install and continue"));
  await flushSheet();
  return view;
}
const modelsAppearOn = (call: number) => (current: number) => {
  if (current >= call)
    state.entries = [{ provider: "opencode", status: "ready", models: [{ id: "free-model" }] }];
};

test("after installing, a model check that finds nothing retries on its own until models load", async () => {
  vi.useFakeTimers();
  try {
    const view = await installOpenCode(undefined, modelsAppearOn(3));
    expect(state.refresh).toHaveBeenCalledTimes(1);
    view.getByText("Starting opencode…");
    expect(view.queryByText("Check again")).toBeNull();
    expect(view.queryByText("Restart host to reload models")).toBeNull();
    expect(view.queryByText(/Models aren't available yet/)).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    await flushSheet();
    expect(state.refresh).toHaveBeenCalledTimes(2);
    view.getByText("Starting opencode…");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_500);
    });
    await flushSheet();
    view.getByText("1 model loaded");
    expect(state.refresh).toHaveBeenCalledTimes(3);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(state.refresh).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
    expect(state.client.restartServer).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

test("a thrown model refresh after installing is retried the same way", async () => {
  vi.useFakeTimers();
  try {
    const view = await installOpenCode(undefined, (call) => {
      if (call === 1) throw new Error("OpenCode location did not activate");
      modelsAppearOn(2)(call);
    });
    expect(state.refresh).toHaveBeenCalledTimes(1);
    expect(view.queryByRole("alert")).toBeNull();
    view.getByText("Starting opencode…");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    await flushSheet();
    view.getByText("1 model loaded");
  } finally {
    vi.useRealTimers();
  }
});

test("automatic model retries are bounded, then the manual recovery buttons return", async () => {
  vi.useFakeTimers();
  try {
    const view = await installOpenCode();
    // Let React commit each completed request before advancing to its next timer.
    for (let second = 0; second < 95; second++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
      });
    }
    await flushSheet();
    const attempts = state.refresh.mock.calls.length;
    expect(attempts).toBeGreaterThan(10);
    expect(attempts).toBeLessThan(60);
    view.getByText("Checking your models");
    view.getByText(/Models aren't available yet/);
    view.getByText("Check again");
    view.getByText("Restart host to reload models");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(state.refresh).toHaveBeenCalledTimes(attempts);
    expect(vi.getTimerCount()).toBe(0);
    // The manual button still performs exactly one check.
    fireEvent.click(view.getByText("Check again"));
    await flushSheet();
    expect(state.refresh).toHaveBeenCalledTimes(attempts + 1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(state.refresh).toHaveBeenCalledTimes(attempts + 1);
  } finally {
    vi.useRealTimers();
  }
});

test("a provider with no connected account stops retrying immediately", async () => {
  vi.useFakeTimers();
  try {
    const view = await installOpenCode(undefined, () => {
      state.entries = [
        {
          provider: "opencode",
          status: "error",
          models: [],
          error: "OpenCode has no connected providers. Authenticate using opencode auth login.",
        },
      ];
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(state.refresh).toHaveBeenCalledTimes(1);
    view.getByText("Check again");
  } finally {
    vi.useRealTimers();
  }
});

test("closing the sheet cancels the pending automatic model check", async () => {
  vi.useFakeTimers();
  try {
    const view = await installOpenCode();
    expect(state.refresh).toHaveBeenCalledTimes(1);
    view.unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(state.refresh).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test("switching provider retires the old provider's automatic model checks", async () => {
  vi.useFakeTimers();
  try {
    const view = await installOpenCode();
    expect(state.refresh).toHaveBeenCalledTimes(1);
    state.client.setupProvider.mockResolvedValue(ready);
    state.entries = [{ provider: "codex", status: "ready", models: [{ id: "codex-model" }] }];
    view.rerender(<ProviderSetupSheet serverId="host" provider="codex" onClose={close} />);
    await flushSheet();
    view.getByText("1 model loaded");
    const refreshes = state.refresh.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(state.refresh).toHaveBeenCalledTimes(refreshes);
    for (const call of state.refresh.mock.calls.slice(1)) expect(call[0]).toEqual(["codex"]);
  } finally {
    vi.useRealTimers();
  }
});

test("a provider that was already installed is not retried in the background", async () => {
  vi.useFakeTimers();
  try {
    state.entries = [];
    const view = render(<ProviderSetupSheet serverId="host" provider="opencode" onClose={close} />);
    await flushSheet();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(state.refresh).toHaveBeenCalledTimes(1);
    view.getByText("Check again");
  } finally {
    vi.useRealTimers();
  }
});

test("a failed post-install setup request stops automatic checks and preserves its safe cause", async () => {
  vi.useFakeTimers();
  try {
    const view = await installOpenCode();
    state.client.setupProvider.mockRejectedValueOnce(
      Object.assign(new Error("private host details"), { code: "DAEMON_CONNECTION_LOST" }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    await flushSheet();
    expect(view.getByRole("alert").textContent).toContain("DAEMON_CONNECTION_LOST");
    expect(view.getByRole("alert").textContent).not.toContain("private host details");
    view.getByText("Check again");
    const calls = state.client.setupProvider.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(state.client.setupProvider).toHaveBeenCalledTimes(calls);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test("post-install authentication required stops startup retries and leaves sign-in available", async () => {
  vi.useFakeTimers();
  try {
    const view = await installOpenCode();
    state.client.setupProvider.mockResolvedValue({
      ...ready,
      auth: "required",
      canLogin: false,
      instructions: "Sign in on the host computer.",
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    await flushSheet();
    view.getByText("Connect your account");
    expect(view.queryByText("Starting opencode…")).toBeNull();
    const calls = state.client.setupProvider.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(state.client.setupProvider).toHaveBeenCalledTimes(calls);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test("switching hosts cancels the installed provider's pending retry", async () => {
  vi.useFakeTimers();
  try {
    const view = await installOpenCode();
    state.entries = [{ provider: "opencode", status: "ready", models: [{ id: "other-host" }] }];
    view.rerender(<ProviderSetupSheet serverId="other-host" provider="opencode" onClose={close} />);
    await flushSheet();
    view.getByText("1 model loaded");
    const calls = state.refresh.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(state.refresh).toHaveBeenCalledTimes(calls);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
