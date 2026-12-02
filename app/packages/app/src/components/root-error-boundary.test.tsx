// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RootErrorBoundary, RootErrorFallback } from "./root-error-boundary";

const splash = vi.hoisted(() => ({ hide: vi.fn() }));

vi.mock("expo-splash-screen", () => splash);

const { runtime, theme } = vi.hoisted(() => ({
  runtime: { breakpoint: "xs" },
  theme: {
    spacing: { 2: 8, 3: 12, 4: 16, 6: 24, 8: 32 },
    borderWidth: { 1: 1 },
    borderRadius: { md: 6, lg: 8, xl: 12 },
    fontFamily: { ui: "system-ui", mono: "monospace" },
    fontSize: { xs: 11, code: 12, sm: 13, base: 15, xl: 20 },
    fontWeight: { normal: "400", medium: "500", semibold: "600" },
    colors: {
      accent: "#369",
      accentForeground: "#fff",
      border: "#333",
      borderAccent: "#444",
      destructive: "#c33",
      foreground: "#fff",
      foregroundMuted: "#aaa",
      surface0: "#111",
      surface1: "#181818",
      surface2: "#222",
      surface3: "#333",
    },
    opacity: { 50: 0.5 },
  },
}));

vi.mock("react-native-unistyles", () => ({
  StyleSheet: {
    create: (factory: unknown) => (typeof factory === "function" ? factory(theme) : factory),
  },
  useUnistyles: () => ({ theme, rt: runtime }),
  withUnistyles: (component: unknown) => component,
}));

vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 47, right: 3, bottom: 34, left: 5 }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const clientErrorActions = vi.hoisted(() => ({
  captureClientError: vi.fn(),
  sendClientErrorReport: vi.fn(),
  copyClientErrorText: vi.fn(),
}));

vi.mock("@/features/diagnostics/client-errors/lazy", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/diagnostics/client-errors/lazy")>();
  return { ...actual, ...clientErrorActions };
});

let root: Root | null = null;

beforeEach(() => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("HTMLElement", dom.window.HTMLElement);
  vi.stubGlobal("Node", dom.window.Node);
  vi.stubGlobal("navigator", dom.window.navigator);

  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.restoreAllMocks();
  splash.hide.mockClear();
  vi.unstubAllGlobals();
});

describe("RootErrorBoundary", () => {
  it("reveals its recovery screen when a root render fails before router startup", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    function FailedRoot(): React.JSX.Element {
      throw new Error("root startup failed");
    }

    act(() => {
      root?.render(
        <RootErrorBoundary onReload={vi.fn()}>
          <FailedRoot />
        </RootErrorBoundary>,
      );
    });

    expect(splash.hide).toHaveBeenCalledOnce();
    expect(document.querySelector('[data-testid="root-error-boundary"]')).not.toBeNull();
    expect(consoleError).toHaveBeenCalled();
  });

  it("keeps recovery visible if the native splash module also fails", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    splash.hide.mockImplementationOnce(() => {
      throw new Error("splash unavailable");
    });
    function FailedRoot(): React.JSX.Element {
      throw new Error("root startup failed");
    }

    act(() => {
      root?.render(
        <RootErrorBoundary onReload={vi.fn()}>
          <FailedRoot />
        </RootErrorBoundary>,
      );
    });

    expect(document.querySelector('[data-testid="root-error-boundary"]')).not.toBeNull();
  });
});

describe("RootErrorFallback", () => {
  for (const breakpoint of ["xs", "lg"]) {
    it(`keeps the safe-area header and reload action outside the scrollable details on ${breakpoint}`, () => {
      runtime.breakpoint = breakpoint;
      act(() => {
        root?.render(<RootErrorFallback error={"failure\n".repeat(200)} onReload={vi.fn()} />);
      });

      const screen = document.querySelector('[data-testid="root-error-boundary"]');
      const header = document.querySelector('[data-testid="root-error-boundary-header"]');
      const details = document.querySelector('[data-testid="root-error-boundary-details"]');
      const reload = document.querySelector('[data-testid="root-error-boundary-reload"]');

      expect(screen).not.toBeNull();
      expect(header).not.toBeNull();
      expect(details).not.toBeNull();
      expect(reload).not.toBeNull();
      expect(reload?.textContent).toBe("common.actions.reload");
      expect(screen?.getAttribute("style")).toContain("padding: 47px 3px 34px 5px");
      expect(details?.contains(header)).toBe(false);
      expect(details?.contains(reload)).toBe(false);
      expect(screen?.contains(reload)).toBe(true);
    });
  }

  it("sends the crash details to an agent and reports the outcome", async () => {
    clientErrorActions.sendClientErrorReport.mockResolvedValue({ outcome: "sent" });
    clientErrorActions.copyClientErrorText.mockResolvedValue(undefined);
    act(() => {
      root?.render(<RootErrorFallback error={"boom"} onReload={vi.fn()} />);
    });

    const send = document.querySelector('[data-testid="root-error-boundary-send"]');
    await act(async () => {
      (send as HTMLElement).click();
    });

    expect(clientErrorActions.sendClientErrorReport).toHaveBeenCalledWith(
      expect.stringContaining("boom"),
    );
    expect(document.querySelector('[data-testid="root-error-boundary-status"]')?.textContent).toBe(
      "clientErrors.sent",
    );
  });

  it("copies the crash details when no agent is available", async () => {
    clientErrorActions.sendClientErrorReport.mockResolvedValue({
      outcome: "unavailable",
      reason: "no-host",
    });
    clientErrorActions.copyClientErrorText.mockResolvedValue(undefined);
    act(() => {
      root?.render(<RootErrorFallback error={"boom"} onReload={vi.fn()} />);
    });

    const send = document.querySelector('[data-testid="root-error-boundary-send"]');
    await act(async () => {
      (send as HTMLElement).click();
    });

    expect(clientErrorActions.copyClientErrorText).toHaveBeenCalledWith("boom");
    expect(document.querySelector('[data-testid="root-error-boundary-status"]')?.textContent).toBe(
      "clientErrors.fallbackCopied",
    );
  });
});
