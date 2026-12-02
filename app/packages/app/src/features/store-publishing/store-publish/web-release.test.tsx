/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { WebReleasePanel } from "./web-release";

// Components read copy through the real i18n instance.
void i18n;

const state = vi.hoisted(() => ({
  openExternalUrl: vi.fn(),
  client: {
    inspectWebRelease: vi.fn(),
    saveWebToken: vi.fn(),
    installWebTool: vi.fn(),
    runWebRelease: vi.fn(),
    setupWebProvider: vi.fn(),
  },
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => state.client,
  useHosts: () => [],
}));
vi.mock("@/components/terminal-pane", () => ({
  TerminalPane: ({ terminalId }: { terminalId: string }) => (
    <div data-testid="provider-terminal">{terminalId}</div>
  ),
}));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  withUnistyles: (Component: unknown) => Component,
  useUnistyles: () => ({ theme: {} }),
}));
vi.mock("react-native-svg", () => {
  return {
    default: ({
      children,
      accessible: _accessible,
      ...props
    }: React.SVGProps<SVGSVGElement> & { accessible?: boolean }) =>
      React.createElement("svg", props, children),
    Path: (props: React.SVGProps<SVGPathElement>) => React.createElement("path", props),
  };
});
vi.mock("lucide-react-native", async (importOriginal) => {
  const actual = await importOriginal<typeof import("lucide-react-native")>();
  const Check = () => React.createElement("span", { "data-testid": "icon-check" });
  return { ...actual, Check };
});
// A flat menu: the selector's items are always present, so tests can pick a provider directly.
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <button type="button" data-testid={testID}>
      {children}
    </button>
  ),
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuItem: ({
    children,
    leading,
    trailing,
    onSelect,
    testID,
  }: {
    children: React.ReactNode;
    leading?: React.ReactNode;
    trailing?: React.ReactNode;
    onSelect?: () => void;
    testID?: string;
  }) => (
    <button type="button" data-testid={testID} onClick={onSelect}>
      {leading}
      {children}
      {trailing}
    </button>
  ),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
    testID,
  }: {
    children: React.ReactNode;
    onPress?: () => void;
    disabled?: boolean;
    testID?: string;
  }) => (
    <button type="button" data-testid={testID} onClick={onPress} disabled={disabled}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/status-badge", () => ({
  StatusBadge: ({ label }: { label: string }) => <span>{label}</span>,
}));
vi.mock("@/components/ui/loading-spinner", () => ({ LoadingSpinner: () => null }));
vi.mock("@/components/ui/alert", () => ({
  Alert: ({
    title,
    description,
    testID,
    children,
  }: {
    title: string;
    description: React.ReactNode;
    testID?: string;
    children?: React.ReactNode;
  }) => (
    <div data-testid={testID ?? "alert"}>
      <span>{title}</span>
      <div>{description}</div>
      {children}
    </div>
  ),
}));
vi.mock("@/components/ui/text-input", () => {
  function MockTextInput({
    testID,
    onChangeText,
    initialValue,
  }: {
    testID?: string;
    onChangeText?: (text: string) => void;
    initialValue?: string;
  }) {
    const handleChange = React.useCallback(
      (event: React.ChangeEvent<HTMLTextAreaElement>) => onChangeText?.(event.currentTarget.value),
      [onChangeText],
    );
    return <textarea data-testid={testID} onChange={handleChange} defaultValue={initialValue} />;
  }
  return { EditingTextInput: MockTextInput };
});
vi.mock("@/utils/open-external-url", () => ({
  openExternalUrl: state.openExternalUrl,
}));

function provider(overrides: Record<string, unknown> = {}) {
  return {
    id: "vercel",
    label: "Vercel",
    configured: false,
    configPaths: [],
    cliInstalled: false,
    cliCommand: "vercel",
    linked: false,
    tokenSaved: false,
    installRecipeId: "web-vercel-npm",
    canDeploy: false,
    nextStep: "Install the Vercel CLI on this computer.",
    detail:
      "No configuration file found; the Vercel CLI will deploy this project with its own defaults.",
    ...overrides,
  };
}

