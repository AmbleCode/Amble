/* eslint-disable react-perf/jsx-no-new-function-as-prop, react-perf/jsx-no-new-object-as-prop -- Fixtures inject host responses into the shipped sheet. */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import type { LocalModelsClient } from "./model";
import { LocalModelsSheet } from "./sheet";
import { openExternalUrl } from "@/utils/open-external-url";

const appearance = vi.hoisted(() => ({ scheme: "dark", scale: 1 }));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeClient: () => null }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/hooks/use-form-preferences", () => ({
  useFormPreferences: () => ({ preferences: {}, updatePreferences: vi.fn() }),
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/features/providers/provider-setup", () => ({ ProviderSetupSheet: () => null }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn(async () => {}) }));
vi.mock("react-i18next", async () => {
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  return {
    useTranslation: () => ({
      t: (key: string) =>
        key
          .split(".")
          .reduce<unknown>(
            (value, part) =>
              value && typeof value === "object" ? (value as Record<string, unknown>)[part] : key,
            en,
          ),
    }),
  };
});
// Draw the real shipped icons, rather than the suite's null native stubs.
vi.mock("lucide-react-native", async () => {
  const original = await vi.importActual("lucide-react-native");
  const names = {
    BookOpen: "book-open",
    ChevronRight: "chevron-right",
    Cpu: "cpu",
    ExternalLink: "external-link",
    Link: "link",
    Monitor: "monitor",
    Network: "network",
    RefreshCw: "refresh-cw",
    Search: "search",
    X: "x",
  };
  const icons = await Promise.all(
    Object.entries(names).map(async ([name, file]) => {
      const icon = await vi.importActual<{ default: React.ElementType }>(
        `lucide-react-native/icons/${file}`,
      );
      return [name, icon.default];
    }),
  );
  return { ...original, ...Object.fromEntries(icons) };
});
vi.mock("react-native-svg", () => ({
  // Render shipped Lucide geometry with DOM SVG; native Fabric is outside this browser check.
  Svg: (props: Record<string, unknown>) => React.createElement("svg", props),
  Path: (props: Record<string, unknown>) => React.createElement("path", props),
  Rect: (props: Record<string, unknown>) => React.createElement("rect", props),
  Line: (props: Record<string, unknown>) => React.createElement("line", props),
  Circle: (props: Record<string, unknown>) => React.createElement("circle", props),
  Polyline: (props: Record<string, unknown>) => React.createElement("polyline", props),
  Polygon: (props: Record<string, unknown>) => React.createElement("polygon", props),
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = appearance.scheme === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: {
        ...theme.fontSize,
        base: theme.fontSize.base * appearance.scale,
        sm: theme.fontSize.sm * appearance.scale,
      },
    };
  };
  return {
    StyleSheet: {
      ...StyleSheet,
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: ReturnType<typeof current>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

function emptyClient(): LocalModelsClient {
  return {
    localModels: vi.fn(async () => ({ models: [], servers: [] })),
    managedLocalModel: vi.fn(async () => ({
      ollama: "unavailable" as const,
      installed: false,
      models: [],
      job: null,
    })),
    discoverModelServers: vi.fn(async () => ({
      requestId: "scan",
      candidates: [],
      diagnostics: [],
      truncated: false,
      deadlineReached: false,
      scannedHosts: 3,
    })),
  };
}

async function mount(client = emptyClient()) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const previousBackground = document.body.style.backgroundColor;
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  document.body.style.backgroundColor = (
    appearance.scheme === "dark" ? darkTheme : lightTheme
  ).colors.surface0;
  document.body.append(container);
  const root = createRoot(container);
  const onClose = vi.fn();
  const onReadSetup = vi.fn();
  await act(async () =>
    root.render(
      <LocalModelsSheet
        serverId="host"
        client={client}
        onClose={onClose}
        onReadSetup={onReadSetup}
      />,
    ),
  );
  return {
    client,
    onClose,
    onReadSetup,
    dispose() {
      act(() => root.unmount());
      container.remove();
      document.body.style.backgroundColor = previousBackground;
      vi.unstubAllGlobals();
    },
  };
}

test.each([
  [1280, 1000, "dark", 1],
  [1280, 800, "light", 1],
  [640, 760, "dark", 1],
  [320, 760, "dark", 1],
  [390, 844, "light", 1],
  [390, 844, "dark", 1.3],
] as const)(
  "setup, network and sticky footer at %ix%i in %s (scale %s)",
  async (width, height, scheme, scale) => {
    appearance.scheme = scheme;
    appearance.scale = scale;
    await page.viewport(width, height);
    const fixture = await mount();
    try {
      await expect.element(page.getByText("No local models found", { exact: true })).toBeVisible();
      const footer = page.getByTestId("local-models-footer").element();
      const footerTop = footer.getBoundingClientRect().top;
      expect(footer.getBoundingClientRect().bottom).toBeLessThanOrEqual(height);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      expect(fixture.client.discoverModelServers).not.toHaveBeenCalled();
      expect(
        vi
          .mocked(fixture.client.managedLocalModel!)
          .mock.calls.every(([input]) => input.operation === "status"),
      ).toBe(true);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/local-model-redesign-${scheme}-${width}-${scale}.png`,
      });

      await page.getByRole("button", { name: "Set Up Ollama", exact: true }).click();
      expect(openExternalUrl).toHaveBeenCalledWith("https://ollama.com/download");
      await page.getByRole("button", { name: "Check again", exact: true }).click();
      expect(fixture.client.managedLocalModel).toHaveBeenCalledTimes(2);
      await page.getByRole("button", { name: "Set Up LM Studio", exact: true }).click();
      expect(openExternalUrl).toHaveBeenCalledWith("https://lmstudio.ai/download");
      expect(footer.getBoundingClientRect().top).toBeCloseTo(footerTop, 0);
      await page.getByRole("button", { name: "Find servers on this network", exact: true }).click();
      await page.getByRole("button", { name: "Search this network", exact: true }).click();
      expect(fixture.client.discoverModelServers).toHaveBeenCalledWith({
        lan: true,
        loopback: true,
        mdns: true,
      });
      await expect.element(page.getByText("No model servers found", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Connect manually", exact: true }).click();
      await expect.element(page.getByRole("textbox", { name: "Server address" })).toBeVisible();
      await page
        .getByRole("textbox", { name: "Server address" })
        .fill("http://workstation.local:1234");
      await page.getByRole("button", { name: "Advanced settings", exact: true }).click();
      await page
        .getByRole("textbox", { name: "Server name", exact: true })
        .fill("Living room workstation with a long name");
      await page.getByRole("button", { name: "Hide advanced settings", exact: true }).click();
      await page.getByRole("button", { name: "Advanced settings", exact: true }).click();
      await expect
        .element(page.getByRole("textbox", { name: "Server name", exact: true }))
        .toHaveValue("Living room workstation with a long name");
      await page.getByTestId("local-model-help").click();
      expect(fixture.onReadSetup).toHaveBeenCalledOnce();
      await expect
        .element(page.getByRole("textbox", { name: "Server address" }))
        .toHaveValue("http://workstation.local:1234");
      await page.getByRole("button", { name: "Close", exact: true }).last().click();
      expect(fixture.onClose).toHaveBeenCalledOnce();
    } finally {
      fixture.dispose();
    }
  },
);

test("catalog failure keeps recovery and manual connection available without an empty-state claim", async () => {
  appearance.scheme = "dark";
  appearance.scale = 1;
  await page.viewport(1280, 800);
  const client = emptyClient();
  client.localModels = vi.fn(async (input) => ({
    models: [],
    servers: [],
    diagnostic:
      input.operation === "list"
        ? undefined
        : {
            code: "LOCAL_MODEL_HOST_UNAVAILABLE",
            message: "We couldn't reach the connected computer. Reconnect and try again.",
          },
  }));
  const fixture = await mount(client);
  try {
    await expect
      .element(page.getByText("LOCAL_MODEL_HOST_UNAVAILABLE", { exact: true }))
      .toBeVisible();
    expect(document.body.textContent).not.toContain("No local models found");
    await page.screenshot({
      path: "../../../../.vitest-screenshots/local-model-redesign-error.png",
    });
    await page.getByRole("button", { name: "Connect manually", exact: true }).click();
    await expect.element(page.getByRole("textbox", { name: "Server address" })).toBeVisible();
  } finally {
    fixture.dispose();
  }
});

test("older hosts retain both setup links, local scanning and manual configuration", async () => {
  appearance.scheme = "light";
  appearance.scale = 1;
  await page.viewport(640, 760);
  const client = { localModels: vi.fn(async () => ({ models: [], servers: [] })) };
  const fixture = await mount(client);
  try {
    await expect
      .element(page.getByRole("button", { name: "Set Up Ollama", exact: true }))
      .toBeVisible();
    await page.getByRole("button", { name: "Set Up LM Studio", exact: true }).click();
    expect(document.body.textContent).not.toContain("Not running");
    expect(document.body.textContent).not.toContain("Find servers on this network");
    await page.getByRole("button", { name: "Scan Again", exact: true }).click();
    expect(client.localModels).toHaveBeenCalledWith({ operation: "discover" });
    await page.getByRole("button", { name: "Connect manually", exact: true }).click();
    await expect.element(page.getByRole("textbox", { name: "Server address" })).toBeVisible();
  } finally {
    fixture.dispose();
  }
});

test("long saved models retain details, technical data and connection settings on a narrow screen", async () => {
  appearance.scheme = "dark";
  appearance.scale = 1;
  await page.viewport(320, 760);
  const displayName = "A long local model name with reasoning and multilingual capabilities";
  const client: LocalModelsClient = {
    localModels: vi.fn<LocalModelsClient["localModels"]>(async () => ({
      servers: [],
      models: [
        {
          key: "saved",
          providerId: "saved-provider",
          inferenceModelId: "inference/saved",
          modelId: "model-with-long-identifier",
          displayName,
          provider: "ollama",
          location: "network",
          serverName: "The living room workstation",
          baseUrl: "http://workstation.local:11434/v1",
          capabilities: { text: true, reasoning: true, tools: true },
          status: "ready",
          sizeBytes: 2_244_023_965,
        },
      ],
    })),
  };
  const fixture = await mount(client);
  try {
    await expect.element(page.getByText(displayName, { exact: true })).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
    await page.screenshot({
      path: "../../../../.vitest-screenshots/local-model-redesign-saved-320.png",
    });
    await page.getByRole("button", { name: `More about ${displayName}` }).click();
    await page.getByText("Model details", { exact: true }).click();
    await page.getByRole("button", { name: "Technical details", exact: true }).click();
    await expect.element(page.getByText(/Model ID: model-with-long-identifier/)).toBeVisible();
    await page.getByRole("button", { name: "Back to models", exact: true }).click();
    await page.getByRole("button", { name: `More about ${displayName}` }).click();
    await expect.element(page.getByText("Test model", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Remove", { exact: true })).toBeVisible();
    await page.getByText("Connection settings", { exact: true }).click();
    await expect
      .element(page.getByRole("textbox", { name: "Server address" }))
      .toHaveValue("http://workstation.local:11434/v1");
  } finally {
    fixture.dispose();
  }
});

function follows(first: string, second: string) {
  return (
    page.getByTestId(first).element().compareDocumentPosition(page.getByTestId(second).element()) &
    Node.DOCUMENT_POSITION_FOLLOWING
  );
}

const recommendation: Awaited<ReturnType<NonNullable<LocalModelsClient["recommendLocalModel"]>>> = {
  generatedAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
  hardware: {
    platform: "darwin",
    arch: "arm64",
    cpuCount: 10,
    totalMemoryBytes: 32e9,
    freeMemoryBytes: 16e9,
    accelerator: "apple-silicon",
    unifiedMemory: true,
  },
  budget: {
    totalMemoryBytes: 32e9,
    freeMemoryBytes: 16e9,
    budgetBytes: 8e9,
    limitedBy: "total",
    totalShare: 0.25,
    freeShare: 0.6,
  },
  recommendations: [
    {
      model: {
        id: "granite-4.2-3b-q4",
        family: "IBM Granite 4.2",
        tier: "3B",
        quantization: "Q4",
        qualityRank: 34,
        artifactBytes: 2e9,
        estimatedWorkingSetBytes: 3e9,
        contextLength: 131072,
        capabilities: { text: true, tools: true },
        referenceUrl: "https://example.com/granite",
      },
      headroomBytes: 5e9,
      reason: "Fits.",
    },
  ],
  fallback: "local",
  catalogVersion: "granite-4.2-2026-09",
  provisional: true,
};

test.each([
  [380, "light"],
  [1280, "dark"],
] as const)(
  "the recommended model is the primary path and other ways stay collapsed at %i in %s",
  async (width, scheme) => {
    appearance.scheme = scheme;
    appearance.scale = 1;
    await page.viewport(width, 800);
    const fixture = await mount({
      ...emptyClient(),
      recommendLocalModel: vi.fn(async () => recommendation),
    });
    try {
      await expect
        .element(page.getByRole("button", { name: "View model", exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByText("About 3.0 GB · fits your 8.0 GB memory budget (estimate)"))
        .toBeVisible();
      const apps = page.getByRole("button", { name: "Choose a model app", exact: true });
      await expect.element(apps).toHaveAttribute("aria-expanded", "false");
      expect(
        page.getByRole("button", { name: "Set Up LM Studio", exact: true }).query(),
      ).toBeNull();
      expect(
        page.getByRole("button", { name: "Search this network", exact: true }).query(),
      ).toBeNull();
      expect(follows("model-recommendation-section", "local-model-path-apps")).toBeTruthy();
      expect(follows("local-model-path-apps", "local-model-path-network")).toBeTruthy();
      expect(follows("local-model-path-network", "local-model-path-manual")).toBeTruthy();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/local-model-recommended-${scheme}-${width}.png`,
      });

      await apps.click();
      await expect.element(apps).toHaveAttribute("aria-expanded", "true");
      await expect
        .element(page.getByRole("button", { name: "Set Up LM Studio", exact: true }))
        .toBeVisible();
      await page.screenshot({
        path: `../../../../.vitest-screenshots/local-model-recommended-open-${scheme}-${width}.png`,
      });
      await page.getByRole("button", { name: "View model", exact: true }).click();
      expect(openExternalUrl).toHaveBeenCalledWith("https://example.com/granite");
    } finally {
      fixture.dispose();
    }
  },
);

