import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import { DirectProviderConnections, ProviderKeySetupSheet } from "./section";

test.each([390, 960])(
  "onboarding key form stays masked and fits %ipx in both themes",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 800);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const onClose = vi.fn();
    const onKeyReady = vi.fn(async () => {});
    try {
      for (const theme of ["dark", "light"] as const) {
        fixture.theme = theme;
        await act(async () =>
          root.render(
            <ProviderKeySetupSheet
              key={theme}
              serverId="host"
              initialProvider="codex"
              onKeyReady={onKeyReady}
              onClose={onClose}
            />,
          ),
        );
        await expect
          .element(page.getByRole("button", { name: "Save and check key" }))
          .toBeVisible();
        await page.getByPlaceholder("For example, Work").fill("Work key");
        const key = page.getByPlaceholder("Paste a key");
        await key.fill("test-key");
        expect(key.element().getAttribute("type")).toBe("password");
        expect(document.body.scrollWidth).toBeLessThanOrEqual(width);
        const save = page.getByRole("button", { name: "Save and check key" }).element();
        expect(save.getBoundingClientRect().right).toBeLessThanOrEqual(width);
        await page.screenshot({
          path: `../../../.vitest-screenshots/onboarding-api-key-${theme}-${width}.png`,
        });
        await act(async () => page.getByRole("button", { name: "Save and check key" }).click());
        await expect.poll(() => onKeyReady.mock.calls.length).toBeGreaterThan(0);
        expect(document.body.textContent).not.toContain("Open browser sign-in on host");
        onKeyReady.mockClear();
      }
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

const fixture = vi.hoisted(() => ({
  theme: "dark" as "dark" | "light",
  localCount: 2,
  firstStatus: "ready",
  secondStatus: "ready",
  compact: false,
  client: {
    providerKeys: async (input: { operation?: string; provider?: string; name?: string }) => ({
      sources: ["claude", "codex", "opencode-zen", "opencode-go", "groq", "openrouter"],
      entries: [
        {
          id: "direct-key-work",
          provider: input.operation === "save" ? input.provider : "codex",
          name: input.name ?? "Work key",
          enabled: true,
        },
      ],
    }),
  },
}));

test.each([
  { width: 390, provider: "codex" as const },
  { width: 960, provider: "codex" as const },
  { width: 390, provider: "claude" as const },
  { width: 960, provider: "claude" as const },
])(
  "$provider offers API keys without a managed sign-in account at $width px",
  async ({ width, provider }) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 850);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      for (const theme of ["dark", "light"] as const) {
        fixture.theme = theme;
        await act(async () =>
          root.render(<DirectProviderConnections key={theme} serverId="host" />),
        );
        await page
          .getByRole("button", {
            name: provider === "claude" ? "Anthropic API keys" : "OpenAI API keys",
          })
          .click();
        await expect.element(page.getByRole("button", { name: "Add API key" })).toBeVisible();
        expect(
          page.getByRole("button", { name: /Add (Codex|Claude) account/ }).elements(),
        ).toHaveLength(0);
        expect(page.getByRole("button", { name: "Sign in and enable" }).elements()).toHaveLength(0);
        expect(page.getByRole("button", { name: "Rename", exact: true }).elements()).toHaveLength(
          0,
        );
        expect(document.body.textContent).not.toContain("sign-in accounts");
        expect(document.body.textContent).not.toContain("Sign in on this computer");
        expect(document.body.scrollWidth).toBeLessThanOrEqual(width);
        await page.screenshot({
          path: `../../../.vitest-screenshots/${provider}-api-keys-${theme}-${width}.png`,
        });
      }
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each([390, 960])(
  "Settings saved-key verification controls fit %ipx without advertising unsupported proof",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 850);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const list = vi.spyOn(fixture.client, "providerKeys");
    try {
      for (const theme of ["dark", "light"] as const) {
        fixture.theme = theme;
        for (const source of ["codex", "opencode-go"] as const) {
          list.mockResolvedValue({
            sources: ["claude", "codex", "opencode-go"],
            entries: [
              { id: "direct-key-work", provider: source, name: "Work key", enabled: false },
            ],
          });
          await act(async () =>
            root.render(<DirectProviderConnections key={`${theme}/${source}`} serverId="host" />),
          );
          const label = source === "codex" ? "OpenAI API keys" : "OpenCode account";
          await expect.element(page.getByRole("button", { name: label })).toBeVisible();
          await page.getByRole("button", { name: label }).click();
          await expect.element(page.getByText("Work key", { exact: true })).toBeVisible();
          if (source === "codex") {
            const action = page.getByRole("button", { name: "Verify and enable" });
            await expect.element(action).toBeVisible();
            expect(action.element().getBoundingClientRect().right).toBeLessThanOrEqual(width);
          } else {
            await expect
              .element(
                page.getByText("Saved, unverified · No supported key check", { exact: true }),
              )
              .toBeVisible();
            expect(document.body.textContent).not.toContain("Verify and enable");
            await expect
              .element(page.getByRole("button", { name: "Add OpenCode Go account" }))
              .toBeVisible();
          }
          expect(document.body.scrollWidth).toBeLessThanOrEqual(width);
          await page.screenshot({
            path: `../../../.vitest-screenshots/settings-key-atomic-${source}-${theme}-${width}.png`,
          });
        }
      }
    } finally {
      list.mockRestore();
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each([390, 960])(
  "OpenCode combines Zen/Go key choices and reports unverified keys at %ipx",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 850);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      for (const theme of ["dark", "light"] as const) {
        fixture.theme = theme;
        const onKeyReady = vi.fn(async () => "unverified" as const);
        const onKeySaved = vi.fn(async () => {});
        const onClose = vi.fn();
        await act(async () =>
          root.render(
            <ProviderKeySetupSheet
              key={theme}
              serverId="host"
              initialProvider="opencode"
              onKeySaved={onKeySaved}
              onKeyReady={onKeyReady}
              onClose={onClose}
            />,
          ),
        );
        await expect
          .element(page.getByRole("button", { name: "Select OpenCode Zen" }))
          .toBeVisible();
        await expect
          .element(page.getByRole("button", { name: "Select OpenCode Go" }))
          .toBeVisible();
        expect(page.getByRole("button", { name: "Select Groq" }).query()).toBeNull();
        await page.getByRole("button", { name: "Select OpenCode Zen" }).click();
        await page
          .getByPlaceholder("For example, Work")
          .fill("Combined OpenCode account with separate Go key");
        await page.getByPlaceholder("Paste a key").fill("invalid-key");
        await page.getByRole("button", { name: "Choose provider" }).click();
        await page.getByRole("button", { name: "Select OpenCode Go" }).click();
        expect((page.getByPlaceholder("Paste a key").element() as HTMLInputElement).value).toBe(
          "invalid-key",
        );
        expect(page.getByPlaceholder("Paste a key").element().getAttribute("type")).toBe(
          "password",
        );
        expect(document.body.scrollWidth).toBeLessThanOrEqual(width);
        await page.screenshot({
          path: `../../../.vitest-screenshots/onboarding-opencode-${theme}-${width}.png`,
        });
        await act(async () => page.getByRole("button", { name: "Save key" }).click());
        await expect.poll(() => onKeyReady.mock.calls.length).toBe(1);
        expect(onKeyReady).toHaveBeenCalledWith(
          expect.objectContaining({ provider: "opencode-go" }),
          expect.any(AbortSignal),
        );
        await expect.element(page.getByText(/Key saved, unverified/)).toBeVisible();
        await expect.element(page.getByRole("button", { name: "Done" })).toBeVisible();
        expect(document.body.textContent).not.toContain("API key verified");
        await page.screenshot({
          path: `../../../.vitest-screenshots/onboarding-opencode-unverified-${theme}-${width}.png`,
        });
      }
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({}),
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({ patchConfig: async () => {} }),
}));
vi.mock("@/runtime/host-features", () => ({
  useHostFeature: (_: string, feature: string) => feature === "providerKeys",
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          serverInfo: {
            permissions: ["daemon.manage"],
          },
        },
      },
    }),
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  fetchProvidersSnapshot: async () => ({ entries: [] }),
  useProvidersSnapshot: () => ({
    entries: [
      {
        provider: "local-one",
        label: "Local · Ollama",
        localEndpointKey: "endpoint",
        status: fixture.firstStatus,
        models: [
          {
            id: "local/one",
            label:
              "Qwen with an exceptionally long descriptive model name that must wrap on a narrow phone",
          },
        ],
      },
      ...(fixture.localCount === 2
        ? [
            {
              provider: "local-two",
              label: "Local · Ollama",
              localEndpointKey: "endpoint",
              status: fixture.secondStatus,
              models: [{ id: "local/two", label: "Granite" }],
            },
          ]
        : []),
      ...(
        [
          ["copilot", "GitHub Copilot"],
          ["opencode", "OpenCode"],
          ["pi", "Pi"],
          ["omp", "Oh My Pi"],
        ] as const
      ).map(([provider, label]) => ({
        provider,
        label,
        status: "ready",
        models: [{ id: "model" }],
      })),
    ],
    refresh: async () => {},
  }),
}));
vi.mock("@/features/models/local-models", async () => {
  const react = await import("react");
  return {
    LocalModelsSheet: () => react.createElement("div", null, "Local models sheet"),
    groupLocalModelProviders: (await import("@/features/models/local-models/provider-groups"))
      .groupLocalModelProviders,
  };
});
vi.mock("@/features/navigation/branding/logo", () => ({ AmbleLogo: () => null }));
vi.mock("@/features/providers/provider-setup", () => ({ ProviderSetupSheet: () => null }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: async () => true }));
// Use the shipped Lucide paths through the SVG web bridge for appearance evidence.
vi.mock("lucide-react-native", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const icons = await Promise.all(
    Object.entries({
      Server: "server",
      ChevronRight: "chevron-right",
    }).map(async ([name, file]) => {
      const icon = await vi.importActual<{ default: React.ElementType }>(
        `lucide-react-native/icons/${file}`,
      );
      return [name, icon.default];
    }),
  );
  return { ...actual, ...Object.fromEntries(icons) };
});
vi.mock("react-native-svg", async (importOriginal) => {
  const { createElement } = await import("react");
  const actual = await importOriginal<Record<string, unknown>>();
  const element =
    (tag: string) =>
    ({ children, ...props }: React.PropsWithChildren<Record<string, unknown>>) =>
      createElement(tag, props, children);
  return {
    ...actual,
    default: element("svg"),
    Svg: element("svg"),
    Path: element("path"),
    Rect: element("rect"),
    Line: element("line"),
    Circle: element("circle"),
    Polyline: element("polyline"),
    SvgXml: () => null,
  };
});
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      ...StyleSheet,
      create: (
        factory: object | ((theme: import("@/styles/theme").Theme) => Record<string, unknown>),
      ) =>
        typeof factory === "function"
          ? new Proxy(
              {},
              {
                get: (_, name) =>
                  factory(fixture.theme === "dark" ? darkTheme : lightTheme)[String(name)],
              },
            )
          : factory,
    },
    useUnistyles: () => ({
      theme: fixture.theme === "dark" ? darkTheme : lightTheme,
      rt: { breakpoint: fixture.compact ? "xs" : "md" },
    }),
    withUnistyles:
      (Component: React.ElementType, mapping?: (theme: import("@/styles/theme").Theme) => object) =>
      ({ uniProps, ...props }: { uniProps?: (theme: import("@/styles/theme").Theme) => object }) =>
        React.createElement(Component, {
          ...props,
          ...mapping?.(fixture.theme === "dark" ? darkTheme : lightTheme),
          ...uniProps?.(fixture.theme === "dark" ? darkTheme : lightTheme),
        }),
  };
});

