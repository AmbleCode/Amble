import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { PluginDirectory, type PluginDirectoryProps } from "./index";

const fixture = vi.hoisted(() => ({ mode: "dark", scale: 1, install: vi.fn(), open: vi.fn() }));
const data = vi.hoisted(() => {
  const statusAt = (index: number) => {
    if (index === 1 || index >= 26) return "static-check-failed";
    if (index === 2) return "runtime-smoke-passed";
    if (index === 3) return "static-check-passed";
    return "not-tested";
  };
  const longName =
    "Workspace planning and collaboration for the international community of independent plugin developers";
  const entries = Array.from({ length: 29 }, (_, index) => ({
    id: `original-author/plugin-${index}`,
    name: index === 0 ? longName : `Original plugin ${String(index).padStart(2, "0")}`,
    description:
      "Original community functionality with a detailed description that must wrap within the available space.",
    author: {
      name: "Original Community Author with a long display name",
      github: "original-author",
    },
    license: index === 2 ? "Apache-2.0" : "MIT",
    sourceUrl: "https://github.com/original-author/original-project/tree/a".padEnd(100, "a"),
    licenseUrl: "https://cdn.jsdelivr.net/npm/original-project@1.2.3/LICENSE",
    version: "1.2.3",
    runtimeId: "shared-runtime-id",
    categories: [index < 26 ? "productivity" : "themes"],
    requirements: { paseo: ">=0.11.0" },
    installInput: {
      source: "npm:original-project@1.2.3",
      ...(index === 0 ? { ref: "a".repeat(40) } : {}),
    },
    verification: {
      status: statusAt(index),
      foundationVersion: "0.11.2",
      ...(index >= 26
        ? {
            failureKind: ["missing-dependency", "requirements", "archive-materialization"][
              index - 26
            ],
          }
        : {}),
      ...(index === 1
        ? { checkedAt: "2026-10-16T23:00:00Z", detail: "Required SDK import is unavailable." }
        : {}),
    },
  }));
  return { entries, longName };
});
vi.mock("./catalog.json", () => ({ default: data.entries }));
// Integration owns host selection/trust; this fixture tests injected presentation.
vi.mock("./use-installation", () => ({ useDirectoryInstallation: vi.fn() }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  useIsCompactFormFactor: () => window.innerWidth < 720,
}));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: fixture.open }));
vi.mock("lucide-react-native", async () => import("lucide-react"));
// Keep the editing surface's shipped browser IME/text ownership.
vi.mock("@/components/ui/text-input", async (original) => ({
  ...(await original<typeof import("@/components/ui/text-input")>()),
  EditingTextInput: (await import("@/components/ui/text-input/text-input.web")).EditingTextInput,
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * fixture.scale]),
      ),
    };
  };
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

const CAPTURES = "../../../../../../../output/plugin-details-alignment-20261018/fixtures";
let root: Root;
let container: HTMLDivElement;
let props: PluginDirectoryProps;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  fixture.mode = "dark";
  fixture.scale = 1;
  fixture.open.mockResolvedValue(undefined);
  props = { onInstall: fixture.install, canInstall: true, busy: false };
});
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  document.body.style.backgroundColor = "";
  vi.unstubAllGlobals();
});

