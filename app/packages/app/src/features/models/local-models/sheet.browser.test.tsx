/* oxlint-disable typescript-eslint(no-explicit-any), eslint-plugin-react-perf(jsx-no-new-object-as-prop) -- browser setup mocks platform seams and intentionally passes the fixture client once. */
import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import type {
  LocalModelCatalogInput,
  LocalModelCatalogResult,
  LocalModelEntry,
} from "@getpaseo/protocol/local-model-catalog";
import { LocalModelsSheet } from "./sheet";
import { OllamaDownload } from "./ollama-download";
import type {
  ManagedLocalModelInput,
  ManagedLocalModelResult,
} from "@getpaseo/protocol/local-model-managed";

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => null,
}));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useHostFeature: () => true,
}));
vi.mock("@/hooks/use-form-preferences", () => ({
  useFormPreferences: () => ({ preferences: {}, updatePreferences: vi.fn() }),
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/features/providers/provider-setup", () => ({ ProviderSetupSheet: () => null }));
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
const model = (key: string, providerId?: string): LocalModelEntry => ({
  key,
  modelId: key,
  displayName: key,
  provider: "ollama",
  baseUrl: "http://localhost:11434",
  location: "computer",
  capabilities: { text: true },
  status: providerId ? "ready" : "available",
  providerId,
  inferenceModelId: providerId ? `inference/${key}` : undefined,
});
const response = (models: LocalModelEntry[]): LocalModelCatalogResult => ({ models, servers: [] });

test.each([320, 640])("discovery and selection fit at %ipx", async (width) => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 760);
  let saved = false;
  const client = {
    localModels: vi.fn(async (input: LocalModelCatalogInput): Promise<LocalModelCatalogResult> => {
      if (input.operation === "list")
        return response(saved ? [model("local-p1", "provider-local")] : []);
      if (input.operation === "discover") return response([model("local-p1"), model("qwen")]);
      if (input.operation === "add") {
        saved = true;
        return response([model("local-p1", "provider-local")]);
      }
      return response([]);
    }),
  };
  const selected = vi.fn();
  const container = document.createElement("div");
  container.style.width = `${width}px`;
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(<LocalModelsSheet client={client} onClose={vi.fn()} onSelect={selected} />),
    );
    await expect.element(page.getByText("local-p1")).toBeVisible();
    await expect.element(page.getByText("2 models found")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Scan Again" })).toBeVisible();
    await page.getByRole("button", { name: "Add", exact: true }).first().click();
    await expect.element(page.getByText("Ready to use")).toBeVisible();
    await page.getByRole("button", { name: "Use Model", exact: true }).click();
    expect(selected).toHaveBeenCalledWith("provider-local", "inference/local-p1");
    expect(container.scrollWidth).toBeLessThanOrEqual(width + 1);
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("models already found come above the download card", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const client = {
    localModels: vi.fn(async (input: LocalModelCatalogInput) =>
      response(input.operation === "discover" ? [model("qwen")] : []),
    ),
    managedLocalModel: vi.fn(
      async (): Promise<ManagedLocalModelResult> => ({
        ollama: "running",
        installed: false,
        job: null,
        models: [],
      }),
    ),
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(<LocalModelsSheet serverId="host" client={client} onClose={vi.fn()} />),
    );
    await expect.element(page.getByText("1 models found")).toBeVisible();
    await vi.waitFor(() =>
      expect(document.querySelector('[data-testid="ollama-download"]')).not.toBeNull(),
    );
    const found = page.getByText("1 models found").element();
    const download = document.querySelector('[data-testid="ollama-download"]')!;
    expect(found.compareDocumentPosition(download)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("Ollama download requires size and license review before the pull request", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const modelPin = {
    id: "granite-4.2-3b-q4-k-m",
    name: "granite4.2:3b-q4_K_M",
    digest: `sha256:${"a".repeat(64)}`,
    downloadBytes: 2_244_023_965,
    license: "Apache-2.0",
  };
  const managedLocalModel = vi.fn(
    async (_input: ManagedLocalModelInput): Promise<ManagedLocalModelResult> => ({
      ollama: "running",
      installed: false,
      models: [modelPin],
      job: null,
    }),
  );
  const client = { localModels: vi.fn(async () => response([])), managedLocalModel };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(<OllamaDownload serverId="host" client={client} onScan={vi.fn()} />),
    );
    await expect.element(page.getByRole("button", { name: "Review model download" })).toBeVisible();
    expect(managedLocalModel.mock.calls.every(([input]) => input.operation === "status")).toBe(
      true,
    );
    await page.getByRole("button", { name: "Review model download" }).click();
    await expect.element(page.getByText(/Apache-2.0/)).toBeVisible();
    await page.getByRole("button", { name: "Download model" }).click();
    expect(managedLocalModel).toHaveBeenCalledWith({
      operation: "pull",
      modelId: modelPin.id,
      confirmedLicense: modelPin.license,
      confirmedModelBytes: modelPin.downloadBytes,
    });
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("a previously verified Ollama model is offered for Scan without another download", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const managedLocalModel = vi.fn(
    async (): Promise<ManagedLocalModelResult> => ({
      ollama: "running",
      installed: true,
      job: null,
      models: [
        {
          id: "granite",
          name: "granite4.2:3b-q4_K_M",
          digest: `sha256:${"a".repeat(64)}`,
          downloadBytes: 2_244_023_965,
          license: "Apache-2.0",
        },
      ],
    }),
  );
  const onScan = vi.fn();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <OllamaDownload
          serverId="host"
          client={{ localModels: vi.fn(async () => response([])), managedLocalModel }}
          onScan={onScan}
        />,
      ),
    );
    await expect.element(page.getByRole("button", { name: "Scan and add model" })).toBeVisible();
    expect(container.textContent).not.toContain("Download model");
    await page.getByRole("button", { name: "Scan and add model" }).click();
    expect(onScan).toHaveBeenCalledTimes(1);
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
