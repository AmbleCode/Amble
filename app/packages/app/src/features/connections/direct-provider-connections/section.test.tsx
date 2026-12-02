/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";
import { DirectProviderConnections, ProviderKeySetupSheet } from "./section";
import { forgetKeySave, pendingKeySave } from "./key-form-save";
Object.assign(globalThis, { React });

const fixture = vi.hoisted(() => ({
  saved: [] as { id: string; provider: string; name: string; enabled: boolean }[],
  sources: undefined as string[] | undefined,
  calls: [] as unknown[],
  connected: true,
  supported: true,
  owner: true,
  unified: false,
  nativeAccounts: undefined as string[] | undefined,
  confirm: vi.fn(async () => true),
  refresh: vi.fn(async () => {}),
  setup: vi.fn(
    async (_id: string, _action: string): Promise<ProviderSetupState> => ({
      installed: true,
      auth: "authenticated",
      login: "idle",
      canLogin: false,
      instructions: "API key accepted",
    }),
  ),
  patch: vi.fn(
    async (patch: { providers: Record<string, { enabled: boolean }> }): Promise<void> => {
      fixture.saved = fixture.saved.map((entry) => ({
        ...entry,
        ...patch.providers[entry.id],
      }));
    },
  ),
  client: null as null | {
    providerKeys: (input: Record<string, string>) => Promise<{ entries: unknown[] }>;
    setupProvider?: (id: string, action: string) => Promise<ProviderSetupState>;
  },
}));
fixture.client = {
  setupProvider: (id, action) => fixture.setup(id, action) as Promise<ProviderSetupState>,
  providerKeys: async (input: Record<string, string>) => {
    fixture.calls.push(input);
    if (input.operation === "save")
      fixture.saved = [
        {
          id: "direct-key-work",
          provider: input.provider as "codex",
          name: input.name,
          enabled: false,
        },
      ];
    if (input.operation === "edit")
      fixture.saved = fixture.saved.map((entry) =>
        entry.id === input.id
          ? { ...entry, name: input.name, ...(input.apiKey ? { enabled: false } : {}) }
          : entry,
      );
    return { entries: fixture.saved, sources: fixture.sources };
  },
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
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeIsConnected: () => fixture.connected,
  useHostRuntimeClient: () => fixture.client,
}));
vi.mock("@/runtime/host-features", () => ({
  useHostFeature: (_: string, feature: string) =>
    (feature === "providerKeys" || feature === "localModelCatalog") && fixture.supported,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          serverInfo: {
            permissions: fixture.owner ? ["daemon.manage"] : [],
            features: { providerNativeAccounts: fixture.nativeAccounts },
          },
        },
        other: { serverInfo: { permissions: fixture.owner ? ["daemon.manage"] : [] } },
      },
    }),
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  fetchProvidersSnapshot: async () => ({
    entries: fixture.saved.map((entry) => ({
      provider: entry.id,
      enabled: entry.enabled,
      status: "ready",
      models: [{ id: "key-model" }],
    })),
  }),
  useProvidersSnapshot: () => ({
    entries: [
      { provider: "codex", label: "Codex CLI", status: "ready", models: [{ id: "gpt" }] },
      { provider: "amble-routing", label: "Amble Routing", status: "unavailable", models: [] },
    ],
    refresh: fixture.refresh,
  }),
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({ patchConfig: fixture.patch }),
}));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
  }: {
    children: React.ReactNode;
    onPress?: () => void;
    disabled?: boolean;
  }) => (
    <button type="button" onClick={onPress} disabled={disabled}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({ children }: { children: React.ReactNode }) => (
    <div role="dialog">{children}</div>
  ),
}));
vi.mock("@/components/ui/form-field", () => ({
  Field: ({ label, children }: { label: string; children: React.ReactNode }) => (
    <label>
      {label}
      {children}
    </label>
  ),
  FormTextInput: ({
    initialValue,
    editable,
    onChangeText,
    placeholder,
  }: {
    initialValue?: string;
    editable?: boolean;
    onChangeText: (value: string) => void;
    placeholder: string;
  }) => {
    const change = React.useCallback(
      (event: React.ChangeEvent<HTMLInputElement>) => onChangeText(event.target.value),
      [onChangeText],
    );
    return (
      <input
        defaultValue={initialValue}
        readOnly={editable === false}
        placeholder={placeholder}
        onChange={change}
      />
    );
  },
}));
vi.mock("@/features/models/local-models", async () => ({
  groupLocalModelProviders: (await import("@/features/models/local-models/provider-groups"))
    .groupLocalModelProviders,
  LocalModelsSheet: () => <div>Compatible endpoint</div>,
}));
vi.mock("@/features/providers/provider-setup", () => ({
  ProviderSetupSheet: ({
    provider,
    installationProvider,
    onAuthenticated,
    onClose,
  }: {
    provider: string;
    installationProvider?: string;
    onAuthenticated?: () => Promise<void>;
    onClose: () => void;
  }) => {
    const complete = React.useCallback(() => void onAuthenticated?.(), [onAuthenticated]);
    return (
      <div>
        <span>Native setup</span>
        <span>
          {provider}/{installationProvider}
        </span>
        <button type="button" onClick={complete}>
          Complete tool setup
        </button>
        <button type="button" onClick={onClose}>
          Close tool setup
        </button>
      </div>
    );
  },
}));
// The real list needs a host pool; this one reports the one-list layout and shows its CLI choices.
vi.mock("@/features/providers/credential-pool", () => ({
  CredentialPoolSection: ({
    screen,
  }: {
    screen?: { onUnified(): void; flows: { cliAgents: { id: string; label: string }[] } };
  }) => {
    const onUnified = screen?.onUnified;
    React.useEffect(() => {
      if (fixture.unified) onUnified?.();
    }, [onUnified]);
    if (!fixture.unified) return null;
    return (
      <div>
        Accounts and keys
        {screen?.flows.cliAgents.map((agent) => (
          <span key={agent.id}>{`Sign in with the ${agent.label} CLI`}</span>
        ))}
      </div>
    );
  },
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: () => fixture.confirm() }));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  useUnistyles: () => ({ rt: { breakpoint: "lg" }, theme: { colors: { foreground: "#fff" } } }),
  withUnistyles: (Component: React.ElementType) => Component,
}));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  for (const scope of ["host", "other"]) {
    const pending = pendingKeySave(scope);
    if (pending) forgetKeySave(scope, pending);
  }
  fixture.saved = [];
  fixture.sources = undefined;
  fixture.calls = [];
  fixture.connected = true;
  fixture.supported = true;
  fixture.owner = true;
  fixture.unified = false;
  fixture.nativeAccounts = undefined;
  fixture.refresh.mockReset().mockResolvedValue(undefined);
  fixture.setup.mockReset().mockResolvedValue({
    installed: true,
    auth: "authenticated",
    login: "idle",
    canLogin: false,
    instructions: "API key accepted",
  });
  fixture.patch.mockClear();
  fixture.confirm.mockReset().mockResolvedValue(true);
});

