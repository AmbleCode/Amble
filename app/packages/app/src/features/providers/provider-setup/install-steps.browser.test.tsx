import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { ProviderSetupContent } from "./content";
import { deriveInstallSteps, type InstallStepId } from "./install-steps";
vi.mock("lucide-react-native", async () => import("lucide-react"));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn(async () => true) }));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      ...StyleSheet,
      create: (factory: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof factory === "function" ? factory(darkTheme) : factory)[key],
          },
        ),
    },
    useUnistyles: () => ({ theme: darkTheme, rt: { breakpoint: "md" } }),
    withUnistyles: (Component: React.ElementType, mappedProps?: (theme: Theme) => object) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Theme) => object;
        [key: string]: unknown;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mappedProps?.(darkTheme),
          ...uniProps?.(darkTheme),
        });
      },
  };
});

const noop = () => {};
const done = async () => {};
const missing: ProviderSetupState = {
  installed: false,
  auth: "unknown",
  login: "idle",
  canLogin: false,
  instructions: "",
};

function installation(options: {
  installing: boolean;
  reached: InstallStepId;
  phase: "installing" | "error" | "cancelled";
  code?: string;
  install?: () => Promise<void>;
  cancel?: () => Promise<void>;
  error?: string;
}) {
  return {
    canInstall: true,
    installing: options.installing,
    activating: false,
    message: "",
    steps: deriveInstallSteps({
      job: { phase: options.phase, code: options.code ?? null },
      reached: options.reached,
    }),
    error: options.error ?? "",
    retryAvailable: false,
    dismissError: noop,
    consent: null,
    runtime: null,
    jobCode: options.code ?? null,
    respondToConsent: done,
    install: options.install ?? done,
    cancel: options.cancel ?? done,
  };
}

const layouts = [
  { name: "desktop", width: 960 },
  { name: "compact", width: 360 },
];

test.each(layouts)("install steps show real progress and cancel at $name width", async (layout) => {
  const { page } = await import("vitest/browser");
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  await page.viewport(layout.width, 760);
  const container = document.createElement("div");
  container.style.width = `${Math.min(layout.width, 520)}px`;
  document.body.append(container);
  const root = createRoot(container);
  const cancel = vi.fn(done);
  try {
    await act(async () =>
      root.render(
        <ProviderSetupContent
          providerName="Plus"
          state={missing}
          installation={installation({
            installing: true,
            phase: "installing",
            reached: "provider",
            cancel,
          })}
          busy={false}
          error=""
          models="idle"
          loadedModels={[]}
          restart={false}
          client
          check={done}
          restartHost={done}
          setRestart={noop}
          onClose={noop}
          openExternalUrl={done}
          setError={noop}
        />,
      ),
    );
    const rows = [...container.querySelectorAll<HTMLElement>('[role="listitem"]')];
    expect(rows.map((row) => row.getAttribute("data-state"))).toEqual([
      "done",
      "done",
      "active",
      "pending",
      "pending",
      "pending",
    ]);
    expect(container.querySelector('[role="list"]')?.getAttribute("aria-live")).toBe("polite");
    // The state is also written out, so colour and icon are never the only signal.
    expect(rows[2]!.textContent).toContain("In progress");
    expect(rows[0]!.textContent).toContain("Done");
    expect(container.textContent).toContain("Installing Plus");
    expect(container.textContent).toContain("Downloading and installing it.");
    expect(container.scrollWidth).toBeLessThanOrEqual(layout.width);
    for (const row of rows) expect(row.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await page.screenshot({
      path: `../../../../../../../output/v019-release/install-steps/after-progress-${layout.name}.png`,
      element: container,
    });
    await act(async () => page.getByRole("button", { name: "Cancel installation" }).click());
    expect(cancel).toHaveBeenCalledTimes(1);
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test.each(layouts)(
  "a failed step keeps progress and offers retry and copy at $name",
  async (layout) => {
    const { page } = await import("vitest/browser");
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await i18n.changeLanguage("en");
    await page.viewport(layout.width, 760);
    const container = document.createElement("div");
    container.style.width = `${Math.min(layout.width, 520)}px`;
    document.body.append(container);
    const root = createRoot(container);
    const install = vi.fn(done);
    try {
      await act(async () =>
        root.render(
          <ProviderSetupContent
            providerName="Plus"
            state={missing}
            installation={installation({
              installing: false,
              phase: "error",
              code: "PROVIDER_INSTALL_PACKAGE_SETUP",
              reached: "provider",
              install,
              error:
                "Amble could not install the provider package. (PROVIDER_INSTALL_PACKAGE_SETUP)",
            })}
            busy={false}
            error=""
            models="idle"
            loadedModels={[]}
            restart={false}
            client
            check={done}
            restartHost={done}
            setRestart={noop}
            onClose={noop}
            openExternalUrl={done}
            setError={noop}
          />,
        ),
      );
      const rows = [...container.querySelectorAll<HTMLElement>('[role="listitem"]')];
      expect(rows.map((row) => row.getAttribute("data-state"))).toEqual([
        "done",
        "done",
        "failed",
        "pending",
        "pending",
        "pending",
      ]);
      expect(rows[2]!.textContent).toContain("Failed");
      expect(container.textContent).toContain("PROVIDER_INSTALL_PACKAGE_SETUP");
      // The reason appears once, in the steps panel, not again below it.
      expect(container.textContent!.split("PROVIDER_INSTALL_PACKAGE_SETUP").length).toBe(2);
      expect(container.textContent).toContain("Finished steps are kept.");
      expect(container.scrollWidth).toBeLessThanOrEqual(layout.width);
      await page.screenshot({
        path: `../../../../../../../output/v019-release/install-steps/after-failed-${layout.name}.png`,
        element: container,
      });
      await act(async () => page.getByRole("button", { name: "Retry installation" }).click());
      expect(install).toHaveBeenCalledTimes(1);
      await act(async () => page.getByRole("button", { name: "Copy details" }).click());
      await expect.element(page.getByRole("button", { name: "Copied" })).toBeVisible();
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each(layouts)(
  "before: single-spinner fallback when no steps are available at $name",
  async (layout) => {
    const { page } = await import("vitest/browser");
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await i18n.changeLanguage("en");
    await page.viewport(layout.width, 760);
    const container = document.createElement("div");
    container.style.width = `${Math.min(layout.width, 520)}px`;
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <ProviderSetupContent
            providerName="Plus"
            state={missing}
            installation={{
              ...installation({ installing: true, phase: "installing", reached: "verify" }),
              steps: null,
              message: "Checking the installation…",
            }}
            busy={false}
            error=""
            models="idle"
            loadedModels={[]}
            restart={false}
            client
            check={done}
            restartHost={done}
            setRestart={noop}
            onClose={noop}
            openExternalUrl={done}
            setError={noop}
          />,
        ),
      );
      expect(container.textContent).toContain("Checking the installation…");
      expect(container.querySelector('[role="list"]')).toBeNull();
      await page.screenshot({
        path: `../../../../../../../output/v019-release/install-steps/before-spinner-${layout.name}.png`,
        element: container,
      });
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
