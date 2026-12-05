/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { NativeAccounts } from "./native-accounts";

const fixture = vi.hoisted(() => ({
  enabled: false,
  copied: false,
  models: true,
  provider: "codex" as "codex" | "claude",
  patch: vi.fn(async (patch: { providers: Record<string, { enabled: boolean }> }) => {
    fixture.enabled = patch.providers.account.enabled;
  }),
  refresh: vi.fn(async () => {}),
  setup: vi.fn(async () => ({
    installed: true,
    auth: "authenticated",
    login: "idle",
    canLogin: true,
    instructions: "",
  })),
  confirm: vi.fn(async () => false),
  installationProvider: "",
  missingTool: false,
  install: vi.fn(async () => {}),
}));
function entries() {
  return [
    {
      provider: "account",
      label: "Work",
      enabled: fixture.enabled,
      status: fixture.enabled ? "ready" : "disabled",
      models: fixture.enabled && fixture.models ? [{ id: "model" }] : [],
    },
  ];
}
const client = {
  setupProvider: fixture.setup,
  providerKeys: async () => ({
    entries: [
      {
        id: "account",
        provider: fixture.provider,
        name: "Work",
        enabled: fixture.enabled,
        kind: "cli-account",
        ...(fixture.copied ? { copiedLogin: true } : {}),
      },
    ],
  }),
};
vi.mock("@/components/ui/select-field", () => ({
  SelectField: ({
    value,
    options,
    onChange,
    label,
  }: {
    value: string | null;
    options: { id: string; value: string; label: string }[];
    onChange(value: string): void;
    label: string;
  }) => (
    <select
      aria-label={label}
      value={value ?? ""}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="" />
      {options.map((option) => (
        <option key={option.id} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  ),
}));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeClient: () => client }));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ entries: entries(), refresh: fixture.refresh }),
  fetchProvidersSnapshot: async () => ({ entries: entries() }),
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({ patchConfig: fixture.patch }),
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@/features/providers/provider-setup/use-installation", () => ({
  useProviderInstallation: (_host: string, provider: string) => {
    fixture.installationProvider = provider;
    return { canInstall: fixture.missingTool, install: fixture.install };
  },
}));
vi.mock("@/features/providers/provider-setup/local-model-guide", () => ({
  LocalModelHelp: () => null,
}));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: async () => {} }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  useUnistyles: () => ({ rt: { breakpoint: "md" } }),
  withUnistyles: () => () => null,
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({ children }: { children: React.ReactNode }) => (
    <div role="dialog">{children}</div>
  ),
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
    disabled?: boolean;
    accessibilityLabel?: string;
  }) => (
    <button type="button" disabled={disabled} onClick={onPress} aria-label={accessibilityLabel}>
      {children}
    </button>
  ),
}));
beforeEach(() => {
  vi.stubGlobal("React", React);
  fixture.enabled = false;
  fixture.models = true;
  fixture.provider = "codex";
  fixture.patch.mockClear();
  fixture.refresh.mockClear();
  fixture.setup.mockClear();
  fixture.confirm.mockClear();
  fixture.missingTool = false;
  fixture.install.mockClear();
});

test.each(["codex", "claude"] as const)(
  "a named %s account offers the tool installer before sign-in, even before snapshot metadata arrives",
  async (provider) => {
    fixture.provider = provider;
    fixture.missingTool = true;
    fixture.setup.mockResolvedValueOnce({
      installed: false,
      auth: "unknown",
      login: "idle",
      canLogin: false,
      instructions: "Missing CLI",
    });
    const view = render(<NativeAccounts serverId="host" provider={provider} />);
    fireEvent.click(await view.findByRole("button", { name: "Sign in and enable" }));
    await view.findByText("Install and continue");
    expect(fixture.installationProvider).toBe(provider);
    expect(fixture.install).not.toHaveBeenCalled();
    expect(fixture.patch).not.toHaveBeenCalled();
    expect(fixture.setup).toHaveBeenCalledWith("account", "check");
    fireEvent.click(view.getByText("Install and continue"));
    expect(fixture.install).toHaveBeenCalledOnce();
  },
);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
test.each(["codex", "claude"] as const)(
  "the production %s account row and setup sheet enable an inactive authenticated home before loading models",
  async (provider) => {
    fixture.provider = provider;
    const view = render(<NativeAccounts serverId="host" provider={fixture.provider} />);
    fireEvent.click(await view.findByRole("button", { name: "Sign in and enable" }));
    await waitFor(() =>
      expect(fixture.patch).toHaveBeenCalledWith({ providers: { account: { enabled: true } } }),
    );
    await view.findByText("Enabled");
    expect(fixture.refresh).toHaveBeenCalledWith(["account"]);
    fireEvent.click(await view.findByText("Done"));
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    expect(fixture.enabled).toBe(true);
  },
);
test("the production account setup rolls activation back when no fresh models are available", async () => {
  fixture.models = false;
  const view = render(<NativeAccounts serverId="host" provider={fixture.provider} />);
  fireEvent.click(await view.findByRole("button", { name: "Sign in and enable" }));
  await view.findByText(/PROVIDER_SETUP_FAILED/);
  expect(fixture.patch).toHaveBeenLastCalledWith({ providers: { account: { enabled: false } } });
  expect(fixture.enabled).toBe(false);
  expect(view.queryByRole("dialog")).not.toBeNull();
});

test("icon actions retain disabling and the removal confirmation", async () => {
  fixture.enabled = true;
  const calls = vi.spyOn(client, "providerKeys");
  try {
    const view = render(<NativeAccounts serverId="host" />);
    expect(await view.findByRole("button", { name: "Manage sign-in" })).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "Remove" }));
    await waitFor(() =>
      expect(fixture.confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          destructive: true,
          confirmLabel: "Remove",
        }),
      ),
    );
    expect(calls).toHaveBeenCalledTimes(1);
    fireEvent.click(view.getByRole("button", { name: "Disable" }));
    await view.findByRole("button", { name: "Sign in and enable" });
    expect(fixture.patch).toHaveBeenCalledWith({ providers: { account: { enabled: false } } });
    expect(view.queryByRole("button", { name: "Disable" })).toBeNull();
  } finally {
    calls.mockRestore();
  }
});

test("a login copied from another computer is explained and removal stays explicit", async () => {
  fixture.copied = true;
  try {
    const view = render(<NativeAccounts serverId="host" />);
    await view.findByText(/Copied from another computer/);
    expect(view.getByText(/Sign in on this computer/)).toBeTruthy();
    expect(view.queryByText(/Use account from another computer/)).toBeNull();
    // Nothing is removed until the owner presses Remove and confirms.
    expect(view.getByRole("button", { name: "Remove" })).toBeTruthy();
    expect(fixture.confirm).not.toHaveBeenCalled();
  } finally {
    fixture.copied = false;
  }
});
