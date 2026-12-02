/**
 * @vitest-environment jsdom
 */
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentIntakeForm, type AgentIntakeClient } from "@/features/agent-session/agent-intake";

const { theme } = vi.hoisted(() => ({
  theme: {
    spacing: { 1: 4, 1.5: 6, 2: 8, 3: 12 },
    borderWidth: { 1: 1 },
    borderRadius: { md: 6, lg: 8 },
    fontSize: { sm: 13, base: 15 },
    fontWeight: { normal: "400", medium: "500" },
    colors: {
      foreground: "#fff",
      foregroundMuted: "#aaa",
      surface1: "#111",
      surface2: "#222",
      surface3: "#333",
      border: "#444",
      borderAccent: "#555",
      palette: { red: { 300: "#f87171" } },
    },
  },
}));

vi.mock("react-native-unistyles", () => ({
  StyleSheet: {
    create: (factory: unknown) => (typeof factory === "function" ? factory(theme) : factory),
  },
  useUnistyles: () => ({ theme }),
}));

vi.mock("@/components/adaptive-text-input", () => ({
  AdaptiveTextInput: ({
    testID,
    onChangeText,
    placeholder,
    accessibilityLabel,
  }: {
    testID?: string;
    onChangeText?: (value: string) => void;
    placeholder?: string;
    accessibilityLabel?: string;
  }) =>
    React.createElement("input", {
      "data-testid": testID,
      placeholder,
      "aria-label": accessibilityLabel,
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChangeText?.(event.target.value),
    }),
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({
    testID,
    disabled,
    onPress,
    children,
  }: {
    testID?: string;
    disabled?: boolean;
    onPress?: () => void;
    children?: React.ReactNode;
  }) =>
    React.createElement(
      "button",
      { type: "button", "data-testid": testID, disabled, onClick: onPress },
      children,
    ),
}));

const PROVIDER_LABELS = new Map([
  ["claude", "Claude Code"],
  ["codex", "Codex"],
]);

const GITHUB_REMOTE = "https://github.com/acme/widgets.git";

/** Built in its own scope so the JSX prop is not an inline object allocation. */
function makeIntakeClient(searchForge: unknown, createAgent: unknown): AgentIntakeClient {
  return { searchForge, createAgent } as unknown as AgentIntakeClient;
}

function forgeItem() {
  return {
    kind: "change_request",
    forge: "github",
    number: 42,
    title: "Fix flaky checkout",
    url: "https://github.com/acme/widgets/pull/42",
    state: "OPEN",
    body: "Intermittent failure.",
    labels: ["bug"],
  };
}

function renderForm(
  overrides: {
    providers?: string[];
    remoteUrl?: string | null;
    searchForge?: ReturnType<typeof vi.fn>;
    createAgent?: ReturnType<typeof vi.fn>;
    onCreated?: (agentId: string) => void;
  } = {},
) {
  const searchForge =
    overrides.searchForge ??
    vi.fn(async () => ({ items: [forgeItem()], authState: "authenticated", error: null }));
  const createAgent = overrides.createAgent ?? vi.fn(async () => ({ id: "agent-9" }));
  const onCreated = overrides.onCreated ?? vi.fn();
  const client = makeIntakeClient(searchForge, createAgent);
  const providers = (overrides.providers ?? ["claude"]) as never;

  render(
    <AgentIntakeForm
      client={client}
      providers={providers}
      providerLabels={PROVIDER_LABELS}
      cwd="/repo"
      workspaceId="ws-1"
      remoteUrl={overrides.remoteUrl === undefined ? GITHUB_REMOTE : overrides.remoteUrl}
      onCreated={onCreated}
    />,
  );

  return { searchForge, createAgent, onCreated };
}

describe("AgentIntakeForm", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("creates an ordinary task seeded from a pasted forge link", async () => {
    const { createAgent, onCreated } = renderForm();

    fireEvent.change(screen.getByTestId("agent-intake-form-input"), {
      target: { value: "https://github.com/acme/widgets/pull/42" },
    });
    fireEvent.click(screen.getByTestId("agent-intake-form-submit"));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith("agent-9"));
    expect(createAgent).toHaveBeenCalledTimes(1);
    const call = createAgent.mock.calls[0]?.[0] as {
      config: Record<string, unknown>;
      workspaceId?: string;
      initialPrompt?: string;
    };
    // Config carries only the ordinary provider + cwd; no grant, label or capability.
    expect(call.config).toEqual({ provider: "claude", cwd: "/repo" });
    expect(call.workspaceId).toBe("ws-1");
    expect(call.initialPrompt).toContain("Reference: https://github.com/acme/widgets/pull/42");
    expect(call.initialPrompt).toContain("#42");
  });

  it("surfaces the typed unsupported-provider reason and creates nothing", async () => {
    const { searchForge, createAgent, onCreated } = renderForm({
      remoteUrl: "git@bitbucket.org:team/repo.git",
    });

    fireEvent.change(screen.getByTestId("agent-intake-form-input"), {
      target: { value: "https://bitbucket.org/team/repo/pull-requests/5" },
    });
    fireEvent.click(screen.getByTestId("agent-intake-form-submit"));

    const failure = await screen.findByTestId("agent-intake-form-failure");
    expect(failure.textContent).toContain(
      "bitbucket.org is not a forge this app can resolve references from.",
    );
    expect(searchForge).not.toHaveBeenCalled();
    expect(createAgent).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("creates a message task without contacting the forge", async () => {
    const { searchForge, createAgent, onCreated } = renderForm();

    fireEvent.change(screen.getByTestId("agent-intake-form-input"), {
      target: { value: "Standup: take the flaky test tonight" },
    });
    fireEvent.click(screen.getByTestId("agent-intake-form-submit"));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith("agent-9"));
    expect(searchForge).not.toHaveBeenCalled();
    const call = createAgent.mock.calls[0]?.[0] as { initialPrompt?: string };
    expect(call.initialPrompt).toContain("Standup: take the flaky test tonight");
  });

  it("uses the selected provider when more than one is enabled", async () => {
    const { createAgent, onCreated } = renderForm({ providers: ["claude", "codex"] });

    expect(screen.getByTestId("agent-intake-form-providers")).toBeTruthy();
    fireEvent.click(screen.getByTestId("agent-intake-form-provider-codex"));
    fireEvent.change(screen.getByTestId("agent-intake-form-input"), {
      target: { value: "Take the flaky test" },
    });
    fireEvent.click(screen.getByTestId("agent-intake-form-submit"));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith("agent-9"));
    const call = createAgent.mock.calls[0]?.[0] as { config: { provider: string } };
    expect(call.config.provider).toBe("codex");
  });
});
