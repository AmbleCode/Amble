/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { NativeAccounts } from "./native-accounts";

const fixture = vi.hoisted(() => ({
  enabled: false,
  diagnostic: "",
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
      models: fixture.enabled ? [{ id: "model" }] : [],
    },
  ];
}
const account = () => ({
  id: "account",
  provider: fixture.provider,
  name: "Work",
  enabled: fixture.enabled,
  kind: "cli-account" as const,
});
const client = {
  setupProvider: fixture.setup,
  providerKeys: vi.fn(async (input: { operation: string }) => ({
    entries: [account()],
    ...(input.operation === "verify-account" && fixture.diagnostic
      ? { diagnostic: fixture.diagnostic }
      : {}),
  })),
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
vi.mock("@/components/ui/form-field", () => ({
  Field: ({ children }: { children: React.ReactNode }) => <label>{children}</label>,
  FormTextInput: ({
    placeholder,
    onChangeText,
  }: {
    placeholder: string;
    onChangeText: (value: string) => void;
  }) => <input placeholder={placeholder} onChange={(event) => onChangeText(event.target.value)} />,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => client,
  useHostRuntimeSnapshot: () => ({
    activeConnection: { type: "directSocket", path: "/tmp/amble.sock" },
  }),
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ entries: entries(), refresh: fixture.refresh }),
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({ patchConfig: fixture.patch }),
}));
vi.mock("@/features/providers/provider-setup/use-installation", () => ({
  useProviderInstallation: (_host: string, provider: string) => {
    fixture.installationProvider = provider;
    return { canInstall: fixture.missingTool, install: fixture.install };
  },
}));
vi.mock("@/features/providers/provider-setup/local-model-guide", () => ({
  useLocalModels: () => ({ open: () => {}, sheets: null }),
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
  fixture.diagnostic = "";
  client.providerKeys.mockClear();
  fixture.provider = "codex";
  fixture.patch.mockClear();
  fixture.refresh.mockClear();
  fixture.setup.mockClear();
  fixture.confirm.mockClear();
  fixture.missingTool = false;
  fixture.install.mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function addAccount(provider: "codex" | "claude") {
  fixture.provider = provider;
  const view = render(<NativeAccounts serverId="host" provider={provider} />);
  const label = provider === "codex" ? "Codex" : "Claude";
  const add = view.getByRole("button", { name: `Add ${label} account` });
  await waitFor(() => expect((add as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(add);
  fireEvent.change(view.getByPlaceholderText("Work or Personal"), { target: { value: "Work" } });
  fireEvent.click(view.getByText("Save and sign in"));
  return view;
}

test.each(["codex", "claude"] as const)(
  "a new %s account offers the tool installer before sign-in",
  async (provider) => {
    fixture.missingTool = true;
    fixture.setup.mockResolvedValueOnce({
      installed: false,
      auth: "unknown",
      login: "idle",
      canLogin: false,
      instructions: "Missing CLI",
    });
    const view = await addAccount(provider);
    await view.findByText("Install and continue");
    expect(fixture.installationProvider).toBe(provider);
    expect(fixture.install).not.toHaveBeenCalled();
    expect(fixture.setup).toHaveBeenCalledWith("account", "check");
    fireEvent.click(view.getByText("Install and continue"));
    expect(fixture.install).toHaveBeenCalledOnce();
  },
);

test.each(["codex", "claude"] as const)(
  "a signed-in new %s account is verified by the computer",
  async (provider) => {
    await addAccount(provider);
    await waitFor(() =>
      expect(client.providerKeys).toHaveBeenCalledWith({
        operation: "verify-account",
        id: "account",
      }),
    );
    await waitFor(() => expect(fixture.refresh).toHaveBeenCalledWith(["account"]));
    expect(fixture.patch).not.toHaveBeenCalled();
  },
);

test("a failed verification keeps the sign-in sheet open", async () => {
  fixture.diagnostic = "PROVIDER_ACCOUNT_SAVE_FAILED";
  const view = await addAccount("codex");
  await view.findByText(/PROVIDER_SETUP_FAILED|PROVIDER_ACCOUNT_SAVE_FAILED/);
  expect(view.queryByRole("dialog")).not.toBeNull();
  expect(fixture.refresh).not.toHaveBeenCalled();
});