test("a hung key verification releases busy state with a visible error and an aborted activation signal", async () => {
  let signal: AbortSignal | undefined;
  let finish!: () => void;
  const onKeyReady = vi.fn((_entry: unknown, pendingSignal?: AbortSignal) => {
    signal = pendingSignal;
    return new Promise<void>((resolve) => {
      finish = resolve;
    });
  });
  const onClose = vi.fn();
  const view = render(
    <ProviderKeySetupSheet
      serverId="host"
      initialProvider="codex"
      onKeyReady={onKeyReady}
      onClose={onClose}
    />,
  );
  fireEvent.change(await view.findByLabelText("Key name"), { target: { value: "Work" } });
  fireEvent.change(view.getByLabelText("API key"), { target: { value: "fixture" } });
  vi.useFakeTimers();
  await act(async () => fireEvent.click(view.getByText("Save and check key")));
  expect(onKeyReady).toHaveBeenCalledTimes(1);
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(view.getByText(/The key could not be verified/)).toBeTruthy();
  expect(
    (view.getByText("Save and check key").closest("button") as HTMLButtonElement).disabled,
  ).toBe(false);
  expect(signal?.aborted).toBe(true);
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => finish());
  expect(onClose).not.toHaveBeenCalled();
  expect((view.getByLabelText("Key name") as HTMLInputElement).value).toBe("Work");
  // The create is saved. The form switches to an edit with a blank key so a
  // later Save can only re-check or replace the entry, never create a duplicate.
  expect((view.getByLabelText("API key") as HTMLInputElement).value).toBe("");
  expect(view.getByLabelText("API key").getAttribute("placeholder")).toBe(
    "Leave blank to keep current key",
  );
});

test("a timed out verification retries as an edit and never creates a second key", async () => {
  let finishFirst!: () => void;
  const onKeyReady = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishFirst = resolve;
        }),
    )
    .mockResolvedValueOnce(undefined);
  const onClose = vi.fn();
  const view = render(
    <ProviderKeySetupSheet
      serverId="host"
      initialProvider="codex"
      onKeyReady={onKeyReady}
      onClose={onClose}
    />,
  );
  fireEvent.change(await view.findByLabelText("Key name"), { target: { value: "Work" } });
  fireEvent.change(view.getByLabelText("API key"), { target: { value: "fixture" } });
  vi.useFakeTimers();
  await act(async () => fireEvent.click(view.getByText("Save and check key")));
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(view.getByText(/The key could not be verified/)).toBeTruthy();
  await act(async () => finishFirst());
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.change(view.getByLabelText("API key"), { target: { value: "replacement" } });
  await act(async () => fireEvent.click(view.getByText("Save and check key")));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(
    fixture.calls.filter((call) => (call as { operation: string }).operation === "save"),
  ).toHaveLength(1);
  expect(
    fixture.calls.filter((call) => (call as { operation: string }).operation === "edit"),
  ).toHaveLength(1);
  expect(fixture.calls).toContainEqual(
    expect.objectContaining({
      operation: "edit",
      id: "direct-key-work",
      name: "Work",
      apiKey: "replacement",
    }),
  );
});

test("an unknown edit never verifies the old credential or claims the new key saved", async () => {
  const original = fixture.client;
  fixture.sources = ["claude", "codex"];
  fixture.saved = [{ id: "direct-key-work", provider: "codex", name: "Work", enabled: true }];
  const calls: { operation: string; id?: string; apiKey?: string }[] = [];
  let editCalls = 0;
  let finishLate!: (value: { entries: unknown[] }) => void;
  fixture.client = {
    providerKeys: async (input) => {
      calls.push(input as { operation: string; id?: string; apiKey?: string });
      if (input.operation === "list") return { entries: fixture.saved, sources: fixture.sources };
      if (input.operation === "edit" && editCalls++ === 0)
        return new Promise((resolve) => {
          finishLate = resolve;
        });
      if (input.operation === "edit") {
        fixture.saved = fixture.saved.map((entry) =>
          entry.id === input.id
            ? { ...entry, name: input.name, ...(input.apiKey ? { enabled: false } : {}) }
            : entry,
        );
        return { entries: fixture.saved, sources: fixture.sources };
      }
      return { entries: fixture.saved, sources: fixture.sources };
    },
  };
  const onKeySaved = vi.fn(async () => {});
  const onKeyReady = vi.fn(async () => {});
  const onClose = vi.fn();
  try {
    const view = render(
      <DirectProviderConnections
        serverId="host"
        onKeySaved={onKeySaved}
        onKeyReady={onKeyReady}
        onClose={onClose}
      />,
    );
    await view.findByText("1 key saved on this computer");
    fireEvent.click(view.getByRole("button", { name: "OpenAI API keys" }));
    fireEvent.click(view.getByText("Edit"));
    fireEvent.change(view.getByPlaceholderText("Leave blank to keep current key"), {
      target: { value: "replacement" },
    });
    vi.useFakeTimers();
    await act(async () => fireEvent.click(view.getByText("Save and check key")));
    await act(async () => vi.advanceTimersByTimeAsync(30_000));
    expect(view.getAllByText(/The save result is unknown/).length).toBeGreaterThan(0);
    // The late write settles, but the host only lists the old entry.
    await act(async () => finishLate({ entries: fixture.saved }));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(onKeySaved).toHaveBeenCalledTimes(1);
    expect(onKeyReady).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(view.getByText("Check save result")));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(view.getAllByText(/edit could not be confirmed/).length).toBeGreaterThan(0);
    expect(onKeyReady).not.toHaveBeenCalled();
    expect(calls.filter((call) => call.operation === "save")).toHaveLength(0);
    // Retry is another edit of the same entry, not a new create.
    await act(async () => fireEvent.click(view.getByText("Save and check key")));
    expect(calls.filter((call) => call.operation === "edit")).toHaveLength(2);
    expect(onKeyReady).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  } finally {
    fixture.client = original;
  }
});