function providers(vercel: Record<string, unknown> = {}) {
  return [
    provider(vercel),
    provider({
      id: "netlify",
      label: "Netlify",
      cliCommand: "netlify",
      installRecipeId: "web-netlify-npm",
    }),
    provider({
      id: "railway",
      label: "Railway",
      cliCommand: "railway",
      installRecipeId: "web-railway-npm",
    }),
    provider({
      id: "replit",
      label: "Replit",
      cliCommand: "replit",
      installRecipeId: null,
      configured: false,
      configPaths: [],
      nextStep: "Connect this repository to Replit and use Deploy in the Replit workspace.",
      detail: "Deployments run from the Replit workspace, not from this computer.",
    }),
  ];
}

beforeEach(() => {
  state.client.setupWebProvider.mockReset().mockResolvedValue({
    provider: "vercel",
    status: "running",
    terminalId: "login-terminal",
    message: "Complete sign-in on the computer.",
  });
  state.openExternalUrl.mockReset().mockResolvedValue(undefined);
  state.client.inspectWebRelease.mockReset().mockResolvedValue({
    providers: providers(),
    requestId: "w1",
  });
  state.client.saveWebToken.mockReset().mockResolvedValue({
    provider: "vercel",
    status: "saved",
    message: "Saved to .amble/store/web-vercel-token on this computer.",
    requestId: "w2",
  });
  state.client.installWebTool.mockReset().mockResolvedValue({
    provider: "vercel",
    recipeId: "web-vercel-npm",
    status: "completed",
    message: "Installed the Vercel CLI with npm.",
    requestId: "w3",
  });
  state.client.runWebRelease.mockReset().mockResolvedValue({
    provider: "vercel",
    status: "completed",
    message: "Deployment finished: https://demo.vercel.app",
    url: "https://demo.vercel.app",
    requestId: "w4",
  });
});

afterEach(() => {
  cleanup();
});

