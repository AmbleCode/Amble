import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { ProviderSetupContent } from "./content";
import { deriveInstallSteps, type InstallStepId } from "./install-steps";
import type { ProviderInstallation } from "./use-installation";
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
const missingState: ProviderSetupState = {
  installed: false,
  auth: "unknown",
  login: "idle",
  canLogin: false,
  instructions: "",
};
type Runtime = NonNullable<ProviderInstallation["runtime"]>;

function installation(options: {
  installing: boolean;
  phase: "installing" | "error" | "cancelled";
  reached: InstallStepId;
  runtime: Runtime;
  code?: string;
  consent?: boolean;
  respond?: (decision: "allow" | "deny") => Promise<void>;
  error?: string;
  install?: () => Promise<void>;
}): ProviderInstallation {
  return {
    canInstall: true,
    installing: options.installing,
    activating: false,
    message: "",
    steps: deriveInstallSteps({
      job: {
        phase: options.phase,
        code: options.code ?? null,
        runtime: options.runtime,
        ...(options.consent
          ? { consent: { kind: "node-install" as const, secondsLeft: 500 } }
          : {}),
      },
      reached: options.reached,
      consentFlow: true,
    }),
    error: options.error ?? "",
    retryAvailable: false,
    dismissError: noop,
    install: options.install ?? done,
    cancel: done,
    consent: options.consent ? { secondsLeft: 500 } : null,
    runtime: options.runtime,
    jobCode: options.code ?? null,
    respondToConsent: options.respond ?? done,
  } as ProviderInstallation;
}

const layouts = [
  { name: "desktop", width: 960 },
  { name: "compact", width: 360 },
];

async function mount(width: number, value: ProviderInstallation) {
  const { page } = await import("vitest/browser");
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  await page.viewport(width, 820);
  const container = document.createElement("div");
  container.style.width = `${Math.min(width, 520)}px`;
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <ProviderSetupContent
        providerName="Plus"
        state={missingState}
        installation={value}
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
  return {
    page,
    container,
    cleanup: () => {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    },
  };
}
const rowStates = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>('[role="listitem"]')].map((row) =>
    row.getAttribute("data-state"),
  );

test.each(layouts)(
  "the Node.js question is asked, focusable and answerable at $name",
  async (layout) => {
    const respond = vi.fn(async (_decision: "allow" | "deny") => {});
    const view = await mount(
      layout.width,
      installation({
        installing: true,
        phase: "installing",
        reached: "consent",
        runtime: { source: "missing" },
        consent: true,
        respond,
      }),
    );
    try {
      const { page, container } = view;
      expect(rowStates(container)).toEqual([
        "done",
        "done",
        "waiting",
        "pending",
        "pending",
        "pending",
        "pending",
        "pending",
      ]);
      expect(container.textContent).toContain("Needs your OK");
      expect(container.textContent).toContain("Checking whether npm is installed");
      expect(container.textContent).toContain("Not found on this computer.");
      const group = container.querySelector('[role="group"]')!;
      expect(group.getAttribute("aria-labelledby")).toBe("provider-install-consent-title");
      expect(container.textContent).toContain("Install Node.js and npm for Plus?");
      // Focus lands on the question, not on Allow, so a stray Enter cannot approve it.
      expect(document.activeElement?.id).toBe("provider-install-consent-title");
      expect(container.scrollWidth).toBeLessThanOrEqual(layout.width);
      await page.screenshot({
        path: `../../../../../../../output/v019-release/install-steps/consent-asking-${layout.name}.png`,
        element: container,
      });
      await act(async () => page.getByRole("button", { name: "Not now" }).click());
      expect(respond).toHaveBeenLastCalledWith("deny");
      await act(async () => page.getByRole("button", { name: "Allow" }).click());
      expect(respond).toHaveBeenLastCalledWith("allow");
      respond.mockClear();
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      });
      expect(respond).toHaveBeenCalledWith("deny");
    } finally {
      view.cleanup();
    }
  },
);

test.each(layouts)(
  "a usable npm is shown as already installed with no question at $name",
  async (layout) => {
    const view = await mount(
      layout.width,
      installation({
        installing: true,
        phase: "installing",
        reached: "provider",
        runtime: {
          source: "system",
          npmVersion: "10.9.2",
          nodeVersion: "22.20.0",
          path: "/opt/node/lib/node_modules/npm/bin/npm-cli.js",
        },
      }),
    );
    try {
      const { page, container } = view;
      expect(rowStates(container)).toEqual([
        "done",
        "done",
        "active",
        "pending",
        "pending",
        "pending",
      ]);
      expect(container.textContent).toContain("npm 10.9.2 found");
      expect(container.textContent).toContain("/opt/node/lib/node_modules/npm/bin/npm-cli.js");
      expect(container.querySelector('[role="group"]')).toBeNull();
      expect(container.textContent).not.toContain("Allow");
      expect(container.scrollWidth).toBeLessThanOrEqual(layout.width);
      await page.screenshot({
        path: `../../../../../../../output/v019-release/install-steps/consent-found-${layout.name}.png`,
        element: container,
      });
    } finally {
      view.cleanup();
    }
  },
);

test.each(layouts)(
  "Not now ends clearly, with commands to copy and a retry at $name",
  async (layout) => {
    const install = vi.fn(done);
    const view = await mount(
      layout.width,
      installation({
        installing: false,
        phase: "cancelled",
        code: "PROVIDER_INSTALL_NODE_DECLINED",
        reached: "consent",
        runtime: { source: "too-old", nodeVersion: "18.0.0" },
        error: "Node.js and npm were not installed, so nothing was set up.",
        install,
      }),
    );
    try {
      const { page, container } = view;
      expect(rowStates(container)[2]).toBe("declined");
      expect(container.textContent).toContain("Not installed");
      expect(container.textContent).toContain("The Node.js on this computer (18.0.0) is too old.");
      expect(container.textContent).toContain("Nothing was installed");
      expect(container.textContent).toContain("winget install OpenJS.NodeJS.LTS");
      expect(container.textContent).toContain("brew install node");
      // The outcome replaces the failure text; there is no duplicate or error code.
      expect(container.textContent).not.toContain("PROVIDER_INSTALL_");
      expect(container.textContent).not.toContain("Copy details");
      expect(container.scrollWidth).toBeLessThanOrEqual(layout.width);
      await page.screenshot({
        path: `../../../../../../../output/v019-release/install-steps/consent-declined-${layout.name}.png`,
        element: container,
      });
      await act(async () => page.getByRole("button", { name: "Copy commands" }).click());
      await expect.element(page.getByRole("button", { name: "Copied" })).toBeVisible();
      await act(async () => page.getByRole("button", { name: "Retry installation" }).click());
      expect(install).toHaveBeenCalledTimes(1);
    } finally {
      view.cleanup();
    }
  },
);