test.each([320, 960])(
  "direct provider rows and key action fit %ipx without gateway sign-in",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 760);
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(<DirectProviderConnections serverId="host" />));
      await expect.element(page.getByRole("button", { name: "OpenAI API keys" })).toBeVisible();
      await expect.element(page.getByRole("button", { name: "Anthropic API keys" })).toBeVisible();
      for (const provider of ["claude", "codex", "copilot", "opencode", "pi", "omp"]) {
        const icon = container.querySelector(`[data-testid="direct-provider-icon-${provider}"]`);
        expect(icon).not.toBeNull();
        expect(icon?.getBoundingClientRect().width, provider).toBe(20);
        expect(icon?.querySelector("svg path"), provider).not.toBeNull();
      }
      await page.screenshot({
        path: `../../../.vitest-screenshots/direct-provider-rows-${width}.png`,
        element: container,
      });
      await page.getByRole("button", { name: "OpenAI API keys" }).click();
      await expect.element(page.getByText("Work key")).toBeVisible();
      await expect.element(page.getByRole("button", { name: "Add API key" })).toBeVisible();
      await page.getByRole("button", { name: "Add provider key" }).click();
      await expect.element(page.getByPlaceholder("Search providers or Pi")).toBeVisible();
      await page.getByPlaceholder("Search providers or Pi").fill("open");
      await expect.element(page.getByRole("button", { name: "Select OpenCode Zen" })).toBeVisible();
      await expect.element(page.getByRole("button", { name: "Select OpenRouter" })).toBeVisible();
      expect(document.body.textContent).not.toContain("Sign in to gateway");
      expect(container.scrollWidth).toBeLessThanOrEqual(width + 1);
      await page.screenshot({
        path: `../../../.vitest-screenshots/direct-provider-connections-${width}.png`,
        element: container,
      });
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each(["dark", "light"] as const)(
  "groups local models in %s theme at desktop and compact widths",
  async (theme) => {
    fixture.theme = theme;
    fixture.localCount = 2;
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    for (const width of [1280, 390, 320]) {
      await page.viewport(width, 760);
      const container = document.createElement("div");
      container.style.width = `${width}px`;
      document.body.append(container);
      const root = createRoot(container);
      try {
        await act(async () => root.render(<DirectProviderConnections serverId="host" />));
        expect(container.querySelectorAll('[data-testid^="direct-provider-local-"]')).toHaveLength(
          1,
        );
        expect(container.textContent).toContain("Ready · 2 models reported");
        const localIcon = container.querySelector('[data-testid="direct-provider-icon-local-one"]');
        expect(localIcon?.querySelector("svg rect, svg path")).not.toBeNull();
        const localRow = container.querySelector('[data-testid="direct-provider-local-one"]');
        expect(localRow?.querySelector("svg path")).not.toBeNull();
        await page.getByRole("button", { name: "Local · Ollama account" }).click();
        await expect.element(page.getByText("Granite")).toBeVisible();
        await expect.element(page.getByText(/exceptionally long descriptive/)).toBeVisible();
        expect(container.textContent?.match(/Manage endpoint/g)).toHaveLength(1);
        expect(container.scrollWidth).toBeLessThanOrEqual(width + 1);
        await page.screenshot({
          path: `../../../.vitest-screenshots/owner-local-group-${theme}-${width}.png`,
          element: container,
        });
      } finally {
        act(() => root.unmount());
        container.remove();
      }
    }
    vi.unstubAllGlobals();
  },
);