test("a responding Ollama is the primary path, with LM Studio one row away", async () => {
  appearance.scheme = "dark";
  appearance.scale = 1;
  await page.viewport(380, 800);
  const client = emptyClient();
  client.recommendLocalModel = vi.fn(async () => recommendation);
  client.managedLocalModel = vi.fn(async () => ({
    ollama: "running" as const,
    installed: false,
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
  }));
  const fixture = await mount(client);
  try {
    await expect.element(page.getByRole("button", { name: "Review model download" })).toBeVisible();
    await expect.element(page.getByText("Ollama is running", { exact: true })).toBeVisible();
    expect(follows("local-model-path-apps", "model-recommendation-section")).toBeTruthy();
    expect(page.getByRole("button", { name: "Set Up LM Studio", exact: true }).query()).toBeNull();
    await page.screenshot({
      path: "../../../../.vitest-screenshots/local-model-ollama-running-380.png",
    });
    await page.getByRole("button", { name: "Use LM Studio instead", exact: true }).click();
    await expect
      .element(page.getByRole("button", { name: "Set Up LM Studio", exact: true }))
      .toBeVisible();
  } finally {
    fixture.dispose();
  }
});

test("the empty state explains the situation once and leads with one path", async () => {
  appearance.scheme = "light";
  appearance.scale = 1;
  await page.viewport(380, 800);
  const fixture = await mount();
  try {
    await expect.element(page.getByTestId("local-models-empty")).toBeVisible();
    await expect.element(page.getByText("Set up a model app", { exact: true })).toBeVisible();
    expect(document.body.textContent?.match(/No local models found/g)).toHaveLength(1);
    expect(document.body.textContent?.match(/No model server is running/g)).toHaveLength(1);
    expect(follows("local-models-empty", "local-model-path-apps")).toBeTruthy();
    expect(follows("local-model-path-apps", "local-model-path-network")).toBeTruthy();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(380);
    await page.screenshot({
      path: "../../../../.vitest-screenshots/local-model-empty-380.png",
    });
  } finally {
    fixture.dispose();
  }
});