test("a timed out key save still retires a late profile without starting verification", async () => {
  const original = fixture.client;
  let finish!: (value: { entries: unknown[] }) => void;
  fixture.client = {
    providerKeys: async (input) =>
      input.operation === "list"
        ? { entries: [] }
        : new Promise((resolve) => {
            finish = resolve;
          }),
  };
  const onKeySaved = vi.fn(async () => {});
  const onKeyReady = vi.fn(async () => {});
  try {
    const view = render(
      <ProviderKeySetupSheet
        serverId="host"
        initialProvider="codex"
        onKeySaved={onKeySaved}
        onKeyReady={onKeyReady}
        onClose={vi.fn()}
      />,
    );
    fireEvent.change(await view.findByLabelText("Key name"), { target: { value: "Work" } });
    fireEvent.change(view.getByLabelText("API key"), { target: { value: "fixture" } });
    vi.useFakeTimers();
    await act(async () => fireEvent.click(view.getByText("Save and check key")));
    await act(async () => vi.advanceTimersByTimeAsync(30_000));
    expect(view.getByText(/The save result is unknown/)).toBeTruthy();
    await act(async () =>
      finish({
        entries: [{ id: "direct-key-work", provider: "codex", name: "Work", enabled: true }],
      }),
    );
    expect(onKeySaved).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "direct-key-work" }),
    );
    expect(onKeyReady).not.toHaveBeenCalled();
  } finally {
    fixture.client = original;
  }
});

test("unknown direct saves check the original inventory identity before verification and never repeat the write", async () => {
  const original = fixture.client;
  let entries: { id: string; provider: string; name: string; enabled: boolean }[] = [];
  let finish!: (value: { entries: typeof entries }) => void;
  const calls: string[] = [];
  fixture.client = {
    providerKeys: async (input) => {
      calls.push(input.operation);
      return input.operation === "list"
        ? { entries }
        : new Promise((resolve) => {
            finish = resolve;
          });
    },
  };
  const onKeySaved = vi.fn(async () => {});
  const onKeyReady = vi.fn(async () => {});
  const onClose = vi.fn();
  try {
    const view = render(
      <ProviderKeySetupSheet
        serverId="host"
        initialProvider="codex"
        onKeySaved={onKeySaved}
        onKeyReady={onKeyReady}
        onClose={onClose}
      />,
    );
    fireEvent.change(await view.findByLabelText("Key name"), { target: { value: "Work" } });
    fireEvent.change(view.getByLabelText("API key"), { target: { value: "fixture" } });
    vi.useFakeTimers();
    await act(async () => fireEvent.click(view.getByText("Save and check key")));
    await act(async () => vi.advanceTimersByTimeAsync(30_000));
    await act(async () => fireEvent.click(view.getByText("Check save result")));
    expect(view.getByText(/save is still finishing/)).toBeTruthy();
    entries = [{ id: "other", provider: "claude", name: "Work", enabled: false }];
    await act(async () =>
      finish({
        entries: [{ id: "direct-key-work", provider: "codex", name: "Work", enabled: false }],
      }),
    );
    expect(onKeyReady).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(view.getByText("Check save result")));
    expect(view.getByText(/save result is still unknown/)).toBeTruthy();
    expect(onKeyReady).not.toHaveBeenCalled();
    entries = [{ id: "wrong-profile", provider: "codex", name: "Work", enabled: false }];
    await act(async () => fireEvent.click(view.getByText("Check save result")));
    expect(view.getByText(/save result is still unknown/)).toBeTruthy();
    expect(onKeyReady).not.toHaveBeenCalled();
    entries = [{ id: "direct-key-work", provider: "codex", name: "Work", enabled: false }];
    await act(async () => fireEvent.click(view.getByText("Check save result")));
    expect(calls.filter((operation) => operation === "save")).toHaveLength(1);
    expect(onKeyReady).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  } finally {
    fixture.client = original;
  }
});

test("cancel before a save response retains unknown metadata across unmount and reopen", async () => {
  const original = fixture.client;
  const calls: string[] = [];
  let finish!: (value: { entries: unknown[] }) => void;
  const entry = { id: "direct-key-work", provider: "codex", name: "Work", enabled: false };
  fixture.client = {
    providerKeys: async (input) => {
      calls.push(input.operation);
      return input.operation === "list"
        ? { entries: [entry] }
        : new Promise((resolve) => {
            finish = resolve;
          });
    },
  };
  const onKeySaved = vi.fn(async () => {});
  const onKeyReady = vi.fn(async () => {});
  const onClose = vi.fn();
  try {
    const props = {
      serverId: "host",
      initialProvider: "codex" as const,
      onKeySaved,
      onKeyReady,
      onClose,
    };
    const first = render(<ProviderKeySetupSheet {...props} />);
    fireEvent.change(await first.findByLabelText("Key name"), { target: { value: "Work" } });
    fireEvent.change(first.getByLabelText("API key"), { target: { value: "fixture" } });
    await act(async () => fireEvent.click(first.getByText("Save and check key")));
    fireEvent.click(first.getByText("Cancel"));
    first.unmount();
    const otherHost = render(<ProviderKeySetupSheet {...props} serverId="other" />);
    await otherHost.findByText("Save and check key");
    expect(otherHost.queryByText("Check save result")).toBeNull();
    expect((otherHost.getByLabelText("Key name") as HTMLInputElement).value).toBe("");
    otherHost.unmount();
    const reopened = render(<ProviderKeySetupSheet {...props} />);
    await reopened.findByText("Check save result");
    const nameInput = reopened.getByLabelText("Key name") as HTMLInputElement;
    const keyInput = reopened.getByLabelText("API key") as HTMLInputElement;
    expect(nameInput.value).toBe("Work");
    expect(nameInput.readOnly).toBe(true);
    expect(keyInput.value).toBe("");
    expect(keyInput.readOnly).toBe(true);
    expect(Object.keys(pendingKeySave("host")!).sort()).toEqual([
      "editing",
      "finished",
      "id",
      "name",
      "provider",
    ]);
    await act(async () => fireEvent.click(reopened.getByText("Check save result")));
    expect(reopened.getByText(/save is still finishing/)).toBeTruthy();
    await act(async () => finish({ entries: [entry] }));
    expect(onKeyReady).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(reopened.getByText("Check save result")));
    expect(calls.filter((operation) => operation === "save")).toHaveLength(1);
    expect(onKeyReady).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(pendingKeySave("host")).toBeNull();
  } finally {
    fixture.client = original;
  }
});