test("shows the status of every model in a mixed endpoint", async () => {
  fixture.firstStatus = "ready";
  fixture.secondStatus = "unavailable";
  fixture.localCount = 2;
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<DirectProviderConnections serverId="host" />));
    expect(container.textContent).toContain("1 ready · 1 unavailable · 2 models");
    expect(container.textContent).not.toContain("Ready · 2 models reported");
  } finally {
    act(() => root.unmount());
    container.remove();
    fixture.secondStatus = "ready";
    vi.unstubAllGlobals();
  }
});

test("saved local endpoints keep Manage endpoint without a duplicate setup action", async () => {
  fixture.localCount = 1;
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1280, 800);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<DirectProviderConnections serverId="host" />));
    expect(
      page.getByRole("button", { name: "Connect compatible endpoint" }).elements(),
    ).toHaveLength(0);
    expect(page.getByRole("button", { name: "Add endpoint" }).elements()).toHaveLength(0);
    await expect.element(page.getByRole("button", { name: "Add provider key" })).toBeVisible();
    await page.getByRole("button", { name: /Ollama account/ }).click();
    await page.getByRole("button", { name: "Manage endpoint" }).click();
    await expect.element(page.getByText("Local models sheet")).toBeVisible();
  } finally {
    act(() => root.unmount());
    container.remove();
    fixture.localCount = 2;
    vi.unstubAllGlobals();
  }
});

