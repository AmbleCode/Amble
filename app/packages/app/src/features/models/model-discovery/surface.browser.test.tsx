/* oxlint-disable typescript-eslint(no-explicit-any), eslint-plugin-react-perf(jsx-no-new-object-as-prop) -- browser setup mocks platform seams and intentionally passes fixture clients once. */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import type { ModelServerDiscoveryResponse } from "@getpaseo/protocol/model-server-discovery";
import { ModelDiscoverySection } from "./surface";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      ...StyleSheet,
      create: (factory: any) => (typeof factory === "function" ? factory(darkTheme) : factory),
    },
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    withUnistyles: (Component: React.ElementType) => Component,
  };
});

type Payload = ModelServerDiscoveryResponse["payload"];

const candidate = {
  id: "http://192.168.1.20:11434",
  address: "http://192.168.1.20:11434",
  baseUrl: "http://192.168.1.20:11434/v1",
  host: "192.168.1.20",
  port: 11434,
  provider: "ollama" as const,
  location: "network" as const,
  source: "mdns" as const,
  status: "reachable" as const,
  modelCount: 2,
  modelIds: ["llama3", "qwen"],
};

const payload = (overrides: Partial<Payload> = {}): Payload => ({
  requestId: "req",
  candidates: [candidate],
  diagnostics: [],
  truncated: false,
  deadlineReached: false,
  scannedHosts: 3,
  ...overrides,
});

async function render(
  discoverModelServers: () => Promise<Payload>,
  onScan?: () => Promise<unknown>,
): Promise<{
  container: HTMLDivElement;
  root: ReturnType<typeof createRoot>;
  onChoose: ReturnType<typeof vi.fn>;
}> {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const onChoose = vi.fn();
  const client = {
    discoverModelServers,
    localModels: vi.fn(),
  };
  const container = document.createElement("div");
  container.style.width = "480px";
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <ModelDiscoverySection serverId="host" client={client} onChoose={onChoose} onScan={onScan} />,
    ),
  );
  return { container, root, onChoose };
}

test("lists candidates with evidence and hands a chosen candidate to the connect path", async () => {
  const { container, root, onChoose } = await render(async () => payload());
  try {
    await page.getByTestId("model-discovery-scan").click();
    await expect.element(page.getByTestId("model-discovery-results")).toBeVisible();
    await expect.element(page.getByText("http://192.168.1.20:11434")).toBeVisible();
    await page.getByTestId(`model-discovery-use-${candidate.id}`).click();
    expect(onChoose).toHaveBeenCalledWith({
      address: candidate.address,
      provider: "ollama",
    });
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("one explicit action refreshes local and network discovery with progress and retry", async () => {
  let finishLocal: (() => void) | undefined;
  const onScan = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finishLocal = resolve;
      }),
  );
  const discover = vi.fn(async () => payload());
  const { container, root } = await render(discover, onScan);
  try {
    const action = page.getByTestId("model-discovery-scan");
    await expect.element(action).toHaveTextContent("modelDiscovery.search");
    await action.click();
    await expect.element(action).toHaveTextContent("modelDiscovery.searchingAction");
    await expect.element(action).toBeDisabled();
    expect(discover).toHaveBeenCalledTimes(1);
    expect(onScan).toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toContain("Scan Again");
    await act(async () => finishLocal?.());
    await expect.element(action).toHaveTextContent("modelDiscovery.scanAgain");
    await action.click();
    expect(discover).toHaveBeenCalledTimes(2);
    expect(onScan).toHaveBeenCalledTimes(2);
    await act(async () => finishLocal?.());
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("keeps network results when the local catalog refresh fails", async () => {
  const onScan = vi.fn(async () => {
    throw new Error("local catalog unavailable");
  });
  const discover = vi.fn(async () => payload());
  const { container, root } = await render(discover, onScan);
  try {
    await page.getByTestId("model-discovery-scan").click();
    await expect.element(page.getByTestId("model-discovery-results")).toBeVisible();
    await expect.element(page.getByText("modelDiscovery.localScanFailed")).toBeVisible();
    await expect.element(page.getByText(candidate.address)).toBeVisible();
    await expect
      .element(page.getByTestId("model-discovery-scan"))
      .toHaveTextContent("modelDiscovery.scanAgain");
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("shows the empty state when nothing answers", async () => {
  const { container, root } = await render(async () => payload({ candidates: [] }));
  try {
    await page.getByTestId("model-discovery-scan").click();
    await expect.element(page.getByText("modelDiscovery.emptyTitle")).toBeVisible();
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("shows the timeout state after a bounded deadline", async () => {
  const { container, root } = await render(async () =>
    payload({ candidates: [], deadlineReached: true }),
  );
  try {
    await page.getByTestId("model-discovery-scan").click();
    await expect.element(page.getByText("modelDiscovery.timeoutTitle")).toBeVisible();
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("shows the error state when the host call rejects", async () => {
  const { container, root } = await render(async () => {
    throw new Error("host detail");
  });
  try {
    await page.getByTestId("model-discovery-scan").click();
    await expect.element(page.getByText("modelDiscovery.errorTitle")).toBeVisible();
    await expect
      .element(page.getByTestId("model-discovery-scan"))
      .toHaveTextContent("modelDiscovery.scanAgain");
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