test("a hung refresh after Settings save reports the saved result and releases controls", async () => {
  fixture.refresh.mockImplementationOnce(() => new Promise<void>(() => {}));
  const view = render(<DirectProviderConnections serverId="host" />);
  await view.findByRole("button", { name: "OpenAI API keys" });
  fireEvent.click(view.getByRole("button", { name: "OpenAI API keys" }));
  fireEvent.click(view.getByText("Add API key"));
  fireEvent.change(view.getByPlaceholderText("For example, Work"), { target: { value: "Work" } });
  fireEvent.change(view.getByPlaceholderText("Paste a key"), { target: { value: "fixture" } });
  vi.useFakeTimers();
  await act(async () => fireEvent.click(view.getByText("Save key")));
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(view.getByText(/Key saved. Could not refresh models/)).toBeTruthy();
  expect((view.getByText("Add API key").closest("button") as HTMLButtonElement).disabled).toBe(
    false,
  );
  expect(fixture.saved).toHaveLength(1);
  expect(fixture.saved[0]?.enabled).toBe(true);
});

test("a connection change while the host confirms a save still closes the form and clears busy", async () => {
  const original = fixture.client;
  let release: (() => void) | undefined;
  fixture.client = {
    ...original!,
    providerKeys: async (input: Record<string, string>) => {
      if (input.operation !== "save") return original!.providerKeys(input);
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return original!.providerKeys(input);
    },
  };
  try {
    const view = render(<DirectProviderConnections serverId="host" />);
    await view.findByRole("button", { name: "OpenAI API keys" });
    fireEvent.click(view.getByRole("button", { name: "OpenAI API keys" }));
    fireEvent.click(view.getByText("Add API key"));
    fireEvent.change(view.getByPlaceholderText("For example, Work"), { target: { value: "Work" } });
    fireEvent.change(view.getByPlaceholderText("Paste a key"), { target: { value: "fixture" } });
    await act(async () => fireEvent.click(view.getByText("Save key")));
    await waitFor(() => expect(release).toBeDefined());
    // The snapshot/config refresh after a write can flicker the connection; the
    // section re-runs its list load but the in-flight save must stay owned.
    fixture.connected = false;
    view.rerender(<DirectProviderConnections serverId="host" />);
    fixture.connected = true;
    view.rerender(<DirectProviderConnections serverId="host" />);
    await act(async () => release?.());
    await waitFor(() => expect(view.queryByText("Save key")).toBeNull());
    expect((view.getByText("Add API key").closest("button") as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect(fixture.saved).toHaveLength(1);
    expect(
      fixture.calls.filter((call) => (call as { operation?: string }).operation === "save"),
    ).toHaveLength(1);
  } finally {
    fixture.client = original;
  }
});

test.each(["opencode-zen", "opencode-go"])(
  "OpenCode picks %s and leaves a saved unverified key open and inactive",
  async (source) => {
    fixture.sources = ["claude", "codex", "opencode-zen", "opencode-go", "groq"];
    const onKeyReady = vi.fn(async () => "unverified" as const);
    const onKeySaved = vi.fn(async () => {});
    const onClose = vi.fn();
    const view = render(
      <ProviderKeySetupSheet
        serverId="host"
        initialProvider="opencode"
        onKeyReady={onKeyReady}
        onKeySaved={onKeySaved}
        onClose={onClose}
      />,
    );
    const label = source === "opencode-go" ? "OpenCode Go" : "OpenCode Zen";
    const choice = await view.findByRole("button", { name: `Select ${label}` });
    expect(view.getByRole("button", { name: "Select OpenCode Zen" })).toBeTruthy();
    expect(view.getByRole("button", { name: "Select OpenCode Go" })).toBeTruthy();
    expect(view.queryByRole("button", { name: "Select Groq" })).toBeNull();
    fireEvent.change(view.getByLabelText("Key name"), { target: { value: "Work" } });
    fireEvent.change(view.getByLabelText("API key"), { target: { value: "invalid-key" } });
    fireEvent.click(choice);
    fireEvent.click(view.getByText("Save key"));
    await view.findByText(/Key saved, unverified/);
    expect(fixture.calls).toContainEqual(
      expect.objectContaining({
        operation: "save",
        provider: source,
        name: "Work",
        apiKey: "invalid-key",
      }),
    );
    expect(onKeySaved.mock.invocationCallOrder[0]).toBeLessThan(
      onKeyReady.mock.invocationCallOrder[0]!,
    );
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(view.getByText("Done"));
    expect(onClose).toHaveBeenCalledTimes(1);
  },
);

test("Pi key setup filters sources by the host and keeps other agents out", async () => {
  fixture.sources = ["claude", "codex", "opencode-zen", "groq", "openrouter"];
  const onKeyReady = vi.fn(async () => {});
  const onClose = vi.fn();
  const view = render(
    <ProviderKeySetupSheet
      serverId="host"
      initialProvider="pi"
      onKeyReady={onKeyReady}
      onClose={onClose}
    />,
  );
  await view.findByRole("button", { name: "Select Groq" });
  expect(view.getByRole("button", { name: "Select OpenRouter" })).toBeTruthy();
  expect(view.queryByRole("button", { name: "Select OpenCode Zen" })).toBeNull();
  expect(view.queryByRole("button", { name: "Select Anthropic" })).toBeNull();
});

test("an older host cannot save an expanded source from a focused form", async () => {
  const onKeyReady = vi.fn(async () => {});
  const onClose = vi.fn();
  const view = render(
    <ProviderKeySetupSheet
      serverId="host"
      initialProvider="opencode"
      onKeyReady={onKeyReady}
      onClose={onClose}
    />,
  );
  await view.findByText(/does not support API keys for this agent/);
  expect(view.queryByRole("button", { name: "Select OpenCode Go" })).toBeNull();
  expect((view.getByText("Save key").closest("button") as HTMLButtonElement).disabled).toBe(true);
});

test("closing a pending key save still retires the saved profile on its original computer", async () => {
  const original = fixture.client;
  let finish!: (value: { entries: unknown[] }) => void;
  fixture.client = {
    providerKeys: async (input) =>
      input.operation === "list"
        ? { entries: [] }
        : new Promise((resolve) => {
            finish = resolve;
          }),
  };
  const onKeySaved = vi.fn(async () => {});
  const onKeyReady = vi.fn(async () => {});
  const onClose = vi.fn();
  try {
    const view = render(
      <ProviderKeySetupSheet
        serverId="host"
        initialProvider="codex"
        onKeySaved={onKeySaved}
        onKeyReady={onKeyReady}
        onClose={onClose}
      />,
    );
    fireEvent.change(await view.findByLabelText("Key name"), { target: { value: "Work" } });
    fireEvent.change(view.getByLabelText("API key"), { target: { value: "secret" } });
    fireEvent.click(view.getByText("Save and check key"));
    fireEvent.click(view.getByText("Cancel"));
    await act(async () =>
      finish({
        entries: [{ id: "direct-key-work", provider: "codex", name: "Work", enabled: true }],
      }),
    );
    expect(onKeySaved).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "direct-key-work" }),
    );
    expect(onKeyReady).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  } finally {
    fixture.client = original;
  }
});