test.each(["dark", "light"] as const)(
  "keeps the one-model owner row and singular count in %s theme",
  async (theme) => {
    fixture.theme = theme;
    fixture.localCount = 1;
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    for (const width of [1280, 320]) {
      await page.viewport(width, 760);
      const container = document.createElement("div");
      container.style.width = `${width}px`;
      document.body.append(container);
      const root = createRoot(container);
      try {
        await act(async () => root.render(<DirectProviderConnections serverId="host" />));
        expect(container.textContent).toContain("Ready · 1 model reported");
        expect(container.textContent).not.toContain("1 models");
        const localIcon = container.querySelector('[data-testid="direct-provider-icon-local-one"]');
        expect(localIcon?.querySelector("svg rect, svg path")).not.toBeNull();
        const localRow = container.querySelector('[data-testid="direct-provider-local-one"]');
        expect(localRow?.querySelector("svg path")).not.toBeNull();
        await page.getByRole("button", { name: "Local · Ollama account" }).click();
        await expect
          .element(page.getByText("Manage this computer's compatible model endpoint."))
          .toBeVisible();
        expect(container.textContent).not.toContain("Qwen with an exceptionally long");
        expect(container.textContent?.match(/Manage endpoint/g)).toHaveLength(1);
        expect(container.scrollWidth).toBeLessThanOrEqual(width + 1);
        await page.screenshot({
          path: `../../../.vitest-screenshots/owner-local-one-${theme}-${width}.png`,
          element: container,
        });
      } finally {
        act(() => root.unmount());
        container.remove();
      }
    }
    fixture.localCount = 2;
    vi.unstubAllGlobals();
  },
);

