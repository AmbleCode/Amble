import { createElement, useMemo, useSyncExternalStore, type ComponentType } from "react";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";
import {
  DEFAULT_CLIENT_SETTINGS,
  type AppSettings,
  type AppSettingsUpdate,
} from "@/hooks/use-settings/storage";
import { i18n } from "@/i18n/i18next";
import { TerminalAppearanceSection } from "../../../../../../extensions/terminal-appearance/client/settings";

// No host/provider/usage RPC owner is mounted. Persistence is this in-memory device
// fixture; outbound HTTP and WebSocket are additionally confined to the exact test port.
const fixture = vi.hoisted(() => ({
  theme: {} as Theme,
  settings: {} as AppSettings,
  listeners: new Set<() => void>(),
  save: vi.fn(),
}));
vi.mock("@/hooks/use-settings", async () => ({
  ...(await import("@/hooks/use-settings/storage")),
  useAppSettings: () => ({
    settings: useSyncExternalStore(
      (listener) => {
        fixture.listeners.add(listener);
        return () => {
          fixture.listeners.delete(listener);
        };
      },
      () => fixture.settings,
    ),
    updateSettings: fixture.save,
  }),
}));
vi.mock("react-native-unistyles", async () => {
  // Shared chrome reads its styles at import, before beforeEach picks the theme.
  const { darkTheme: importTheme } = await import("@/styles/theme");
  const current = (): Theme => (fixture.theme.colors ? fixture.theme : importTheme);
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { insets: { top: 0, bottom: 0, left: 0, right: 0 } },
    }),
    UnistylesRuntime: {
      get themeName() {
        return current().colorScheme;
      },
    },
    StyleSheet: {
      create: (factory: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        typeof factory === "function"
          ? new Proxy({}, { get: (_target, key) => factory(current())[key as string] })
          : factory,
    },
    withUnistyles: (
      Component: ComponentType<Record<string, unknown>>,
      mapping?: (theme: Theme) => Record<string, unknown>,
    ) =>
      function Themed(props: Record<string, unknown>) {
        const { uniProps, ...rest } = props;
        return createElement(Component, {
          ...rest,
          ...mapping?.(current()),
          ...(typeof uniProps === "function" ? uniProps(current()) : {}),
        });
      },
  };
});
beforeEach(async () => {
  expect(["127.0.0.1", "localhost"]).toContain(location.hostname);
  const testOrigin = location.origin;
  fixture.theme = darkTheme;
  fixture.settings = {
    ...DEFAULT_CLIENT_SETTINGS,
    terminalAppearance: { fontSize: 16, colors: { cursor: "#abcdef", red: "#bb0000" } },
  };
  fixture.save.mockReset().mockImplementation(async (patch: AppSettingsUpdate) => {
    fixture.settings = {
      ...fixture.settings,
      ...(typeof patch === "function" ? patch(fixture.settings) : patch),
    };
    fixture.listeners.forEach((listener) => listener());
  });
  await i18n.changeLanguage("en");
  const originalFetch = globalThis.fetch.bind(globalThis);
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin !== testOrigin) throw new Error("TERMINAL_TEST_OUTBOUND_DENIED");
    return originalFetch(input, init);
  });
  const OriginalWebSocket = globalThis.WebSocket;
  vi.stubGlobal(
    "WebSocket",
    class extends OriginalWebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        if (new URL(url).origin !== testOrigin.replace(/^http/, "ws"))
          throw new Error("TERMINAL_TEST_WEBSOCKET_DENIED");
        super(url, protocols);
      }
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function AppearanceFixture() {
  const { colors } = fixture.theme;
  const style = useMemo(() => ({ background: colors.surface0, padding: 16 }), [colors.surface0]);
  return (
    <div style={style}>
      <TerminalAppearanceSection />
    </div>
  );
}

async function chooseFont(
  view: ReturnType<typeof render>,
  field: "fontFamily" | "fontSize",
  value: string,
  custom = false,
  capture = false,
) {
  fireEvent.click(view.getByTestId(`terminal-appearance-${field}`));
  const placeholder = field === "fontFamily" ? "Search fonts" : "Search sizes";
  const search = await view.findByPlaceholderText(placeholder);
  if (capture) {
    await expect.element(page.getByText(value, { exact: true })).toBeVisible();
    await page.screenshot({
      path: `../../../../../../../output/terminal-font-selectors-20261017/${field}-menu-${window.innerWidth}.png`,
    });
  }
  if (custom) {
    fireEvent.change(search, { target: { value } });
    fireEvent.click(await view.findByText(`Use "${value}"`, { exact: true }));
  } else {
    fireEvent.click(await view.findByText(value, { exact: true }));
  }
  // The phone picker is a sheet that animates away, which takes over a second on a slow runner.
  await waitFor(() => expect(view.queryByPlaceholderText(placeholder)).toBeNull(), {
    timeout: 5_000,
  });
}