test("onboarding reuses the key form and waits for verification before closing", async () => {
  let complete!: () => void;
  const onKeyReady = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        complete = resolve;
      }),
  );
  const onClose = vi.fn();
  const view = render(
    <ProviderKeySetupSheet
      serverId="host"
      initialProvider="codex"
      onKeyReady={onKeyReady}
      onClose={onClose}
    />,
  );
  fireEvent.change(await view.findByLabelText("Key name"), { target: { value: "Work" } });
  fireEvent.change(view.getByLabelText("API key"), { target: { value: "secret" } });
  fireEvent.click(view.getByText("Save and check key"));
  await waitFor(() =>
    expect(onKeyReady).toHaveBeenCalledWith(
      expect.objectContaining({ id: "direct-key-work", provider: "codex" }),
      expect.any(AbortSignal),
    ),
  );
  expect(onClose).not.toHaveBeenCalled();
  complete();
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(view.queryByText("Native setup")).toBeNull();
});

test("a failed key check keeps the form open for replacement without another login", async () => {
  const onKeyReady = vi
    .fn()
    .mockRejectedValueOnce(new Error("private-key failure"))
    .mockResolvedValue(undefined);
  const onClose = vi.fn();
  const view = render(
    <ProviderKeySetupSheet
      serverId="host"
      initialProvider="codex"
      onKeyReady={onKeyReady}
      onClose={onClose}
    />,
  );
  fireEvent.change(await view.findByLabelText("Key name"), { target: { value: "Work" } });
  fireEvent.change(view.getByLabelText("API key"), { target: { value: "bad-key" } });
  fireEvent.click(view.getByText("Save and check key"));
  await view.findByText(/The key could not be verified/);
  expect(onClose).not.toHaveBeenCalled();
  expect(view.queryByText(/private-key failure/)).toBeNull();
  // The first save persisted. Replacement must edit that entry, not create a
  // second key with the same name.
  expect((view.getByLabelText("API key") as HTMLInputElement).value).toBe("");
  fireEvent.change(view.getByLabelText("API key"), { target: { value: "replacement" } });
  fireEvent.click(view.getByText("Save and check key"));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(
    fixture.calls.filter((call) => (call as { operation: string }).operation === "save"),
  ).toHaveLength(1);
  expect(fixture.calls).toContainEqual(
    expect.objectContaining({
      operation: "edit",
      id: "direct-key-work",
      apiKey: "replacement",
    }),
  );
});

test("Settings turns a new key on at once, and it can still be disabled and re-verified without CLI login", async () => {
  const view = render(<DirectProviderConnections serverId="host" />);
  expect(view.getByRole("button", { name: "OpenAI API keys" })).toBeTruthy();
  expect(view.queryByText("Agent software and accounts")).toBeNull();
  expect(view.queryByText(/sign in to gateway/i)).toBeNull();
  expect(view.queryByText("Add API key")).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "OpenAI API keys" }));
  await waitFor(() => expect(view.getByText("Ready")).toBeTruthy());
  expect(view.getByText("Not checked yet")).toBeTruthy();
  expect(view.queryByText("Manage agent account")).toBeNull();
  fireEvent.click(view.getByText("Add API key"));
  fireEvent.change(view.getByPlaceholderText("For example, Work"), { target: { value: "Work" } });
  fireEvent.change(view.getByPlaceholderText("Paste a key"), { target: { value: "secret" } });
  fireEvent.click(view.getByText("Save key"));
  await waitFor(() => expect(view.getByText("Work")).toBeTruthy());
  expect(view.getByText("1 key saved on this computer")).toBeTruthy();
  expect(fixture.calls).toContainEqual(
    expect.objectContaining({ operation: "save", provider: "codex" }),
  );
  expect(fixture.calls.some((call) => (call as { operation: string }).operation === "save")).toBe(
    true,
  );
  await waitFor(() => expect(fixture.refresh).toHaveBeenCalled());
  expect(fixture.saved[0]?.enabled).toBe(true);
  expect(fixture.patch).toHaveBeenCalledExactlyOnceWith({
    providers: { "direct-key-work": { enabled: true } },
  });
  expect(fixture.setup).not.toHaveBeenCalled();
  await view.findByText("Disable");
  fireEvent.click(view.getByText("Disable"));
  await view.findByText("Verify and enable");
  expect(fixture.saved[0]?.enabled).toBe(false);
  fireEvent.click(view.getByText("Verify and enable"));
  await waitFor(() => expect(fixture.saved[0]?.enabled).toBe(true));
  expect(fixture.setup).toHaveBeenCalledExactlyOnceWith("direct-key-work", "check");
  await view.findByText("Disable");
  fireEvent.click(view.getByText("Disable"));
  await view.findByText("Verify and enable");
  expect(fixture.saved[0]?.enabled).toBe(false);
});