async function render(width = 1024) {
  await page.viewport(width, 900);
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  document.body.style.backgroundColor = (
    fixture.mode === "dark" ? darkTheme : lightTheme
  ).colors.surface0;
  container = document.createElement("div");
  Object.assign(container.style, {
    padding: "16px",
    width: "100%",
    maxWidth: "1000px",
    boxSizing: "border-box",
    margin: "auto",
  });
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<PluginDirectory {...props} />));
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
  // Size the outer Chromium viewport too: Vitest otherwise scales tall iframes
  // down to its runner window, producing unreadable scaled captures.
  await cdp().send("Emulation.setDeviceMetricsOverride", {
    width: Math.max(width, 1280),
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
  for (const width of [390, 1024]) {
    test(`browse, search and return preserve original identity and drafts ${mode} ${width}`, async () => {
      fixture.mode = mode;
      await render(width);
      await expect.element(page.getByText("Community Plugins", { exact: true })).toBeVisible();
      expect(container.querySelectorAll('[data-testid^="directory-entry-"]')).toHaveLength(12);
      await expect.element(page.getByText(data.longName, { exact: true })).toBeVisible();
      assertContained();
      await capture(`list-${mode}-${width}`);
      expect(fixture.install).not.toHaveBeenCalled();

      await page.getByRole("button", { name: `Details for ${data.longName}`, exact: true }).click();
      await expect.element(page.getByText(data.longName, { exact: true })).toBeVisible();
      assertContained();
      await capture(`long-details-${mode}-${width}`);
      await page.getByRole("button", { name: "Back to plugins", exact: true }).click();

      const search = page.getByRole("textbox", { name: "Search community plugins" });
      await search.fill("Original-author productivity");
      await expect.element(page.getByText("1–12 of 25 plugins", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await expect.element(page.getByText("Page 2 of 3", { exact: true })).toBeVisible();
      await page
        .getByRole("button", { name: "Details for Original plugin 13", exact: true })
        .click();
      await expect.element(page.getByText("Original plugin 13", { exact: true })).toBeVisible();
      await expect
        .element(
          page.getByRole("button", {
            name: "Original plugin 13: Not tested with Amble",
            exact: true,
          }),
        )
        .toBeVisible();
      await expect
        .element(
          page.getByText(
            "Original Community Author with a long display name · original-author/plugin-13",
            { exact: true },
          ),
        )
        .toBeVisible();
      expect(fixture.install).not.toHaveBeenCalled();
      await page.getByRole("link", { name: "Pinned source", exact: true }).click();
      expect(fixture.open).toHaveBeenLastCalledWith(
        "https://cdn.jsdelivr.net/npm/original-project@1.2.3/",
      );
      await page.getByRole("link", { name: "Pinned licence", exact: true }).click();
      expect(fixture.open).toHaveBeenLastCalledWith(data.entries[13]!.licenseUrl);
      assertContained();
      await capture(`details-${mode}-${width}`);
      const content = container.querySelector<HTMLElement>(
        '[data-testid="directory-detail-content"]',
      )!;
      const sidebar = container.querySelector<HTMLElement>(
        '[data-testid="directory-detail-sidebar"]',
      )!;
      await expect
        .poll(() =>
          width >= 720
            ? sidebar.getBoundingClientRect().left >= content.getBoundingClientRect().right
            : sidebar.getBoundingClientRect().top >= content.getBoundingClientRect().bottom,
        )
        .toBe(true);
      await page.getByRole("tab", { name: "Source & licence", exact: true }).click();
      await expect.element(page.getByText("Install source", { exact: true })).toBeVisible();
      await expect
        .element(page.getByText("npm:original-project@1.2.3", { exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByText("MIT primary licence text was found", { exact: false }))
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Install", exact: true }))
        .toBeEnabled();
      assertContained();
      await capture(`source-${mode}-${width}`);
      await page.getByRole("tab", { name: "Details", exact: true }).click();
      await expect.element(page.getByText("Amble compatibility", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Back to plugins", exact: true }).click();
      await expect.element(search).toHaveValue("Original-author productivity");
      await expect.element(page.getByText("Page 2 of 3", { exact: true })).toBeVisible();
      await search.fill("no-such-plugin");
      await expect
        .element(
          page.getByText("No matching plugins. Try another name, author or category.", {
            exact: true,
          }),
        )
        .toBeVisible();
      await search.fill("themes");
      expect(container.querySelectorAll('[data-testid^="directory-entry-"]')).toHaveLength(2);
      expect(fixture.install).not.toHaveBeenCalled();
    });
  }
}

test("only explicit Install forwards the reviewed entry; runtime-ID collisions are not installed matches", async () => {
  props.installedIds = ["shared-runtime-id"];
  await render();
  await page.getByRole("button", { name: `Details for ${data.longName}`, exact: true }).click();
  expect(fixture.install).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Install", exact: true }).click();
  expect(fixture.install).toHaveBeenCalledExactlyOnceWith(data.entries[0]);
});

test("detail navigation retains install guards and fits a narrow desktop pane", async () => {
  props.canInstall = false;
  props.installUnavailableReason = "Enable plugins above before installing on this computer.";
  await render(1024);
  container.style.width = "480px";
  await page.getByRole("button", { name: `Details for ${data.longName}`, exact: true }).click();
  const content = page.getByTestId("directory-detail-content");
  const sidebar = page.getByTestId("directory-detail-sidebar");
  await expect
    .poll(
      async () =>
        (await sidebar.element()).getBoundingClientRect().top >=
        (await content.element()).getBoundingClientRect().bottom,
    )
    .toBe(true);
  const source = page.getByRole("tab", { name: "Source & licence", exact: true });
  await source.click();
  expect((await source.element()).getAttribute("aria-selected")).toBe("true");
  await expect.element(page.getByText(`Ref: ${"a".repeat(40)}`, { exact: true })).toBeVisible();
  await expect
    .element(page.getByText(props.installUnavailableReason, { exact: true }))
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Install", exact: true })).toBeDisabled();
  await act(async () => {
    const button = await page.getByRole("button", { name: "Install", exact: true }).element();
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await userEvent.keyboard("{Shift>}{Tab}{/Shift}{Enter}");
  await expect.element(page.getByText("Amble compatibility", { exact: true })).toBeVisible();
  assertContained();
  await capture("narrow-desktop-pane-dark");
  expect(fixture.install).not.toHaveBeenCalled();
});

test("generic errors and SDK conflicts are absent from public browsing and exact searches", async () => {
  await render(390);
  await expect.element(page.getByText("1–12 of 27 plugins", { exact: true })).toBeVisible();
  for (const index of [1, 27]) {
    await page
      .getByRole("textbox", { name: "Search community plugins" })
      .fill(`Original plugin ${String(index).padStart(2, "0")}`);
    await expect
      .element(
        page.getByText("No matching plugins. Try another name, author or category.", {
          exact: true,
        }),
      )
      .toBeVisible();
    expect(container.querySelectorAll('[data-testid^="directory-entry-"]')).toHaveLength(0);
    await expect
      .element(
        page.getByRole("button", {
          name: `Details for Original plugin ${String(index).padStart(2, "0")}`,
          exact: true,
        }),
      )
      .not.toBeInTheDocument();
  }
  expect(fixture.install).not.toHaveBeenCalled();
  assertContained();
  await capture("hidden-errors-dark-390");
});

for (const mode of ["light", "dark"]) {
  for (const width of [390, 1024]) {
    test(`corner status uses real hover focus and press with scoped evidence ${mode} ${width}`, async () => {
      fixture.mode = mode;
      await render(width);
      const search = page.getByRole("textbox", { name: "Search community plugins" });
      for (const [index, label, glyph, summary] of [
        [
          3,
          "Static check passed",
          "lucide-circle-(?:help|question-mark)",
          "Static check passed with Amble; runtime unverified.",
        ],
        [
          26,
          "Dependency setup needed",
          "lucide-triangle-alert",
          "Dependency setup needed before compatibility can be verified.",
        ],
        [
          2,
          "Runtime smoke check passed",
          "lucide-check",
          "Theme registration and cleanup checked with Amble.",
        ],
      ] as const) {
        await search.fill(`Original plugin ${String(index).padStart(2, "0")}`);
        const status = page.getByRole("button", {
          name: `Original plugin ${String(index).padStart(2, "0")}: ${label}`,
          exact: true,
        });
        await expect.element(status).toBeVisible();
        const element = await status.element();
        expect(element.querySelector("svg")?.getAttribute("class")).toMatch(new RegExp(glyph));
        expect(container.textContent).not.toContain(label);
        const before = element.getBoundingClientRect();
        if (width < 720) await status.click();
        else await status.hover();
        const tooltip = page.getByRole("tooltip");
        await expect.element(tooltip).toBeVisible();
        expect((await tooltip.element()).textContent).toBe(summary);
        const after = element.getBoundingClientRect();
        expect(after.width).toBe(before.width);
        expect(after.height).toBe(before.height);
        if (index !== 3)
          await capture(
            `tooltip-${index}-${mode}-${width}`,
            `directory-status-original-author/plugin-${index}`,
          );
        if (width >= 720) {
          await status.unhover();
          await search.click();
          await userEvent.keyboard("{Tab}{Tab}");
          expect(document.activeElement?.getAttribute("aria-label")).toBe(
            `Original plugin ${String(index).padStart(2, "0")}: ${label}`,
          );
          await expect.element(tooltip).toBeVisible();
        }
        await search.click();
        await expect.element(tooltip).not.toBeInTheDocument();
        expect(fixture.install).not.toHaveBeenCalled();
      }
    });
  }
}

test.each([
  [
    {
      canInstall: false,
      installUnavailableReason: "Plugin installation is unavailable on this platform.",
    },
    "Plugin installation is unavailable on this platform.",
  ],
  [{ busy: true }, "Wait for the current plugin operation to finish."],
  [
    { installedIds: ["original-author/plugin-0"] },
    "Already installed on the selected computer. Manage it in Installed plugins.",
  ],
] as const)("installation gate %j preserves browsing", async (gate, reason) => {
  props = { ...props, ...gate };
  await render(390);
  await page.getByRole("button", { name: `Details for ${data.longName}`, exact: true }).click();
  await expect.element(page.getByText(reason, { exact: true })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Install", exact: true })).toBeDisabled();
  expect(fixture.install).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Back to plugins", exact: true }).click();
  await expect
    .element(page.getByRole("textbox", { name: "Search community plugins" }))
    .toBeVisible();
});

test("static pass stays explicitly unverified and enlarged long details remain usable", async () => {
  fixture.scale = 1.4;
  await render(390);
  await page.getByRole("button", { name: "Details for Original plugin 03", exact: true }).click();
  await expect
    .element(
      page.getByRole("button", { name: "Original plugin 03: Static check passed", exact: true }),
    )
    .toBeVisible();
  await expect
    .element(
      page.getByText(
        "Static check passed with Amble foundation SDK 0.11.2; runtime unverified. Plugin workflows, external services and device behavior have not been exercised.",
        { exact: true },
      ),
    )
    .toBeVisible();
  assertContained();
  await capture("enlarged-details-dark-390");
  expect(fixture.install).not.toHaveBeenCalled();
});

test("classified validation holds show truthful labels and block installation", async () => {
  await render(390);
  await page.getByRole("textbox", { name: "Search community plugins" }).fill("themes");
  for (const [index, label] of [
    [26, "Dependency setup needed"],
    [28, "Source review needed"],
  ] as const) {
    await expect
      .element(
        page.getByRole("button", { name: `Original plugin ${index}: ${label}`, exact: true }),
      )
      .toBeVisible();
  }
  assertContained();
  await capture("classified-holds-dark-390");
  for (const [index, label, evidence] of [
    [26, "Dependency setup needed", "The validation environment lacked required dependencies."],
    [28, "Source review needed", "The artifact layout stopped the check before compilation."],
  ] as const) {
    await page
      .getByRole("button", { name: `Details for Original plugin ${index}`, exact: true })
      .click();
    await expect
      .element(
        page.getByRole("button", { name: `Original plugin ${index}: ${label}`, exact: true }),
      )
      .toBeVisible();
    await expect.element(page.getByText(evidence, { exact: false }).first()).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Install", exact: true })).toBeDisabled();
    expect(fixture.install).not.toHaveBeenCalled();
    assertContained();
    if (index === 28) await capture("source-review-dark-390");
    await page.getByRole("button", { name: "Back to plugins", exact: true }).click();
    await expect
      .element(page.getByRole("textbox", { name: "Search community plugins" }))
      .toHaveValue("themes");
  }
});