test("CLI sign-in is the default, setup never publishes, and tokens remain reachable", async () => {
  const facts = { cliInstalled: true, connectionSupported: true, cliAuth: "required" };
  state.client.inspectWebRelease
    .mockResolvedValueOnce({ providers: [provider(facts)] })
    .mockResolvedValue({
      providers: [
        provider({
          ...facts,
          setup: { action: "login", status: "running", terminalId: "login-terminal" },
        }),
      ],
    });
  const view = render(<WebReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-web-login")).toBeTruthy());
  expect(view.queryByTestId("store-publish-web-token-input")).toBeNull();
  fireEvent.click(view.getByTestId("store-publish-web-token-advanced-toggle"));
  await waitFor(() => expect(view.getByTestId("store-publish-web-token-input")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-web-login"));
  await waitFor(() => expect(view.getByTestId("provider-terminal")).toBeTruthy());
  expect(state.client.setupWebProvider).toHaveBeenCalledWith({
    cwd: "/proj",
    provider: "vercel",
    action: "login",
  });
  expect(state.client.runWebRelease).not.toHaveBeenCalled();
  expect((view.getByTestId("store-publish-web-run") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(view.getByTestId("store-publish-web-setup-cancel"));
  await waitFor(() =>
    expect(state.client.setupWebProvider).toHaveBeenCalledWith({
      cwd: "/proj",
      provider: "vercel",
      action: "cancel",
    }),
  );
});

test("a connected CLI publishes updates without repeating login or sending a token", async () => {
  state.client.inspectWebRelease.mockResolvedValue({
    providers: [
      provider({
        cliInstalled: true,
        linked: true,
        canDeploy: true,
        connectionSupported: true,
        cliAuth: "authenticated",
        tokenSaved: false,
      }),
    ],
  });
  const view = render(<WebReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-web-run")).toBeTruthy());
  expect(view.queryByTestId("store-publish-web-login")).toBeNull();
  fireEvent.click(view.getByTestId("store-publish-web-ack"));
  fireEvent.click(view.getByTestId("store-publish-web-run"));
  await waitFor(() =>
    expect(state.client.runWebRelease).toHaveBeenCalledWith({
      cwd: "/proj",
      provider: "vercel",
      useCliConnection: true,
    }),
  );
  expect(state.client.saveWebToken).not.toHaveBeenCalled();
  expect(state.client.setupWebProvider).not.toHaveBeenCalled();
  await waitFor(() => expect(view.getByTestId("store-publish-web-result")).toBeTruthy());
  fireEvent.click(view.getByText("Review another deployment"));
  await waitFor(() => expect(view.getByTestId("store-publish-web-ack")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-web-ack"));
  fireEvent.click(view.getByTestId("store-publish-web-run"));
  await waitFor(() => expect(state.client.runWebRelease).toHaveBeenCalledTimes(2));
  expect(state.client.setupWebProvider).not.toHaveBeenCalled();
});

test("token drafts stay with their provider across selection changes", async () => {
  const view = render(<WebReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-web-token-input")).toBeTruthy());
  fireEvent.change(view.getByTestId("store-publish-web-token-input"), {
    target: { value: "vercel-draft" },
  });
  fireEvent.click(view.getByTestId("store-publish-web-provider-netlify"));
  expect((view.getByTestId("store-publish-web-token-input") as HTMLTextAreaElement).value).toBe("");
  fireEvent.change(view.getByTestId("store-publish-web-token-input"), {
    target: { value: "netlify-draft" },
  });
  fireEvent.click(view.getByTestId("store-publish-web-provider-vercel"));
  expect((view.getByTestId("store-publish-web-token-input") as HTMLTextAreaElement).value).toBe(
    "vercel-draft",
  );
});

test("a setup reply cannot put the old project's terminal into the newly selected project", async () => {
  let finish:
    | ((value: { status: "running"; terminalId: string; message: string }) => void)
    | undefined;
  state.client.setupWebProvider.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  state.client.inspectWebRelease.mockResolvedValue({
    providers: [
      provider({
        cliInstalled: true,
        connectionSupported: true,
        cliAuth: "required",
      }),
    ],
  });
  const view = render(<WebReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-web-login")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-web-login"));
  await waitFor(() => expect(finish).toBeTruthy());
  view.rerender(<WebReleasePanel serverId="s1" cwd="/other" />);
  finish!({ status: "running", terminalId: "old-terminal", message: "Old setup" });
  await waitFor(() =>
    expect(state.client.inspectWebRelease).toHaveBeenCalledWith({
      cwd: "/other",
      includeCliConnection: true,
    }),
  );
  expect(view.queryByTestId("provider-terminal")).toBeNull();
  expect(view.queryByText("Old setup")).toBeNull();
});

test("shows provider detection and offers the CLI install step", async () => {
  const view = render(<WebReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-web")).toBeTruthy());
  expect(state.client.inspectWebRelease).toHaveBeenCalledWith({
    cwd: "/proj",
    includeCliConnection: true,
  });
  for (const providerId of ["vercel", "netlify", "railway", "replit"]) {
    const row = view.getByTestId(`store-publish-web-provider-${providerId}`);
    const mark = within(row).getByTestId(`store-publish-web-provider-mark-${providerId}`);
    expect(mark.querySelector("svg")).not.toBeNull();
    expect(mark.textContent).toBe("");
  }
  expect(view.getByTestId("store-publish-web-provider-select").querySelector("svg")).not.toBeNull();
  fireEvent.click(view.getByTestId("store-publish-web-install"));
  await waitFor(() =>
    expect(state.client.installWebTool).toHaveBeenCalledWith({
      cwd: "/proj",
      provider: "vercel",
      recipeId: "web-vercel-npm",
    }),
  );
});

test("saves a token and re-inspects", async () => {
  const view = render(<WebReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-web-token-input")).toBeTruthy());
  fireEvent.change(view.getByTestId("store-publish-web-token-input"), {
    target: { value: "token-123" },
  });
  fireEvent.click(view.getByTestId("store-publish-web-token-save"));
  await waitFor(() =>
    expect(state.client.saveWebToken).toHaveBeenCalledWith({
      cwd: "/proj",
      provider: "vercel",
      token: "token-123",
    }),
  );
  await waitFor(() => expect(state.client.inspectWebRelease).toHaveBeenCalledTimes(2));
});

test("deploys only after acknowledgement and shows the URL", async () => {
  state.client.inspectWebRelease.mockResolvedValue({
    providers: providers({
      configured: true,
      configPaths: ["vercel.json"],
      cliInstalled: true,
      linked: true,
      tokenSaved: true,
      canDeploy: true,
      nextStep: null,
    }),
    requestId: "w1",
  });
  const view = render(<WebReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-web-run")).toBeTruthy());
  const run = view.getByTestId("store-publish-web-run") as HTMLButtonElement;
  expect(run.disabled).toBe(true);
  // Scope the check to the notice: setup steps draw their own done markers.
  const ack = view.getByTestId("store-publish-web-ack");
  expect(within(ack).queryAllByTestId("icon-check")).toHaveLength(0);
  fireEvent.click(ack);
  await waitFor(() => expect(run.disabled).toBe(false));
  expect(within(ack).getAllByTestId("icon-check").length).toBeGreaterThan(0);
  fireEvent.click(run);
  await waitFor(() =>
    expect(state.client.runWebRelease).toHaveBeenCalledWith({ cwd: "/proj", provider: "vercel" }),
  );
  await waitFor(() => expect(view.getByTestId("store-publish-web-result")).toBeTruthy());
  expect(view.getByText("https://demo.vercel.app")).toBeTruthy();
  fireEvent.click(view.getByTestId("store-publish-web-open"));
  expect(state.openExternalUrl).toHaveBeenCalledWith("https://demo.vercel.app");
});

test("Replit is guided and offers no deploy button", async () => {
  const view = render(<WebReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-web-provider-replit")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-web-provider-replit"));
  await waitFor(() => expect(view.getByText(/Deploy from the provider workspace/)).toBeTruthy());
  expect(view.queryByTestId("store-publish-web-run")).toBeNull();
  expect(view.queryByTestId("store-publish-web-install")).toBeNull();
  fireEvent.click(view.getByTestId("store-publish-web-open-replit"));
  expect(state.openExternalUrl).toHaveBeenCalledWith("https://replit.com/~");
});

test("shows an empty state when the host reports no providers", async () => {
  state.client.inspectWebRelease.mockResolvedValue({ providers: [], requestId: "w0" });
  const view = render(<WebReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-web-empty")).toBeTruthy());
  expect(view.getByText("No supported hosting providers")).toBeTruthy();
  expect(view.queryByTestId("store-publish-web-run")).toBeNull();
});

test("reports a failed deploy without claiming success", async () => {
  state.client.inspectWebRelease.mockResolvedValue({
    providers: providers({
      configured: true,
      configPaths: ["vercel.json"],
      cliInstalled: true,
      linked: true,
      tokenSaved: true,
      canDeploy: true,
      nextStep: null,
    }),
    requestId: "w1",
  });
  state.client.runWebRelease.mockResolvedValue({
    provider: "vercel",
    status: "failed",
    message: "Build failed on the computer",
    url: null,
    requestId: "w5",
  });
  const view = render(<WebReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-web-run")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-web-ack"));
  fireEvent.click(view.getByTestId("store-publish-web-run"));
  await waitFor(() => expect(view.getByTestId("store-publish-web-failed")).toBeTruthy());
  expect(view.getByText(/Build failed/)).toBeTruthy();
  expect(view.queryByTestId("store-publish-web-result")).toBeNull();
});

test("reports an unknown deploy result and requires an explicit re-check", async () => {
  state.client.inspectWebRelease.mockResolvedValue({
    providers: providers({
      configured: true,
      configPaths: ["vercel.json"],
      cliInstalled: true,
      linked: true,
      tokenSaved: true,
      canDeploy: true,
      nextStep: null,
    }),
    requestId: "w1",
  });
  state.client.runWebRelease.mockRejectedValue(new Error("timeout"));
  const view = render(<WebReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-web-run")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-web-ack"));
  fireEvent.click(view.getByTestId("store-publish-web-run"));
  await waitFor(() => expect(view.getByTestId("store-publish-web-uncertain")).toBeTruthy());
  expect(view.getByTestId("store-publish-web-retry")).toBeTruthy();
  expect(view.queryByTestId("store-publish-web-result")).toBeNull();
});

test.each(["login", "link"] as const)(
  "%s, cancellation and acknowledgement cannot clear an unknown deployment",
  async (action) => {
    let setup: { action: "login" | "link"; status: "running"; terminalId: string } | undefined;
    const facts = {
      configured: true,
      cliInstalled: true,
      linked: true,
      tokenSaved: true,
      canDeploy: true,
      connectionSupported: true,
      cliAuth: "required",
    };
    state.client.inspectWebRelease.mockImplementation(async () => ({
      providers: [provider({ ...facts, ...(setup ? { setup } : {}) })],
    }));
    state.client.setupWebProvider.mockImplementation(async ({ action: next }) => {
      setup =
        next === "cancel"
          ? undefined
          : { action: next, status: "running", terminalId: "owned-setup" };
      return {
        status: setup ? "running" : "cancelled",
        terminalId: setup?.terminalId ?? null,
        message: "Fixture setup",
      };
    });
    state.client.runWebRelease.mockRejectedValue(new Error("Lost deployment response"));
    const view = render(<WebReleasePanel serverId="s1" cwd="/proj" />);
    await waitFor(() => expect(view.getByTestId("store-publish-web-run")).toBeTruthy());
    fireEvent.click(view.getByTestId("store-publish-web-ack"));
    fireEvent.click(view.getByTestId("store-publish-web-run"));
    await waitFor(() => expect(view.getByTestId("store-publish-web-uncertain")).toBeTruthy());
    fireEvent.click(view.getByTestId(`store-publish-web-${action}`));
    await waitFor(() => expect(view.getByTestId("store-publish-web-setup-cancel")).toBeTruthy());
    expect(view.getByTestId("store-publish-web-uncertain")).toBeTruthy();
    fireEvent.click(view.getByTestId("store-publish-web-setup-cancel"));
    await waitFor(() => expect(view.queryByTestId("store-publish-web-setup-cancel")).toBeNull());
    fireEvent.click(view.getByTestId("store-publish-web-ack"));
    const run = view.getByTestId("store-publish-web-run") as HTMLButtonElement;
    expect(run.disabled).toBe(true);
    fireEvent.click(run);
    expect(state.client.runWebRelease).toHaveBeenCalledTimes(1);
    fireEvent.click(view.getByTestId("store-publish-web-retry"));
    await waitFor(() => expect(view.queryByTestId("store-publish-web-uncertain")).toBeNull());
    fireEvent.click(view.getByTestId("store-publish-web-ack"));
    fireEvent.click(run);
    await waitFor(() => expect(state.client.runWebRelease).toHaveBeenCalledTimes(2));
  },
);

test("remembers a per-host CLI result while the sheet stays open", async () => {
  state.client.inspectWebRelease.mockResolvedValue({
    providers: providers({
      configured: true,
      configPaths: ["vercel.json"],
      cliInstalled: true,
      linked: true,
      tokenSaved: true,
      canDeploy: true,
      nextStep: null,
    }),
    requestId: "w1",
  });
  const view = render(<WebReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-web-run")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-web-ack"));
  fireEvent.click(view.getByTestId("store-publish-web-run"));
  await waitFor(() => expect(view.getByTestId("store-publish-web-result")).toBeTruthy());
  // The row keeps a truthful, non-verified indicator for the provider that ran.
  expect(view.getByText("CLI finished")).toBeTruthy();
  expect(view.getByText(/Reported by Vercel/)).toBeTruthy();
  expect(view.getByText(/has not checked that this address is reachable/)).toBeTruthy();
});