test("Connections offers only API keys and the CLI's own account setup", async () => {
  const view = render(<DirectProviderConnections serverId="host" />);
  expect(view.getByRole("button", { name: "Add provider key" })).toBeTruthy();
  // Amble Routing is a list over saved connections, not an agent account to manage here.
  expect(view.queryByText("Amble Routing")).toBeNull();
  expect(view.queryByRole("button", { name: "Connect compatible endpoint" })).toBeNull();
  expect(view.queryByRole("button", { name: "Add endpoint" })).toBeNull();
  expect(view.queryByRole("button", { name: /Add (Codex|Claude) account/ })).toBeNull();
  expect(view.queryByText(/sign-in accounts/i)).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "OpenAI API keys" }));
  await view.findByText("Ready");
  expect(view.getByRole("button", { name: "Add API key" })).toBeTruthy();
  expect(view.queryByRole("button", { name: "Manage agent account" })).toBeNull();
  expect(view.queryByRole("button", { name: /Add (Codex|Claude) account/ })).toBeNull();
  expect(view.queryByRole("button", { name: "Sign in and enable" })).toBeNull();
  expect(view.queryByRole("button", { name: "Rename" })).toBeNull();
  expect(view.queryByRole("button", { name: "Remove" })).toBeNull();
  expect(view.queryByText(/sign-in accounts/i)).toBeNull();
});

test("the key form keeps No matching provider without a duplicate endpoint action", async () => {
  const view = render(<DirectProviderConnections serverId="host" />);
  fireEvent.click(view.getByText("Add provider key"));
  fireEvent.change(view.getByPlaceholderText("Search providers or Pi"), {
    target: { value: "no-such-provider" },
  });
  await view.findByText("No matching provider.");
  expect(view.queryByRole("button", { name: "Connect compatible endpoint" })).toBeNull();
});

test("Settings rejected keys remain inactive and can retry verification", async () => {
  fixture.saved = [{ id: "direct-key-work", provider: "codex", name: "Work", enabled: false }];
  fixture.setup.mockResolvedValueOnce({
    installed: true,
    auth: "required",
    login: "idle",
    canLogin: false,
    instructions: "PROVIDER_KEY_INVALID",
  });
  const view = render(<DirectProviderConnections serverId="host" />);
  await view.findByText("1 key saved on this computer");
  fireEvent.click(view.getByRole("button", { name: "OpenAI API keys" }));
  fireEvent.click(view.getByText("Verify and enable"));
  await view.findByText(/The key could not be verified/);
  expect(fixture.saved[0]?.enabled).toBe(false);
  expect(fixture.refresh).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("Verify and enable"));
  await view.findByText("Disable");
  expect(fixture.saved[0]?.enabled).toBe(true);
  expect(fixture.setup.mock.calls.every((call) => call[1] === "check")).toBe(true);
});

test("a saved key missing its CLI opens the managed tool setup and verifies the same key afterward", async () => {
  fixture.saved = [{ id: "direct-key-work", provider: "codex", name: "Work", enabled: false }];
  fixture.setup.mockResolvedValueOnce({
    installed: false,
    auth: "unknown",
    login: "idle",
    canLogin: false,
    instructions: "Missing tool",
  });
  const view = render(<DirectProviderConnections serverId="host" />);
  await view.findByText("1 key saved on this computer");
  fireEvent.click(view.getByRole("button", { name: "OpenAI API keys" }));
  fireEvent.click(view.getByText("Verify and enable"));
  await view.findByText("direct-key-work/codex");
  expect(fixture.saved[0]?.enabled).toBe(false);
  expect(view.queryByText(/The key could not be verified/)).toBeNull();
  fireEvent.click(view.getByText("Complete tool setup"));
  await waitFor(() => expect(fixture.saved[0]?.enabled).toBe(true));
  expect(fixture.setup).toHaveBeenCalledTimes(2);
  expect(
    fixture.setup.mock.calls.every(
      ([id, action]) => id === "direct-key-work" && action === "check",
    ),
  ).toBe(true);
  fireEvent.click(view.getByText("Close tool setup"));
  expect(view.queryByText("Native setup")).toBeNull();
  expect(view.getByText("Work")).toBeTruthy();
});

test.each(["resolved", "rejected"])(
  "Settings host change rolls back activation when its pending catalog is %s",
  async (outcome) => {
    fixture.saved = [{ id: "direct-key-work", provider: "codex", name: "Work", enabled: false }];
    let finish!: () => void;
    let fail!: (error: Error) => void;
    fixture.refresh.mockImplementationOnce(
      () =>
        new Promise<void>((resolve, reject) => {
          finish = resolve;
          fail = reject;
        }),
    );
    const view = render(<DirectProviderConnections serverId="host" />);
    await view.findByText("1 key saved on this computer");
    fireEvent.click(view.getByRole("button", { name: "OpenAI API keys" }));
    fireEvent.click(view.getByText("Verify and enable"));
    await waitFor(() => expect(fixture.refresh).toHaveBeenCalledOnce());
    expect(fixture.saved[0]?.enabled).toBe(true);
    view.rerender(<DirectProviderConnections serverId="other" />);
    await act(async () => {
      if (outcome === "resolved") finish();
      else fail(new Error("PROVIDER_KEY_CHECK_FAILED"));
    });
    await waitFor(() => expect(fixture.saved[0]?.enabled).toBe(false));
    expect(fixture.patch).toHaveBeenLastCalledWith({
      providers: { "direct-key-work": { enabled: false } },
    });
    expect(view.queryByText(/The key could not be verified/)).toBeNull();
  },
);