test("terminal font validation retains a valid fallback for quoted names", async () => {
  await page.viewport(1100, 1000);
  const view = render(<AppearanceFixture />);
  await chooseFont(view, "fontFamily", '"Broken', true);
  fireEvent.click(view.getByRole("button", { name: "Save terminal appearance" }));
  expect(fixture.save).not.toHaveBeenCalled();
  expect(view.getAllByRole("alert").length).toBeGreaterThan(0);
  await chooseFont(view, "fontFamily", '"Missing Font #1"', true);
  fireEvent.click(view.getByRole("button", { name: "Save terminal appearance" }));
  await waitFor(() =>
    expect(fixture.settings.terminalAppearance?.fontFamily).toBe('"Missing Font #1"'),
  );
  const line = view.getByTestId("terminal-appearance-preview").firstElementChild!;
  expect(getComputedStyle(line).fontFamily).toContain("Missing Font #1");
  expect(getComputedStyle(line).fontFamily).toContain("monospace");
});

test.each([1100, 390])(
  "terminal appearance controls and reviewed import at %ipx",
  async (width) => {
    await page.viewport(width, 1100);
    fixture.theme = width === 390 ? lightTheme : darkTheme;
    const view = render(<AppearanceFixture />);
    await page.getByTestId("settings-appearance-terminal").screenshot({
      path: `../../../../.vitest-screenshots/f9-terminal-appearance-${width}.png`,
    });
    const backgroundColor = width === 390 ? "#f0f4f8" : "#123456";
    expect(view.getByTestId("terminal-appearance-fontSize").textContent).toContain("16 px");
    await chooseFont(view, "fontSize", "15px", true);
    fireEvent.click(view.getByRole("button", { name: "Save terminal appearance" }));
    expect(fixture.save).not.toHaveBeenCalled();
    expect(view.getAllByRole("alert").length).toBeGreaterThan(0);
    await chooseFont(view, "fontSize", "15 px");
    fireEvent.click(view.getByTestId("terminal-appearance-colors-toggle"));
    const background = view.getByTestId("terminal-appearance-background") as HTMLInputElement;
    fireEvent.change(background, { target: { value: backgroundColor } });
    fireEvent.click(view.getByTestId("terminal-appearance-colors-toggle"));
    fireEvent.click(view.getByTestId("terminal-appearance-colors-toggle"));
    expect((view.getByTestId("terminal-appearance-background") as HTMLInputElement).value).toBe(
      backgroundColor,
    );
    fireEvent.click(view.getByRole("button", { name: "Save terminal appearance" }));
    await waitFor(() =>
      expect(fixture.settings.terminalAppearance).toEqual({
        fontSize: 15,
        colors: { cursor: "#abcdef", red: "#bb0000", background: backgroundColor },
      }),
    );
    fireEvent.click(view.getByTestId("terminal-appearance-colors-toggle"));
    fireEvent.click(view.getByTestId("terminal-appearance-import-toggle"));
    const config = view.getByTestId("terminal-appearance-config") as HTMLTextAreaElement;
    fireEvent.change(config, {
      target: { value: "font-size = 14\npalette = 2=#abc\ncommand = SECRET_VALUE" },
    });
    fireEvent.click(view.getByRole("button", { name: "Review import" }));
    expect(view.getByTestId("terminal-appearance-review").textContent).toContain(
      "command is unsupported",
    );
    expect(view.getByTestId("terminal-appearance-review").textContent).not.toContain(
      "SECRET_VALUE",
    );
    expect(fixture.save).toHaveBeenCalledTimes(1);
    fireEvent.change(config, { target: { value: "font-size=99" } });
    expect(view.queryByRole("button", { name: "Apply reviewed appearance" })).toBeNull();
    fireEvent.click(view.getByRole("button", { name: "Review import" }));
    expect(view.queryByRole("button", { name: "Apply reviewed appearance" })).toBeNull();
    fireEvent.change(config, {
      target: { value: "font-size=14\npalette=2=#abc\ncommand=SECRET_VALUE" },
    });
    fireEvent.click(view.getByRole("button", { name: "Review import" }));
    await expect
      .element(page.getByRole("button", { name: "Apply reviewed appearance" }))
      .toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.getByTestId("settings-appearance-terminal").screenshot({
      path: `../../../../../../../output/terminal-font-selectors-20261017/terminal-${width}.png`,
    });
    fireEvent.click(view.getByRole("button", { name: "Apply reviewed appearance" }));
    await waitFor(() =>
      expect(fixture.settings.terminalAppearance).toEqual({
        fontSize: 14,
        colors: {
          cursor: "#abcdef",
          red: "#bb0000",
          background: backgroundColor,
          green: "#aabbcc",
        },
      }),
    );
    fireEvent.click(view.getByRole("button", { name: "Reset terminal appearance" }));
    await waitFor(() => expect(fixture.settings.terminalAppearance).toEqual({}));
  },
);

