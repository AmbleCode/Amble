import React, { act, createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { SemanticSearchPanel } from "./panel";
import type { SemanticSearchClient } from "./model";
import type { SemanticSearchResult } from "@getpaseo/protocol/semantic-search";
import { i18n } from "@/i18n/i18next";

const fixture = vi.hoisted(() => ({ theme: "light", width: 1280 }));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 700,
}));
// Real RN Web controls and shipped theme tokens; fixture host transport only.
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => (fixture.theme === "dark" ? darkTheme : lightTheme);
  return {
    StyleSheet: {
      ...NativeStyleSheet,
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: ReturnType<typeof current>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    withUnistyles: (
      Component: ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    useUnistyles: () => ({ theme: current(), rt: {} }),
  };
});
let root: Root | null = null;
let container: HTMLDivElement | null = null;
beforeAll(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});
const base: SemanticSearchResult = {
  status: "disabled",
  enabled: false,
  endpoint: "http://127.0.0.1:11434/v1/embeddings",
  model: "",
  indexedFiles: 0,
  chunks: 0,
  skipped: 0,
  limited: false,
};
const CAPTURES = "../../../../../../../output/kilo-next-20261024/semantic";
const passage = {
  path: "src/authorization/long-project-access-boundary/session-revocation.ts",
  revision: "fixture-revision-20261024",
  line: 24,
  endLine: 27,
  score: 0.934,
  text: "function revokeProjectAccess(deviceId) {\n  grants.remove(deviceId);\n  sessions.closeForDevice(deviceId);\n}",
};
function mount(client: SemanticSearchClient | null, onUse = vi.fn(async () => undefined)) {
  container = document.createElement("div");
  container.style.cssText = `max-width:680px;margin:0 auto;padding:16px;background:${fixture.theme === "dark" ? "#09090b" : "#ffffff"}`;
  document.body.style.background = fixture.theme === "dark" ? "#09090b" : "#ffffff";
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root!.render(
      <SemanticSearchPanel
        client={client}
        agentId="agent"
        workspaceId="workspace"
        cwd="checkout"
        active
        visible
        applying={false}
        onUse={onUse}
      />,
    ),
  );
  return onUse;
}
async function capture(name: string) {
  window.scrollTo(0, 0);
  // Vitest screenshots the tester iframe's body element. Enlarge that iframe
  // at the same CSS width so long panels are not clipped outside its viewport.
  const height = Math.ceil(
    Math.max(
      900,
      document.documentElement.scrollHeight,
      document.body.scrollHeight,
      container?.getBoundingClientRect().bottom ?? 0,
    ),
  );
  try {
    await page.viewport(fixture.width, height);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const frame = window.frameElement?.getBoundingClientRect();
    console.info(
      "semantic-capture",
      JSON.stringify({
        name,
        cssWidth: fixture.width,
        cssHeight: height,
        devicePixelRatio: window.devicePixelRatio,
        frameWidth: frame?.width,
        frameHeight: frame?.height,
      }),
    );
    await page.screenshot({ path: `${CAPTURES}/${name}.png` });
  } finally {
    await page.viewport(fixture.width, 900);
  }
}
for (const [theme, width] of [
  ["light", 1280],
  ["dark", 390],
  ["dark", 320],
] as const) {
  test(`explicit local setup, semantic selection and draft integration ${theme} ${width}`, async () => {
    fixture.theme = theme;
    fixture.width = width;
    await page.viewport(width, 900);
    let result = { ...base };
    const execute = vi.fn<SemanticSearchClient["executeSemanticSearch"]>(async ({ input }) => {
      if (input.action === "configure")
        result = { ...base, endpoint: input.endpoint, model: input.model };
      if (input.action === "index")
        result = { ...result, status: "ready", enabled: true, indexedFiles: 12, chunks: 28 };
      if (input.action === "search" && input.mode)
        return {
          ...result,
          results: [{ ...passage, match: "exact" }],
          retrieval: {
            mode: input.mode,
            strategy: "function-aware-lines",
            lexical: input.mode !== "semantic",
            semantic: input.mode !== "exact",
          },
        };
      if (input.action === "search" || input.action === "resolve")
        return { ...result, results: [passage] };
      return { ...result };
    });
    const onUse = mount({
      executeSemanticSearch: execute,
      supportsSemanticSearchHybrid: () => true,
    });
    await expect
      .element(page.getByText("Index status has not been checked.", { exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Enable and index project", exact: true }))
      .toBeDisabled();
    await page
      .getByRole("textbox", { name: "Installed embedding model", exact: true })
      .fill("embeddinggemma");
    await page.getByRole("button", { name: "Save local setup", exact: true }).click();
    expect(execute.mock.calls.map(([request]) => request.input.action)).toEqual(["configure"]);
    await expect
      .element(page.getByRole("button", { name: "Enable and index project", exact: true }))
      .toBeEnabled();
    await page.getByRole("button", { name: "Enable and index project", exact: true }).click();
    await expect
      .element(page.getByRole("button", { name: "Reindex changed files", exact: true }))
      .toBeEnabled();
    await expect.element(page.getByRole("button", { name: "Hybrid", exact: true })).toBeVisible();
    await page
      .getByRole("textbox", { name: "Search code or meaning", exact: true })
      .fill("What ends a paired computer's access?");
    await page.getByRole("button", { name: "Search project", exact: true }).click();
    expect(execute.mock.lastCall?.[0].input).toMatchObject({ action: "search", mode: "hybrid" });
    await expect
      .element(page.getByText("Identifier, path or text match", { exact: true }))
      .toBeVisible();
    await expect.element(page.getByText(`${passage.path}:24-27`, { exact: true })).toBeVisible();
    expect(onUse).not.toHaveBeenCalled();
    await page
      .getByRole("button", { name: `Select ${passage.path} lines 24-27`, exact: true })
      .click();
    const panel = page.getByTestId("semantic-search-panel").element();
    expect(panel.getBoundingClientRect().right).toBeLessThanOrEqual(width + 1);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
    await capture(`semantic-results-${theme}-${width}`);
    if (width === 320) {
      // Browser-fixture zoom exercises larger text and controls; it is not
      // physical-device accessibility acceptance.
      container!.style.cssText += ";box-sizing:border-box;width:80%;margin:0;zoom:1.25";
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
      await capture("semantic-results-dark-320-zoom125");
    }
    await page
      .getByRole("button", { name: "Add selected passages to request", exact: true })
      .click();
    expect(execute.mock.calls.map(([request]) => request.input.action)).toEqual([
      "configure",
      "index",
      "search",
      "resolve",
    ]);
    expect(onUse).toHaveBeenCalledWith({
      files: [],
      text: expect.stringContaining("read revision fixture-revision-20261024"),
    });
  });
}
test("unavailable host and explicit provider error are readable states", async () => {
  fixture.theme = "light";
  fixture.width = 390;
  await page.viewport(390, 900);
  mount(null);
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "Select a connected project conversation on a host that supports semantic search.",
    );
  await expect
    .element(page.getByRole("button", { name: "Check index status", exact: true }))
    .toBeDisabled();
  await capture("semantic-unavailable-light-390");
  act(() => root?.unmount());
  container?.remove();
  mount({
    executeSemanticSearch: async () => ({
      ...base,
      status: "error",
      code: "SEMANTIC_SEARCH_PROVIDER_UNAVAILABLE",
    }),
  });
  await page.getByRole("button", { name: "Check index status", exact: true }).click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("SEMANTIC_SEARCH_PROVIDER_UNAVAILABLE");
  await capture("semantic-error-light-390");
});
test("reopening can discover and cancel a host-owned active index without starting another", async () => {
  fixture.theme = "light";
  fixture.width = 1280;
  await page.viewport(1280, 900);
  const execute = vi.fn<SemanticSearchClient["executeSemanticSearch"]>(async ({ input }) =>
    input.action === "status"
      ? { ...base, model: "local-model", status: "indexing" }
      : { ...base, model: "local-model" },
  );
  mount({ executeSemanticSearch: execute });
  await page.getByRole("button", { name: "Check index status", exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "Enable and index project", exact: true }))
    .toBeDisabled();
  await page.getByRole("button", { name: "Cancel search or indexing", exact: true }).click();
  expect(execute.mock.calls.map(([request]) => request.input.action)).toEqual(["status", "cancel"]);
  await expect
    .element(page.getByRole("button", { name: "Enable and index project", exact: true }))
    .toBeEnabled();
});

test("exact mode is explicit, model failure never falls back, and old hosts retain semantic-only controls", async () => {
  fixture.theme = "light";
  fixture.width = 390;
  await page.viewport(390, 900);
  const execute = vi.fn<SemanticSearchClient["executeSemanticSearch"]>(async ({ input }) => {
    const ready = {
      ...base,
      model: "fixture",
      status: "ready" as const,
      enabled: true,
      indexedFiles: 1,
      chunks: 1,
    };
    if (input.action !== "search") return ready;
    if (input.mode === "exact")
      return {
        ...ready,
        results: [{ ...passage, match: "exact" }],
        retrieval: {
          mode: "exact",
          strategy: "function-aware-lines",
          lexical: true,
          semantic: false,
        },
      };
    return { ...ready, status: "error", code: "SEMANTIC_SEARCH_PROVIDER_UNAVAILABLE" };
  });
  mount({ executeSemanticSearch: execute, supportsSemanticSearchHybrid: () => true });
  await page.getByRole("button", { name: "Check index status", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Search code or meaning", exact: true })
    .fill("revokeProjectAccess");
  await page.getByRole("button", { name: "Search project", exact: true }).click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("SEMANTIC_SEARCH_PROVIDER_UNAVAILABLE");
  expect(execute.mock.calls.map(([request]) => request.input.action)).toEqual(["status", "search"]);
  await capture("semantic-hybrid-error-light-390");
  await page.getByRole("button", { name: "Exact text", exact: true }).click();
  await expect
    .element(page.getByRole("textbox", { name: "Search identifiers, paths or text", exact: true }))
    .toHaveValue("revokeProjectAccess");
  await page.getByRole("button", { name: "Search project", exact: true }).click();
  expect(execute.mock.lastCall?.[0].input).toMatchObject({
    action: "search",
    mode: "exact",
    query: "revokeProjectAccess",
  });
  await expect.element(page.getByText(`${passage.path}:24-27`, { exact: true })).toBeVisible();
  await capture("semantic-exact-light-390");
  act(() => root?.unmount());
  container?.remove();
  mount({ executeSemanticSearch: execute });
  await expect
    .element(page.getByRole("button", { name: "Hybrid", exact: true }))
    .not.toBeInTheDocument();
  await page.getByRole("button", { name: "Check index status", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Search by meaning", exact: true })
    .fill("old host meaning query");
  await page.getByRole("button", { name: "Search project", exact: true }).click();
  expect(execute.mock.lastCall?.[0].input).not.toHaveProperty("mode");
});