test("Settings unsupported proof sources are turned on at once and stay unverified without a verify action", async () => {
  fixture.sources = ["claude", "codex", "opencode-go"];
  const view = render(<DirectProviderConnections serverId="host" />);
  await view.findByText("Ready");
  fireEvent.click(view.getByText("Add provider key"));
  fireEvent.click(view.getByRole("button", { name: "Select OpenCode Go" }));
  fireEvent.change(view.getByPlaceholderText("For example, Work"), { target: { value: "Go" } });
  fireEvent.change(view.getByPlaceholderText("Paste a key"), { target: { value: "unverified" } });
  fireEvent.click(view.getByText("Save key"));
  await view.findByRole("button", { name: "OpenCode accounts" });
  fireEvent.click(view.getByRole("button", { name: "OpenCode accounts" }));
  expect(view.getByText(/Enabled · Key unverified/)).toBeTruthy();
  expect(view.queryByText("Verify and enable")).toBeNull();
  expect(fixture.saved[0]?.enabled).toBe(true);
  expect(fixture.setup).not.toHaveBeenCalled();
  expect(fixture.patch).toHaveBeenCalledExactlyOnceWith({
    providers: { "direct-key-work": { enabled: true } },
  });
});

test("OpenCode accounts keep Go and Zen in separate buckets and add into the chosen one", async () => {
  fixture.sources = ["claude", "codex", "opencode-go", "opencode-zen"];
  fixture.saved = [
    { id: "go-one", provider: "opencode-go", name: "Go One", enabled: true },
    { id: "zen-one", provider: "opencode-zen", name: "Zen One", enabled: true },
  ];
  const view = render(<DirectProviderConnections serverId="host" />);
  await view.findByRole("button", { name: "OpenCode accounts" });
  fireEvent.click(view.getByRole("button", { name: "OpenCode accounts" }));
  expect(view.getByText("OpenCode Go")).toBeTruthy();
  expect(view.getByText("OpenCode Zen")).toBeTruthy();
  expect(view.getByText("Go One")).toBeTruthy();
  expect(view.getByText("Zen One")).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Add OpenCode Zen account" }));
  expect(view.getByText("Add OpenCode Zen account")).toBeTruthy();
  fireEvent.change(view.getByPlaceholderText("For example, Work"), {
    target: { value: "Zen Two" },
  });
  fireEvent.change(view.getByPlaceholderText("Paste a key"), { target: { value: "zen-key" } });
  fireEvent.click(view.getByText("Save key"));
  await waitFor(() =>
    expect(fixture.calls).toContainEqual({
      operation: "save",
      catalogVersion: 2,
      provider: "opencode-zen",
      name: "Zen Two",
      apiKey: "zen-key",
    }),
  );
});

test("offline host offers no key mutation", () => {
  fixture.connected = false;
  const view = render(<DirectProviderConnections serverId="host" />);
  expect(view.getByText(/This computer is offline/)).toBeTruthy();
  expect(view.queryByText("Add API key")).toBeNull();
  expect(view.getAllByText("Computer offline")).toHaveLength(2);
  expect(view.queryByText("No API keys saved")).toBeNull();
});

test("developer access does not list or mutate owner provider keys", async () => {
  fixture.owner = false;
  const view = render(<DirectProviderConnections serverId="host" />);
  expect(view.getByText(/Only an owner of this computer can manage provider keys/)).toBeTruthy();
  expect(view.getByRole("button", { name: "OpenAI API keys" })).toBeTruthy();
  expect(view.queryByText("Add API key")).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "OpenAI API keys" }));
  expect(view.queryByText("Add API key")).toBeNull();
  expect(view.getAllByText("Full Access required to view keys")).toHaveLength(2);
  expect(view.queryByText("No API keys saved")).toBeNull();
  await waitFor(() => expect(fixture.calls).toHaveLength(0));
});

test("older hosts do not claim there are no keys", () => {
  fixture.supported = false;
  const view = render(<DirectProviderConnections serverId="host" />);
  expect(view.getAllByText("Update this computer to manage keys")).toHaveLength(2);
  expect(view.queryByText("No API keys saved")).toBeNull();
});

test("switching computers closes a drafted key and aborts a pending removal", async () => {
  fixture.saved = [{ id: "direct-key-work", provider: "codex", name: "Work", enabled: true }];
  let release!: (accepted: boolean) => void;
  fixture.confirm.mockImplementationOnce(
    () =>
      new Promise<boolean>((resolve) => {
        release = resolve;
      }),
  );
  const view = render(<DirectProviderConnections serverId="host" />);
  await waitFor(() => expect(view.getByText("1 key saved on this computer")).toBeTruthy());
  fireEvent.click(view.getByRole("button", { name: "OpenAI API keys" }));
  fireEvent.click(view.getByText("Remove"));
  view.rerender(<DirectProviderConnections serverId="other" />);
  release(true);
  await waitFor(() =>
    expect(
      fixture.calls.filter((call) => (call as { operation: string }).operation === "remove"),
    ).toHaveLength(0),
  );
  fireEvent.click(view.getByRole("button", { name: "OpenAI API keys" }));
  fireEvent.click(view.getByText("Add API key"));
  fireEvent.change(view.getByPlaceholderText("Paste a key"), { target: { value: "secret" } });
  view.rerender(<DirectProviderConnections serverId="host" />);
  expect(view.queryByPlaceholderText("Paste a key")).toBeNull();
});

