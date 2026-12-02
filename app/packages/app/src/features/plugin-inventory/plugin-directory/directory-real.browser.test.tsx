import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import shippedCatalog from "./catalog.json";
import { PluginDirectory, directoryInstallationUnavailable, pluginDirectoryEntries } from "./index";
import { directoryVisibleEntries } from "./model";

const fixture = vi.hoisted(() => ({ mode: "dark", install: vi.fn(), open: vi.fn() }));
// Only host lifecycle is isolated. Catalog, model and presentation are shipped code/data.
vi.mock("./use-installation", () => ({ useDirectoryInstallation: vi.fn() }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  useIsCompactFormFactor: () => window.innerWidth < 720,
}));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: fixture.open }));
vi.mock("lucide-react-native", async () => import("lucide-react"));
vi.mock("@/components/ui/text-input", async (original) => ({
  ...(await original<typeof import("@/components/ui/text-input")>()),
  EditingTextInput: (await import("@/components/ui/text-input/text-input.web")).EditingTextInput,
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  return {
    StyleSheet: {
      ...StyleSheet,
      create: (styles: object | ((theme: ReturnType<typeof current>) => Record<string, unknown>)) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key: string) => styles(current())[key] })
          : styles,
    },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    withUnistyles:
      (Component: React.ElementType) =>
      ({ uniProps, ...props }: { uniProps?: (theme: ReturnType<typeof current>) => object }) =>
        React.createElement(Component, { ...props, ...uniProps?.(current()) }),
  };
});

const CAPTURES = "../../../../../../../output/plugin-details-alignment-20261018/real-captures";
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  fixture.open.mockResolvedValue(undefined);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  document.body.style.backgroundColor = "";
  vi.unstubAllGlobals();
});

async function render(width: number) {
  await page.viewport(width, 900);
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  document.body.style.backgroundColor = (
    fixture.mode === "dark" ? darkTheme : lightTheme
  ).colors.surface0;
  container = document.createElement("div");
  Object.assign(container.style, {
    padding: "16px",
    width: "100%",
    maxWidth: "720px",
    boxSizing: "border-box",
    margin: "auto",
  });
  document.body.append(container);
  root = createRoot(container);
  const reason = directoryInstallationUnavailable({
    native: false,
    connected: true,
    supported: true,
    sourceSupported: true,
    pluginsEnabled: false,
  });
  expect(reason).toBe("Enable plugins above before installing on this computer.");
  await act(async () =>
    root.render(
      <PluginDirectory
        onInstall={fixture.install}
        canInstall={false}
        busy={false}
        installUnavailableReason={reason!}
      />,
    ),
  );
}

function assertContained() {
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  for (const control of container.querySelectorAll<HTMLElement>(
    "button, input, [role=button], [role=link]",
  )) {
    const rect = control.getBoundingClientRect();
    expect(rect.left).toBeGreaterThanOrEqual(0);
    expect(rect.right).toBeLessThanOrEqual(window.innerWidth);
    expect(rect.width).toBeGreaterThan(0);
  }
}

async function capture(name: string, statusId?: string) {
  const width = window.innerWidth;
  const height = Math.ceil(container.getBoundingClientRect().height) + 32;
  await cdp().send("Emulation.setDeviceMetricsOverride", {
    width: Math.max(width, 1600),
    height: height + 64,
    deviceScaleFactor: 1,
    mobile: false,
  });
  try {
    await page.viewport(width, height);
    window.scrollTo(0, 0);
    if (statusId) {
      const trigger = page.getByTestId(statusId);
      if (width < 720) await trigger.click();
      else await trigger.hover();
      await expect.element(page.getByRole("tooltip")).toBeVisible();
      await expect
        .poll(async () => getComputedStyle(await page.getByRole("tooltip").element()).opacity)
        .toBe("1");
    }
    await page.screenshot({ path: `${CAPTURES}/${name}.png` });
  } finally {
    await cdp().send("Emulation.clearDeviceMetricsOverride");
    await page.viewport(width, 900);
  }
}

