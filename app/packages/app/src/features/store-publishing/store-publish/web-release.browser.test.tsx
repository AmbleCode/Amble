import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { WebReleasePanel } from "./web-release";

// Components read copy through the real i18n instance.
void i18n;

const fixture = vi.hoisted(() => ({
  inspectWebRelease: vi.fn(),
  runWebRelease: vi.fn(),
  installWebTool: vi.fn(),
  saveWebToken: vi.fn(),
  setupWebProvider: vi.fn(),
  theme: "light" as "light" | "dark",
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => fixture,
  useHosts: () => [],
}));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn() }));
vi.mock("@/components/terminal-pane", () => ({
  TerminalPane: () => <div>Provider choices appear here</div>,
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = () => (fixture.theme === "dark" ? darkTheme : lightTheme);
  return {
    StyleSheet: {
      create: (
        styles:
          | Record<string, unknown>
          | ((value: typeof lightTheme | typeof darkTheme) => Record<string, unknown>),
      ) => {
        if (typeof styles !== "function") return styles;
        return new Proxy(styles(theme()), { get: (_target, key: string) => styles(theme())[key] });
      },
    },
    withUnistyles:
      (Component: React.ComponentType<Record<string, unknown>>) =>
      ({ uniProps, ...props }: Record<string, unknown>) =>
        React.createElement(Component, {
          ...props,
          ...(typeof uniProps === "function" ? uniProps(theme()) : {}),
        }),
    useUnistyles: () => ({ theme: theme(), rt: {} }),
  };
});

const LONG_LABEL = "Vercel Enterprise Preview Environment";

function provider(overrides: Record<string, unknown> = {}) {
  return {
    id: "vercel",
    label: "Vercel",
    configured: true,
    configPaths: ["vercel.json"],
    cliInstalled: true,
    cliCommand: "vercel",
    linked: true,
    tokenSaved: true,
    installRecipeId: null,
    canDeploy: true,
    nextStep: null,
    detail: "Deploys with the project's Vercel configuration.",
    ...overrides,
  };
}

function mount(width: number) {
  const container = document.createElement("div");
  container.style.width = `${width}px`;
  container.style.margin = "0";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  return { container, root };
}

test.each([
  [320, "light"],
  [390, "dark"],
  [1280, "light"],
  [1280, "dark"],
] as const)(
  "CLI sign-in, advanced credentials and provider choices fit at %ipx in %s",
  async (width, theme) => {
    fixture.theme = theme;
    document.body.style.background = theme === "dark" ? "#101010" : "#ffffff";
    const facts = {
      tokenSaved: false,
      linked: false,
      canDeploy: false,
      connectionSupported: true,
      cliAuth: "required",
      label: "Vercel",
    };
    fixture.inspectWebRelease
      .mockReset()
      .mockResolvedValueOnce({ providers: [provider(facts)] })
      .mockResolvedValue({
        providers: [
          provider({
            ...facts,
            setup: { action: "login", status: "running", terminalId: "provider-login" },
          }),
        ],
      });
    fixture.setupWebProvider.mockReset().mockResolvedValue({
      provider: "vercel",
      status: "running",
      terminalId: "provider-login",
      message: "Finish signing in on the publishing computer.",
    });
    fixture.runWebRelease.mockReset();
    await page.viewport(width, 1000);
    const { container, root } = mount(width);
    try {
      await act(async () => root.render(<WebReleasePanel serverId="s1" cwd="/project" />));
      await expect.element(page.getByTestId("store-publish-web-login")).toBeVisible();
      expect(container.querySelector('[data-testid="store-publish-web-token-input"]')).toBeNull();
      await page.screenshot({
        path: `../../../../../../../output/web-cli-publishing-20261004/sign-in-${width}-${theme}.png`,
        fullPage: true,
      });
      await page.getByTestId("store-publish-web-token-advanced-toggle").click();
      await expect.element(page.getByTestId("store-publish-web-token-input")).toBeVisible();
      await page.getByTestId("store-publish-web-login").click();
      await expect.element(page.getByTestId("store-publish-web-setup-cancel")).toBeVisible();
      expect(fixture.runWebRelease).not.toHaveBeenCalled();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../output/web-cli-publishing-20261004/provider-setup-${width}-${theme}.png`,
        fullPage: true,
      });
    } finally {
      act(() => root.unmount());
      container.remove();
      fixture.theme = "light";
      document.body.style.background = "";
    }
  },
);

test.each([260, 320, 560])(
  "web hosting shows per-host state and review without overflow at %ipx",
  async (width) => {
    fixture.inspectWebRelease.mockReset().mockResolvedValue({
      providers: [
        provider({ label: LONG_LABEL }),
        provider({ id: "netlify", label: "Netlify", cliInstalled: false, canDeploy: false }),
        provider({ id: "replit", label: "Replit", cliInstalled: false, canDeploy: false }),
      ],
      requestId: "browser-web",
    });
    fixture.runWebRelease.mockReset();
    await page.viewport(width, 720);
    const { container, root } = mount(width);
    try {
      await act(async () => root.render(<WebReleasePanel serverId="s1" cwd="/project" />));
      await act(async () => Promise.resolve());
      expect(container.textContent).toContain("Web hosting");
      expect(container.textContent).toContain(LONG_LABEL);
      expect(container.textContent).toContain("Review");
      expect(container.textContent).toContain("Current workspace");
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      expect(
        container
          .querySelector<HTMLElement>('[data-testid="store-publish-web-current"]')
          ?.getBoundingClientRect().right,
      ).toBeLessThanOrEqual(width + 1);
      for (const control of container.querySelectorAll<HTMLElement>(
        "[role=radio], [role=checkbox], button",
      )) {
        expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(width + 1);
      }
      await page.screenshot({
        path: `../../../../../../../output/ui-main-20260921/publish-deploy-round-3/current/web-hosting-component-${width}.png`,
        fullPage: true,
      });
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);

test.each([300, 320, 1280])(
  "providers are one selector that opens a menu and switches provider at %ipx",
  async (width) => {
    fixture.inspectWebRelease.mockReset().mockResolvedValue({
      providers: [
        provider(),
        provider({ id: "netlify", label: "Netlify", cliInstalled: false, canDeploy: false }),
        provider({ id: "railway", label: "Railway", cliInstalled: false, canDeploy: false }),
        provider({ id: "replit", label: "Replit", cliInstalled: false, canDeploy: false }),
      ],
      requestId: "browser-selector",
    });
    await page.viewport(width, 720);
    const { container, root } = mount(width);
    try {
      await act(async () => root.render(<WebReleasePanel serverId="s1" cwd="/project" />));
      await act(async () => Promise.resolve());
      const select = page.getByTestId("store-publish-web-provider-select");
      await expect.element(select).toBeVisible();
      // Closed: one control stands for four providers.
      expect(
        container.querySelectorAll('[data-testid^="store-publish-web-provider-netlify"]'),
      ).toHaveLength(0);
      expect(container.querySelectorAll("[role=radio]")).toHaveLength(0);
      await select.click();
      for (const id of ["vercel", "netlify", "railway", "replit"]) {
        await expect.element(page.getByTestId(`store-publish-web-provider-${id}`)).toBeVisible();
      }
      await page.getByTestId("store-publish-web-provider-netlify").click();
      await expect.element(select).toHaveTextContent("Netlify");
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);

test("web hosting renders an empty state when the computer reports no providers", async () => {
  fixture.inspectWebRelease
    .mockReset()
    .mockResolvedValue({ providers: [], requestId: "browser-empty" });
  await page.viewport(320, 640);
  const { container, root } = mount(320);
  try {
    await act(async () => root.render(<WebReleasePanel serverId="s1" cwd="/project" />));
    await act(async () => Promise.resolve());
    await expect.element(page.getByTestId("store-publish-web-empty")).toBeVisible();
    expect(container.textContent).toContain("No supported hosting providers");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

test("a prefetched destination renders without inspecting the computer again", async () => {
  fixture.inspectWebRelease.mockReset().mockResolvedValue({
    providers: [provider()],
    requestId: "browser-prefetch",
  });
  await page.viewport(390, 800);
  const { container, root } = mount(390);
  try {
    await act(async () =>
      root.render(<WebReleasePanel serverId="s1" cwd="/project" visible={false} prefetch />),
    );
    await act(async () => Promise.resolve());
    expect(fixture.inspectWebRelease).toHaveBeenCalledOnce();
    // Selecting the destination only reveals the prepared page.
    await act(async () =>
      root.render(<WebReleasePanel serverId="s1" cwd="/project" visible prefetch />),
    );
    await act(async () => Promise.resolve());
    expect(fixture.inspectWebRelease).toHaveBeenCalledOnce();
    await expect.element(page.getByTestId("store-publish-web-run")).toBeVisible();
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

test("web hosting reports a failed run distinctly and fits a phone width", async () => {
  fixture.inspectWebRelease.mockReset().mockResolvedValue({
    providers: [provider()],
    requestId: "browser-failed",
  });
  fixture.runWebRelease.mockReset().mockResolvedValue({
    provider: "vercel",
    status: "failed",
    message: "Build failed on the computer",
    url: null,
    requestId: "browser-failed-run",
  });
  await page.viewport(320, 720);
  const { container, root } = mount(320);
  try {
    await act(async () => root.render(<WebReleasePanel serverId="s1" cwd="/project" />));
    await act(async () => Promise.resolve());
    await act(async () => page.getByTestId("store-publish-web-ack").click());
    await act(async () => page.getByTestId("store-publish-web-run").click());
    await expect.element(page.getByTestId("store-publish-web-failed")).toBeVisible();
    expect(container.textContent).toContain("Deployment failed");
    expect(container.textContent).not.toContain("Command finished");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

test("an unknown deployment survives sign-in, destination setup, cancel and acknowledgement on a phone", async () => {
  let setup: { action: "login" | "link"; status: "running"; terminalId: string } | undefined;
  fixture.inspectWebRelease.mockReset().mockImplementation(async () => ({
    providers: [
      provider({ connectionSupported: true, cliAuth: "required", ...(setup ? { setup } : {}) }),
    ],
  }));
  fixture.setupWebProvider.mockReset().mockImplementation(async ({ action }) => {
    setup =
      action === "cancel" ? undefined : { action, status: "running", terminalId: "owned-setup" };
    return {
      status: setup ? "running" : "cancelled",
      terminalId: setup?.terminalId ?? null,
      message: "Fixture setup",
    };
  });
  fixture.runWebRelease.mockReset().mockRejectedValue(new Error("Lost deployment response"));
  await page.viewport(390, 720);
  const { container, root } = mount(390);
  try {
    await act(async () => root.render(<WebReleasePanel serverId="s1" cwd="/project" />));
    await expect.element(page.getByTestId("store-publish-web-ack")).toBeVisible();
    await page.getByTestId("store-publish-web-ack").click();
    await page.getByTestId("store-publish-web-run").click();
    await expect.element(page.getByTestId("store-publish-web-uncertain")).toBeVisible();
    for (const action of ["login", "link"] as const) {
      await page.getByTestId(`store-publish-web-${action}`).click();
      await expect.element(page.getByTestId("store-publish-web-setup-cancel")).toBeVisible();
      await expect.element(page.getByTestId("store-publish-web-uncertain")).toBeVisible();
      await page.getByTestId("store-publish-web-setup-cancel").click();
      await expect
        .element(page.getByTestId("store-publish-web-setup-cancel"))
        .not.toBeInTheDocument();
      await page.getByTestId("store-publish-web-ack").click();
      await expect.element(page.getByTestId("store-publish-web-run")).toBeDisabled();
      expect(fixture.runWebRelease).toHaveBeenCalledTimes(1);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    await page.screenshot({
      path: "../../../../../../../output/worktree-integration/web-unknown-after-setup-390.png",
      fullPage: true,
    });
    await page.getByTestId("store-publish-web-retry").click();
    await expect.element(page.getByTestId("store-publish-web-uncertain")).not.toBeInTheDocument();
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});