test("a same-computer reconnect keeps the in-progress key draft", async () => {
  const view = render(<DirectProviderConnections serverId="host" />);
  await waitFor(() => expect(view.getByText("Ready")).toBeTruthy());
  fireEvent.click(view.getByRole("button", { name: "OpenAI API keys" }));
  fireEvent.click(view.getByText("Add API key"));
  fireEvent.change(view.getByPlaceholderText("For example, Work"), { target: { value: "Work" } });
  fireEvent.change(view.getByPlaceholderText("Paste a key"), { target: { value: "secret" } });
  fixture.connected = false;
  view.rerender(<DirectProviderConnections serverId="host" />);
  expect(view.getByPlaceholderText("Paste a key")).toBeTruthy();
  fixture.connected = true;
  view.rerender(<DirectProviderConnections serverId="host" />);
  fireEvent.click(view.getByText("Save key"));
  await waitFor(() =>
    expect(fixture.calls).toContainEqual(
      expect.objectContaining({ operation: "save", name: "Work", apiKey: "secret" }),
    ),
  );
});

test("search finds OpenCode Zen and Pi sources", async () => {
  fixture.sources = ["claude", "codex", "opencode-zen", "groq"];
  const view = render(<DirectProviderConnections serverId="host" />);
  await waitFor(() => expect(view.queryByText("Loading saved keys…")).toBeNull());
  fireEvent.click(view.getByText("Add provider key"));
  fireEvent.change(view.getByPlaceholderText("Search providers or Pi"), {
    target: { value: "groq" },
  });
  expect(view.getByRole("button", { name: "Select Groq" })).toBeTruthy();
  expect(view.queryByRole("button", { name: "Select OpenCode Zen" })).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "Select Groq" }));
  expect(view.getByText("Groq")).toBeTruthy();
});

test("edit changes a name while blank secret stays absent from request", async () => {
  fixture.sources = ["claude", "codex", "opencode-zen", "groq"];
  fixture.saved = [{ id: "direct-key-zen", provider: "opencode-zen", name: "Old", enabled: true }];
  const view = render(<DirectProviderConnections serverId="host" />);
  await waitFor(() => expect(view.getByRole("button", { name: "OpenCode accounts" })).toBeTruthy());
  fireEvent.click(view.getByRole("button", { name: "OpenCode accounts" }));
  fireEvent.click(view.getByText("Edit"));
  fireEvent.change(view.getByPlaceholderText("For example, Work"), {
    target: { value: "Renamed" },
  });
  fireEvent.click(view.getByText("Save changes"));
  await waitFor(() =>
    expect(fixture.calls).toContainEqual({
      operation: "edit",
      catalogVersion: 2,
      id: "direct-key-zen",
      name: "Renamed",
    }),
  );
  expect(fixture.calls.some((call) => (call as Record<string, unknown>).apiKey !== undefined)).toBe(
    false,
  );
  expect(fixture.saved[0]?.enabled).toBe(true);
  expect(fixture.setup).not.toHaveBeenCalled();
  expect(fixture.patch).not.toHaveBeenCalled();
});

test("Settings replacement leaves its profile inactive until an explicit successful verification", async () => {
  fixture.sources = ["claude", "codex"];
  fixture.saved = [{ id: "direct-key-work", provider: "codex", name: "Work", enabled: true }];
  const view = render(<DirectProviderConnections serverId="host" />);
  await view.findByText("1 key saved on this computer");
  fireEvent.click(view.getByRole("button", { name: "OpenAI API keys" }));
  fireEvent.click(view.getByText("Edit"));
  fireEvent.change(view.getByPlaceholderText("Leave blank to keep current key"), {
    target: { value: "replacement" },
  });
  fireEvent.click(view.getByText("Save changes"));
  await view.findByText("Verify and enable");
  expect(fixture.saved[0]?.enabled).toBe(false);
  expect(fixture.setup).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("Verify and enable"));
  await view.findByText("Disable");
  expect(fixture.saved[0]?.enabled).toBe(true);
});

test("older host keeps the original Replace flow and never offers new source IDs", async () => {
  fixture.saved = [{ id: "direct-key-work", provider: "codex", name: "Work", enabled: true }];
  const view = render(<DirectProviderConnections serverId="host" />);
  await waitFor(() => expect(view.getByText("1 key saved on this computer")).toBeTruthy());
  fireEvent.click(view.getByRole("button", { name: "OpenAI API keys" }));
  fireEvent.click(view.getByText("Replace"));
  expect(view.queryByText("Edit")).toBeNull();
  expect((view.getByText("Save key").closest("button") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(view.getByPlaceholderText("Paste a key"), { target: { value: "replacement" } });
  fireEvent.click(view.getByText("Save key"));
  await waitFor(() =>
    expect(fixture.calls).toContainEqual({
      operation: "save",
      catalogVersion: 2,
      provider: "codex",
      name: "Work",
      apiKey: "replacement",
    }),
  );
  expect(view.queryByRole("button", { name: "OpenCode Zen API keys" })).toBeNull();
});

test("on a host with one list, Connections shows only that list and its CLI choices skip Claude and Codex", async () => {
  fixture.unified = true;
  fixture.nativeAccounts = ["codex", "claude", "copilot", "omp"];
  const view = render(<DirectProviderConnections serverId="host" />);
  await waitFor(() => expect(view.queryByText("Providers & keys")).toBeNull());
  expect(view.getByText("Accounts and keys")).toBeTruthy();
  // Agent status, setup and local endpoints are in Providers.
  expect(view.queryByText("Agent sign-ins and endpoints")).toBeNull();
  expect(view.queryByText("Codex CLI")).toBeNull();
  expect(view.queryByText("Manage endpoint")).toBeNull();
  expect(view.getByText("Sign in with the Copilot CLI")).toBeTruthy();
  expect(view.getByText("Sign in with the Oh My Pi CLI")).toBeTruthy();
  expect(view.queryByText("Sign in with the Claude CLI")).toBeNull();
  expect(view.queryByText("Sign in with the Codex CLI")).toBeNull();
  expect(view.queryByText(/Only an owner of this computer/)).toBeNull();
});

test("on a host with one list, a session that loses owner access still says why", async () => {
  fixture.unified = true;
  const view = render(<DirectProviderConnections serverId="host" />);
  await waitFor(() => expect(view.queryByText("Providers & keys")).toBeNull());
  fixture.owner = false;
  view.rerender(<DirectProviderConnections serverId="host" />);
  expect(
    view.getByText("Only an owner of this computer can manage provider keys and setup."),
  ).toBeTruthy();
});
