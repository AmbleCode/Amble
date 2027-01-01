/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useLocalModels } from "./local-model-guide";
import { localModelGuideSteps } from "./local-model-guide-data";

const effects = vi.hoisted(() => ({
  open: vi.fn(),
  copy: vi.fn(),
  feature: false,
  client: {
    inspectLocalModel: vi.fn(),
    installLocalModelTool: vi.fn(),
  },
}));

// Discovery is tested by features/models/local-models; keep this suite on the guide seam.
vi.mock("@/features/models/local-models", () => ({ LocalModelsSheet: () => null }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: effects.open }));
vi.mock("@/utils/copy-to-clipboard", () => ({ copyToClipboard: effects.copy }));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  withUnistyles: (component: unknown) => component,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => effects.client,
}));
vi.mock("@/runtime/host-features", () => ({
  useHostFeature: (_serverId: string, feature: string) =>
    feature === "localModelSetup" && effects.feature,
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({ children }: { children: React.ReactNode }) => (
    <div role="dialog">{children}</div>
  ),
}));
vi.mock("@/components/ui/scroll-view", () => ({
  ScrollView: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    accessibilityState,
    testID,
  }: {
    children: React.ReactNode;
    onPress: () => void;
    accessibilityState?: { selected: boolean };
    testID?: string;
  }) => (
    <button
      type="button"
      data-testid={testID}
      onClick={onPress}
      aria-pressed={accessibilityState?.selected}
    >
      {children}
    </button>
  ),
}));

const readyChecklist = [
  {
    id: "runner-installed",
    label: "Ollama",
    status: "satisfied",
    detail: "Ollama is installed on this computer.",
    fix: null,
    docUrl: "https://ollama.com/download",
    install: null,
  },
  {
    id: "runner-running",
    label: "Ollama is running",
    status: "satisfied",
    detail: "Ollama responded on this computer.",
    fix: null,
    docUrl: null,
    install: null,
  },
  {
    id: "model-available",
    label: "A model is downloaded",
    status: "missing",
    detail: "No Ollama model was found yet.",
    fix: "Download one from the Ollama library, then check again.",
    docUrl: "https://docs.ollama.com/context-length",
    install: null,
  },
  {
    id: "agent-configured",
    label: "A coding agent uses it",
    status: "manual",
    detail: "Amble cannot see your agent configuration from here.",
    fix: "Add the runner as a provider in the OpenCode config.",
    docUrl: "https://opencode.ai/docs/providers/#ollama",
    install: null,
  },
];

const installChecklist = [
  {
    id: "runner-installed",
    label: "Ollama",
    status: "missing",
    detail: "Ollama is not installed on this computer.",
    fix: "Install Ollama with Homebrew, or install it yourself and check again.",
    docUrl: "https://ollama.com/download",
    install: {
      recipeId: "ollama-brew",
      label: "Install Ollama with Homebrew",
      command: "brew install --cask ollama",
    },
  },
];