test("terminal appearance explicit file selection, invalid text and draft recovery", async () => {
  await page.viewport(390, 1000);
  const view = render(<AppearanceFixture />);
  fireEvent.click(view.getByTestId("terminal-appearance-import-toggle"));
  const input = view.container.querySelector<HTMLInputElement>('input[type="file"]')!;
  expect(input).toBeTruthy();
  expect(fixture.save).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { files: [new File(["background=abc"], "config")] } });
  const config = view.getByTestId("terminal-appearance-config") as HTMLTextAreaElement;
  await waitFor(() => expect(config.value).toBe("background=abc"));
  expect(fixture.save).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Review import" }));
  fixture.save.mockRejectedValueOnce(new Error("private file details"));
  fireEvent.click(view.getByRole("button", { name: "Apply reviewed appearance" }));
  await waitFor(() =>
    expect(view.getByRole("alert").textContent).toContain("Your edits are retained"),
  );
  expect(config.value).toBe("background=abc");
  expect(view.container.textContent).not.toContain("private file details");
  fireEvent.change(input, { target: { files: [new File(["x".repeat(65537)], "too-big")] } });
  await waitFor(() => expect(view.getByRole("alert").textContent).toContain("64 KiB"));
  expect(view.queryByRole("button", { name: "Apply reviewed appearance" })).toBeNull();
});

test.each([1100, 390])(
  "terminal font options, defaults and saved custom values at %ipx",
  async (width) => {
    await page.viewport(width, 1000);
    fixture.theme = width === 390 ? lightTheme : darkTheme;
    fixture.settings = {
      ...fixture.settings,
      monoFontFamily: "Consolas, monospace",
      codeFontSize: 13,
      terminalAppearance: {
        fontFamily: '"My custom font", monospace',
        fontSize: 14.5,
        colors: { red: "#aabbcc" },
      },
    };
    const view = render(<AppearanceFixture />);
    expect(view.getByTestId("terminal-appearance-fontFamily").textContent).toContain(
      "My custom font",
    );
    expect(view.getByTestId("terminal-appearance-fontSize").textContent).toContain("14.5");
    await chooseFont(view, "fontFamily", "JetBrains Mono", false, true);
    await chooseFont(view, "fontSize", "9 px");
    expect(
      getComputedStyle(view.getByTestId("terminal-appearance-preview").firstElementChild!).fontSize,
    ).toBe("9px");
    await chooseFont(view, "fontSize", "22 px", false, true);
    expect(fixture.save).not.toHaveBeenCalled();
    expect(
      getComputedStyle(view.getByTestId("terminal-appearance-preview").firstElementChild!)
        .fontFamily,
    ).toContain("JetBrains Mono");
    fireEvent.click(view.getByRole("button", { name: "Save terminal appearance" }));
    await waitFor(() => expect(fixture.settings.terminalAppearance?.fontSize).toBe(22));
    expect(fixture.settings.terminalAppearance?.fontFamily).toContain("JetBrains Mono");
    await chooseFont(view, "fontFamily", "Follow code font");
    await chooseFont(view, "fontSize", "Follow code size");
    fireEvent.click(view.getByRole("button", { name: "Save terminal appearance" }));
    await waitFor(() =>
      expect(fixture.settings.terminalAppearance).toEqual({ colors: { red: "#aabbcc" } }),
    );
    expect(view.getByTestId("terminal-appearance-fontFamily").textContent).toBe("Follow code font");
    const line = view.getByTestId("terminal-appearance-preview").firstElementChild!;
    expect(getComputedStyle(line).fontFamily).toContain("Consolas");
    expect(getComputedStyle(line).fontSize).toBe("13px");
    await chooseFont(view, "fontSize", "14.5", true);
    fixture.save.mockRejectedValueOnce(new Error("private details"));
    fireEvent.click(view.getByRole("button", { name: "Save terminal appearance" }));
    await waitFor(() =>
      expect(view.getByRole("alert").textContent).toContain("Your edits are retained"),
    );
    expect(view.getByTestId("terminal-appearance-fontSize").textContent).toBe("14.5");
    fireEvent.click(view.getByRole("button", { name: "Save terminal appearance" }));
    await waitFor(() => expect(fixture.settings.terminalAppearance?.fontSize).toBe(14.5));
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  },
);
