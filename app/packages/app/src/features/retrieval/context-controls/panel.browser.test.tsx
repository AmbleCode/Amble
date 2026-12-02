import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";

const fixture = vi.hoisted(() => ({ mode: "dark" }));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => window.innerWidth < 720 }));
vi.mock("react-i18next", async () => {
  const { contextControlsResources } = await import("@/i18n/resources/context-controls");
  const resources = {
    contextControls: contextControlsResources.en,
    contextWindow: {
      title: "Context window",
      noData: "No context data",
      used: "{{percentage}}% used",
      tokens: "{{used}} / {{max}} tokens",
      sessionCost: "Session cost {{cost}}",
    },
  };
  return {
    useTranslation: () => ({
      t: (key: string, values?: Record<string, string | number>) => {
        const copy = key
          .split(".")
          .reduce<unknown>(
            (value, part) =>
              value && typeof value === "object"
                ? (value as Record<string, unknown>)[part]
                : undefined,
            resources,
          );
        return String(copy ?? key).replace(
          /\{\{(\w+)\}\}/g,
          (_match, name: string) => `${values?.[name] ?? ""}`,
        );
      },
    }),
  };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  return {
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});
vi.mock("@/usage", () => ({ AgentUsage: () => null }));
vi.mock("@/features/agent-session/task-usage", () => ({ TaskLimits: () => null }));
import { ContextWindowDetails } from "@/components/context-window-details";
import { ContextControlsPanel } from "./panel";

const context = { percentage: 56, usedTokens: 56_000, maxTokens: 1_000_000 };
const availableActions = { compact: null };
const unavailableActions = { compact: "compactUnavailable" } as const;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  host.dataset.testid = "context-window-fixture";
  document.body.append(host);
  root = createRoot(host);
});

function details(controls?: React.ReactNode) {
  return (
    <ContextWindowDetails
      serverId="host"
      agentId="agent"
      context={context}
      sessionCost={null}
      sessionMetrics={[]}
      showTitle
      refreshable={false}
      contextControls={controls}
    />
  );
}

async function capture(name: string) {
  const width = window.innerWidth;
  await page.viewport(width, Math.max(900, host.scrollHeight + 32));
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  await page.getByTestId("context-window-fixture").screenshot({
    path: `../../../../../../../output/context-panel-20261127/${name}.png`,
  });
  await page.viewport(width, 900);
}
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it.each([
  { width: 320, theme: "dark" },
  { width: 320, theme: "light" },
  { width: 1280, theme: "dark" },
  { width: 1280, theme: "light" },
])("shows only Compact now beside the unchanged meter at $width", async ({ width, theme }) => {
  fixture.mode = theme;
  await page.viewport(width, 900);
  host.style.width = `${Math.min(width - 32, 300)}px`;
  host.style.padding = "16px";
  host.style.boxSizing = "border-box";
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  host.style.backgroundColor = (theme === "dark" ? darkTheme : lightTheme).colors.surface2;
  const compact = vi.fn();
  await act(async () =>
    root.render(
      details(
        <ContextControlsPanel
          pending={false}
          availability={availableActions}
          onCompact={compact}
        />,
      ),
    ),
  );
  expect(host.querySelector('[data-testid="context-window-summary"]')).not.toBeNull();
  expect(host.textContent).toContain("56% used");
  expect(host.textContent).toContain("56k / 1m tokens");
  expect(host.textContent).not.toContain("Manage context");
  expect(host.textContent).not.toContain("Start fresh");
  expect(host.textContent).not.toContain("Fork with context");
  expect(host.textContent).not.toContain("Handoff");
  expect(host.textContent).not.toContain("What is protected?");
  expect(host.querySelector('[data-testid="context-controls-fork"]')).toBeNull();
  expect(host.querySelector('[data-testid="checkpoint-coverage-toggle"]')).toBeNull();
  await expect.element(page.getByTestId("context-controls-compact")).toBeVisible();
  expect(compact).not.toHaveBeenCalled();
  await capture(`compact-only-${width}-${theme}`);
  await page.getByTestId("context-controls-compact").click();
  expect(compact).toHaveBeenCalledTimes(1);
  expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth);
});

it("keeps the button disabled with one short reason when compaction is unavailable", async () => {
  await act(async () =>
    root.render(
      details(
        <ContextControlsPanel
          pending={false}
          availability={unavailableActions}
          onCompact={vi.fn()}
        />,
      ),
    ),
  );
  expect(host.textContent).toContain("has not reported a native compact command");
  expect(
    host.querySelector('[data-testid="context-controls-compact"]')?.getAttribute("aria-disabled"),
  ).toBe("true");
});

it("disables the button while a compaction is pending", async () => {
  await act(async () =>
    root.render(
      details(<ContextControlsPanel pending availability={availableActions} onCompact={vi.fn()} />),
    ),
  );
  expect(
    host.querySelector('[data-testid="context-controls-compact"]')?.getAttribute("aria-disabled"),
  ).toBe("true");
});

it("shows no context actions without permissions and no Inspect Context button", async () => {
  await act(async () => root.render(details()));
  expect(page.getByRole("button", { name: "Inspect Context" }).elements()).toHaveLength(0);
  expect(host.querySelector('[data-testid="context-controls"]')).toBeNull();
  expect(host.querySelector('[data-testid="context-inspector"]')).toBeNull();
});