beforeEach(() => {
  vi.stubGlobal("React", React);
  effects.open.mockReset().mockResolvedValue(undefined);
  effects.copy.mockReset().mockResolvedValue(undefined);
  effects.feature = false;
  effects.client.inspectLocalModel.mockReset().mockResolvedValue({
    runner: "ollama",
    status: "ready",
    prerequisites: readyChecklist,
  });
  effects.client.installLocalModelTool.mockReset().mockResolvedValue({
    recipeId: "ollama-brew",
    status: "completed",
    message: "Tool installed. Check again to continue.",
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Stands in for the Add provider dialog, which opens local models through the hook. */
function LocalModelsOpener({ serverId }: { serverId?: string }) {
  const localModels = useLocalModels(serverId);
  return (
    <>
      <button type="button" onClick={localModels.open}>
        Local models
      </button>
      {localModels.sheets}
    </>
  );
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

test("progress follows navigation while success checks remain instructions", () => {
  render(<LocalModelsOpener />);
  click("Local models");
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("1");
  expect(screen.queryByTestId("local-model-success")).toBeNull();
  click("Next");
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("2");
  expect(screen.getByTestId("local-model-success").textContent).toContain(
    "Ready for the next step when Ollama opens without an error.",
  );
  click("Back");
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("1");
  expect(screen.queryByTestId("local-model-success")).toBeNull();
  expect(effects.client.installLocalModelTool).not.toHaveBeenCalled();
});

test("guide is optional, opens links only on request, and recovers when the browser fails", async () => {
  render(<LocalModelsOpener />);
  expect(screen.queryByRole("dialog")).toBeNull();
  click("Local models");
  expect(screen.getByRole("button", { name: "Ollama" }).getAttribute("aria-pressed")).toBe("true");
  click("Next");
  expect(effects.open).not.toHaveBeenCalled();
  effects.open.mockRejectedValueOnce(new Error("private path must not be shown"));
  click("Download Ollama");
  await screen.findByRole("alert");
  expect(screen.getByRole("alert").textContent).toContain("https://ollama.com/download");
  expect(screen.queryByText(/private path/)).toBeNull();
  click("Download Ollama");
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(effects.open).toHaveBeenLastCalledWith("https://ollama.com/download");
});

test.each(["Ollama", "LM Studio", "llama.cpp"])(
  "%s guide preserves runner choice, copies a loopback example, and never claims readiness",
  async (runner) => {
    render(<LocalModelsOpener />);
    click("Local models");
    click(runner);
    click("Next");
    click("Next");
    expect(screen.getByRole("heading").textContent).toBe("Download and try one model");
    click("Next");
    expect(effects.copy).not.toHaveBeenCalled();
    click("Manual configuration (advanced)");
    click("Copy configuration example");
    await screen.findByText(/Example copied/);
    const config = JSON.parse(effects.copy.mock.calls[0]![0]);
    const examples: Record<string, { key: string; url: string }> = {
      Ollama: { key: "ollama", url: "http://127.0.0.1:11434/v1" },
      "LM Studio": { key: "lmstudio", url: "http://127.0.0.1:1234/v1" },
      "llama.cpp": { key: "llamacpp", url: "http://127.0.0.1:8085/v1" },
    };
    const { key, url } = examples[runner]!;
    expect(config.provider[key].options.baseURL).toBe(url);
    expect(Object.keys(config.provider[key].models)).toEqual(["YOUR_MODEL_ID"]);
    click("Back");
    expect(screen.getByRole("heading").textContent).toBe("Download and try one model");
    click("Next");
    click("Next");
    expect(screen.getByText(/Finishing this guide does not mark a provider ready/)).toBeTruthy();
    expect(effects.open).not.toHaveBeenCalled();
    click("Close guide");
    expect(screen.queryByRole("dialog")).toBeNull();
    click("Local models");
    expect(screen.getByRole("heading").textContent).toBe("Start on your computer");
  },
);

test("clipboard failure keeps the example available for manual selection", async () => {
  render(<LocalModelsOpener />);
  click("Local models");
  click("Next");
  click("Next");
  click("Next");
  effects.copy.mockRejectedValueOnce(new Error("clipboard denied"));
  click("Manual configuration (advanced)");
  click("Copy configuration example");
  await screen.findByText(/Could not copy. Select the example/);
  expect(screen.getByText(/"YOUR_MODEL_ID"/)).toBeTruthy();
});

test("shows the checklist but never provisions Ollama, even from an older host recipe", async () => {
  effects.feature = true;
  effects.client.inspectLocalModel.mockResolvedValueOnce({
    runner: "ollama",
    status: "blocked",
    prerequisites: installChecklist,
  });
  render(<LocalModelsOpener serverId="s1" />);
  click("Local models");
  await waitFor(() => expect(screen.getByText("On this computer")).toBeTruthy());
  expect(effects.client.inspectLocalModel).toHaveBeenCalledWith({ runner: "ollama" });
  expect(screen.getByTestId("local-model-req-runner-installed")).toBeTruthy();

  // Show me how jumps to the step that explains the item.
  fireEvent.click(screen.getByTestId("local-model-show-how"));
  expect(screen.getByRole("heading").textContent).toBe("Install Ollama");
  fireEvent.click(screen.getByTestId("local-model-back"));

  expect(screen.queryByTestId("local-model-install")).toBeNull();
  expect(effects.client.installLocalModelTool).not.toHaveBeenCalled();
});

test("only unfinished checklist rows offer to show how", async () => {
  effects.feature = true;
  render(<LocalModelsOpener serverId="s1" />);
  click("Local models");
  await waitFor(() => expect(screen.getByText("On this computer")).toBeTruthy());
  const offers = (id: string) =>
    screen.getByTestId(`local-model-req-${id}`).querySelector("button") !== null;
  expect(offers("runner-installed")).toBe(false);
  expect(offers("runner-running")).toBe(false);
  expect(offers("model-available")).toBe(true);
  expect(offers("agent-configured")).toBe(true);
});

test("stays static for a host without the capability", async () => {
  effects.feature = false;
  render(<LocalModelsOpener serverId="s1" />);
  click("Local models");
  expect(screen.queryByText("On this computer")).toBeNull();
  expect(effects.client.inspectLocalModel).not.toHaveBeenCalled();
});

test("all setup paths use official HTTPS links and retain explicit model selection", () => {
  for (const runner of ["ollama", "lmstudio", "llamacpp"] as const) {
    for (const step of localModelGuideSteps(runner)) {
      for (const link of step.links ?? []) {
        const url = new URL(link.url);
        expect(url.protocol).toBe("https:");
        expect([
          "ollama.com",
          "docs.ollama.com",
          "lmstudio.ai",
          "opencode.ai",
          "github.com",
          "www.amblecode.com",
        ]).toContain(url.hostname);
      }
    }
  }
});

test("llama.cpp guide does not send unsupported setup RPCs and keeps real connection screenshots", async () => {
  effects.feature = true;
  render(<LocalModelsOpener serverId="s1" />);
  click("Local models");
  await waitFor(() => expect(effects.client.inspectLocalModel).toHaveBeenCalledTimes(1));
  click("llama.cpp");
  expect(screen.queryByText("On this computer")).toBeNull();
  click("Next");
  click("Next");
  click("Copy command");
  await screen.findByText(/Command copied/);
  expect(effects.copy).toHaveBeenLastCalledWith(
    expect.stringContaining("--host 127.0.0.1 --port 8085"),
  );
  click("Next");
  expect(screen.getByRole("heading").textContent).toBe("Add the model in Amble");
  expect(screen.getByTestId("local-model-screenshot-amble-manual")).toBeTruthy();
  expect(screen.queryByText(/YOUR_MODEL_ID/)).toBeNull();
  expect(effects.client.inspectLocalModel).toHaveBeenCalledTimes(1);
  expect(effects.client.installLocalModelTool).not.toHaveBeenCalled();
});