for (const mode of ["light", "dark"]) {
  for (const width of [390, 1440]) {
    test(`shipped catalog preserves identity and disabled-install authority ${mode} ${width}`, async () => {
      fixture.mode = mode;
      // This equality also catches accidentally substituting a synthetic catalog fixture.
      expect(pluginDirectoryEntries).toEqual(shippedCatalog);
      expect(pluginDirectoryEntries).toHaveLength(263);
      expect(directoryVisibleEntries(pluginDirectoryEntries)).toHaveLength(257);
      await render(width);
      await expect.element(page.getByText("Community Plugins", { exact: true })).toBeVisible();
      await expect.element(page.getByText("1–12 of 257 plugins", { exact: true })).toBeVisible();
      expect(container.querySelectorAll('[data-testid^="directory-entry-"]')).toHaveLength(12);
      await expect.element(page.getByText("Account Switcher", { exact: true })).toBeVisible();
      await expect.element(page.getByText("By dutchakdev · MIT", { exact: true })).toBeVisible();
      assertContained();
      await capture(`list-${mode}-${width}`);
      expect(fixture.install).not.toHaveBeenCalled();

      const progress = pluginDirectoryEntries.find(
        (entry) => entry.id === "stevecastaneda/progress",
      );
      expect(progress).toBeDefined();
      expect(progress!.name).toBe("Progress");
      expect(progress!.author.name).toBe("Steve Castaneda");
      expect(progress!.verification.status).toBe("static-check-passed");
      const search = page.getByRole("textbox", { name: "Search community plugins" });
      await search.fill("Progress Steve Castaneda");
      await expect.element(page.getByText("1–1 of 1 plugins", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Details for Progress", exact: true }).click();
      await expect.element(page.getByText("Progress", { exact: true })).toBeVisible();
      const sidebar = await page.getByTestId("directory-detail-sidebar").element();
      const content = await page.getByTestId("directory-detail-content").element();
      expect(sidebar.textContent).toContain("Amble compatibility");
      const pill = await page.getByText("Static check passed", { exact: true }).element();
      expect(sidebar.contains(pill)).toBe(true);
      expect(content.contains(pill)).toBe(false);
      const sidebarLocator = page.getByTestId("directory-detail-sidebar");
      const alignedLabels = await Promise.all(
        [
          "Amble compatibility",
          "Identifier",
          progress!.runtimeId,
          "Audited version",
          progress!.version,
          "Licence",
          progress!.license,
          "Categories",
          "Resources",
        ].map((label) => sidebarLocator.getByText(label, { exact: true }).element()),
      );
      const alignedLinks = await Promise.all(
        ["Author on GitHub", "Pinned source", "Project history", "Pinned licence"].map((name) =>
          sidebarLocator.getByRole("link", { name, exact: true }).element(),
        ),
      );
      const category = await sidebarLocator
        .getByText(progress!.categories[0]!, { exact: true })
        .element();
      await expect
        .poll(() => {
          const rails = [
            ...alignedLabels,
            ...alignedLinks,
            pill.parentElement!,
            category.parentElement!,
          ].map((element) => element.getBoundingClientRect().left);
          return Math.max(...rails) - Math.min(...rails);
        })
        .toBeLessThan(1);
      await expect.element(page.getByText("Installation", { exact: true })).not.toBeInTheDocument();
      await expect
        .element(page.getByText("Steve Castaneda · stevecastaneda/progress", { exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Progress: Static check passed", exact: true }))
        .toBeVisible();
      await expect
        .element(
          page.getByText(
            "Static check passed with Amble foundation SDK 0.11.2; runtime unverified.",
            { exact: false },
          ),
        )
        .toBeVisible();
      await expect
        .element(
          page.getByText("Enable plugins above before installing on this computer.", {
            exact: true,
          }),
        )
        .toBeVisible();
      const install = page.getByRole("button", { name: "Install", exact: true });
      await expect.element(install).toBeDisabled();
      // Even a direct click event must not escape the component's current gate.
      const installElement = await install.element();
      await act(async () => {
        installElement.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      expect(fixture.install).not.toHaveBeenCalled();
      await page.getByRole("link", { name: "Pinned source", exact: true }).click();
      expect(fixture.open).toHaveBeenLastCalledWith(
        "https://cdn.jsdelivr.net/npm/@stevecastaneda/paseo-progress@1.1.0/",
      );
      await page.getByRole("link", { name: "Pinned licence", exact: true }).click();
      expect(fixture.open).toHaveBeenLastCalledWith(progress!.licenseUrl);
      assertContained();
      await capture(`progress-detail-${mode}-${width}`);
      await page.getByRole("tab", { name: "Source & licence", exact: true }).click();
      await expect.element(page.getByText("Static check passed", { exact: true })).toBeVisible();
      expect(
        sidebar.contains(await page.getByText("Static check passed", { exact: true }).element()),
      ).toBe(true);
      await capture(`progress-source-${mode}-${width}`);
      await page.getByRole("button", { name: "Back to plugins", exact: true }).click();
      await expect.element(search).toHaveValue("Progress Steve Castaneda");
      await expect.element(page.getByText("1–1 of 1 plugins", { exact: true })).toBeVisible();

      for (const [id, failureKind, label] of [
        ["dutchakdev/account-switcher", "missing-dependency", "Dependency setup needed"],
        ["sleeyax/catppuccin-theme", "archive-materialization", "Source review needed"],
      ] as const) {
        const entry = pluginDirectoryEntries.find((candidate) => candidate.id === id);
        expect(entry).toBeDefined();
        expect(entry!.verification.failureKind).toBe(failureKind);
        expect(entry!.verification.status).toBe("static-check-failed");
        await search.fill(id);
        await expect
          .element(page.getByRole("button", { name: `${entry!.name}: ${label}`, exact: true }))
          .toBeVisible();
        if (failureKind === "missing-dependency") {
          await capture(`yellow-tooltip-${mode}-${width}`, `directory-status-${id}`);
          await search.click();
        }
        await page.getByRole("button", { name: `Details for ${entry!.name}`, exact: true }).click();
        await expect
          .element(page.getByRole("button", { name: `${entry!.name}: ${label}`, exact: true }))
          .toBeVisible();
        await expect
          .element(page.getByText(entry!.verification.detail!, { exact: true }))
          .toBeVisible();
        await expect
          .element(page.getByRole("button", { name: "Install", exact: true }))
          .toBeDisabled();
        assertContained();
        if (mode === "dark" && width === 390) await capture(`${failureKind}-detail-dark-390`);
        await page.getByRole("button", { name: "Back to plugins", exact: true }).click();
        await expect.element(search).toHaveValue(id);
      }
      for (const hidden of pluginDirectoryEntries.filter(
        (entry) => entry.verification.failureKind === "requirements",
      )) {
        await search.fill(hidden.id);
        expect(container.querySelectorAll('[data-testid^="directory-entry-"]')).toHaveLength(0);
        await expect
          .element(page.getByRole("button", { name: `Details for ${hidden.name}`, exact: true }))
          .not.toBeInTheDocument();
        await expect
          .element(
            page.getByText("No matching plugins. Try another name, author or category.", {
              exact: true,
            }),
          )
          .toBeVisible();
      }
      await search.fill("alhassanaraouf/adwaita-theme");
      const smoke = page.getByRole("button", {
        name: "Adwaita Theme: Runtime smoke check passed",
        exact: true,
      });
      await expect.element(smoke).toBeVisible();
      await capture(
        `runtime-tooltip-${mode}-${width}`,
        "directory-status-alhassanaraouf/adwaita-theme",
      );
      if (width < 720) await smoke.click();
      else await smoke.hover();
      const tooltip = page.getByRole("tooltip");
      await expect.element(tooltip).toBeVisible();
      expect((await tooltip.element()).textContent).toBe(
        "Theme registration and cleanup checked with Amble.",
      );
      await search.click();
      await page.getByRole("button", { name: "Details for Adwaita Theme", exact: true }).click();
      await expect
        .element(
          page.getByText("Runtime smoke check passed with Amble foundation SDK 0.11.2.", {
            exact: false,
          }),
        )
        .toBeVisible();
      await capture(`runtime-detail-${mode}-${width}`);
      await page.getByRole("button", { name: "Back to plugins", exact: true }).click();
      if (mode === "dark" && width === 1440) {
        await search.fill("");
        for (let index = 0; index < 21; index += 1)
          await page.getByRole("button", { name: "Next", exact: true }).click();
        await expect
          .element(page.getByText("253–257 of 257 plugins", { exact: true }))
          .toBeVisible();
        expect(container.querySelectorAll('[data-testid^="directory-entry-"]')).toHaveLength(5);
      }
      expect(fixture.install).not.toHaveBeenCalled();
    });
  }
}