test.each([390, 960])(
  "additional CLI rows keep agent setup without managed accounts at %ipx in both themes",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 850);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      for (const theme of ["dark", "light"] as const) {
        fixture.theme = theme;
        for (const [provider, rowLabel] of [
          ["copilot", "GitHub Copilot"],
          ["omp", "Oh My Pi"],
          ["opencode", "OpenCode"],
        ] as const) {
          await act(async () =>
            root.render(<DirectProviderConnections key={`${theme}/${provider}`} serverId="host" />),
          );
          await page.getByRole("button", { name: `${rowLabel} account`, exact: true }).click();
          expect(page.getByTestId(`${provider}-cli-accounts`).elements()).toHaveLength(0);
          expect(
            page
              .getByRole("button", { name: /Add (Copilot|Oh My Pi|OpenCode) account/ })
              .elements(),
          ).toHaveLength(0);
          expect(
            page.getByRole("button", { name: "Manage agent account" }).elements(),
          ).toHaveLength(0);
          expect(document.body.scrollWidth).toBeLessThanOrEqual(width);
          await page.screenshot({
            path: `../../../.vitest-screenshots/${provider}-agent-setup-${theme}-${width}.png`,
          });
        }
      }
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each(["codex", "claude"] as const)(
  "%s has no managed sign-in account and no account transfer",
  async (provider) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await page.viewport(390, 850);
      await act(async () => root.render(<DirectProviderConnections serverId="host" />));
      await page
        .getByRole("button", {
          name: provider === "codex" ? "OpenAI API keys" : "Anthropic API keys",
          exact: true,
        })
        .click();
      await expect.element(page.getByRole("button", { name: "Add API key" })).toBeVisible();
      expect(page.getByTestId(`${provider}-cli-accounts`).elements()).toHaveLength(0);
      expect(
        page
          .getByRole("button", { name: "Use account from another computer", exact: true })
          .elements(),
      ).toHaveLength(0);
      expect(page.getByText(/Sign in on this computer/).elements()).toHaveLength(0);
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
