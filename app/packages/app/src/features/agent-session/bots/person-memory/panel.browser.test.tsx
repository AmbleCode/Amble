/* eslint-disable react-perf/jsx-no-new-object-as-prop -- Synthetic fixtures mount the page with a fresh port per test. */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { BotKnowledgeResult } from "@getpaseo/protocol/bot-knowledge";
import { BotsMemoriesPage } from "../utility-pages/memories-page";
import { emptyDotsData, readDotsData } from "../model";
import { BotsPersonFacts, type BotsPersonFactsPort } from "./panel";

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../../test-stubs/host-runtime")),
  useHosts: () => [],
}));
vi.mock("@/features/knowledge-and-memory/agent-memory", () => ({
  AgentMemoryControls: () => null,
}));

const appearance = vi.hoisted(() => ({ mode: "light" }));
vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    (typeof values?.defaultValue === "string" ? values.defaultValue : key).replace(
      /\{\{(\w+)\}\}/g,
      (_match, name: string) => String(values?.[name] ?? name),
    );
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("react-native-svg", async () => {
  const react = await import("react");
  const entries = ["Svg", "Path", "Circle", "G", "Line", "Rect", "Polyline", "Polygon"].map(
    (name) => {
      const tag = name.toLowerCase();
      const Component = ({
        children,
        testID,
        ...props
      }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
        react.createElement(tag, { ...props, "data-testid": testID }, children);
      return [name, Component];
    },
  );
  const components = { ...Object.fromEntries(entries), SvgXml: () => null };
  return {
    ...(await import("../../../../../test-stubs/react-native-svg-elements")),
    ...components,
    default: components.Svg,
  };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: Palette, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Palette, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});
vi.mock("../mascot", () => ({ DotMascot: () => <span /> }));

type Fact = Extract<BotKnowledgeResult, { type: "person-facts" }>["facts"][number];
const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (mounted.length) await mounted.pop()!();
  vi.unstubAllGlobals();
});
const LONG =
  "The quarterly pipeline report lives in the shared sales workbook, tab Q4 Pipeline, and every figure in it is stored in thousands of euros, not units. " +
  "Never round the weekly totals before they are summed, and always keep the long customer names unabbreviated so they match the CRM export exactly. ".repeat(
    4,
  );

/** A host double with the real contract: revisions, the 40 limit and Owner-only answers. */
function host(initial: Fact[] = [], behavior: { deny?: boolean; fail?: boolean } = {}) {
  let facts = [...initial];
  let counter = 0;
  const requests: unknown[] = [];
  const list = (): BotKnowledgeResult => ({ type: "person-facts", facts, limit: 40 });
  const port: BotsPersonFactsPort = {
    supported: () => true,
    request: async (_serverId, request) => {
      requests.push(request);
      if (behavior.deny) throw new Error("BOT_KNOWLEDGE_DENIED");
      if (behavior.fail) throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
      if (request.action === "person_save") {
        const previous = facts.find((row) => row.id === request.factId);
        const row: Fact = {
          id: request.factId,
          text: request.text,
          enabled: request.enabled,
          revision: `r${++counter}`,
          source: "owner",
        };
        facts = previous
          ? facts.map((entry) => (entry.id === row.id ? row : entry))
          : [...facts, row];
      } else if (request.action === "person_delete")
        facts = facts.filter((row) => row.id !== request.factId);
      return list();
    },
  };
  return { port, requests };
}
const row = (id: string, text: string, enabled = true): Fact => ({
  id,
  text,
  enabled,
  revision: "r0",
  source: "owner",
});

async function mount(width: number, node: React.ReactNode) {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;display:flex;flex-direction:column;overflow:auto";
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(node));
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
}
const noOverflow = (container: HTMLElement) =>
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
const text = (container: HTMLElement) => container.textContent ?? "";
const facts = (port: BotsPersonFactsPort, extra: Partial<{ name: string | null }> = {}) => (
  <BotsPersonFacts serverId="s" computerName={extra.name ?? null} port={port} active />
);
async function shot(name: string, width: number) {
  const dir = import.meta.env.VITE_AMBLE_PANE_SHOTS as string | undefined;
  if (!dir) return;
  await page.viewport(width, 900);
  await page.screenshot({ path: `${dir}/${name}.png` });
}

const noop = () => undefined;
const loadOne = async () => [
  {
    id: "m1",
    title: "Report style",
    text: "Use short bullet lists.",
    revision: 1,
    enabled: true,
    deleted: false,
    updatedAt: 1,
    origin: {
      agentId: "agent-a",
      dotId: "a",
      bindingRevision: 1,
      pageBindingRevision: 1,
      enrollmentId: "e",
      createdAt: 1,
      method: "agent-reported" as const,
    },
  },
];
const WIDTHS = [1440, 390] as const;

test.each(WIDTHS)("empty list shows its own state and Remember a fact at %ipx", async (width) => {
  const container = await mount(width, facts(host().port));
  await expect.element(page.getByTestId("person-facts-note")).toBeVisible();
  expect(text(container)).toContain("No shared facts yet. Add one with Remember a fact.");
  await expect.element(page.getByRole("button", { name: "Remember a fact" })).toBeEnabled();
  noOverflow(container);
  await shot(`person-facts-empty-${width}`, width);
});

test.each(WIDTHS)("add, edit, pause and forget a fact at %ipx", async (width) => {
  const h = host();
  const container = await mount(width, facts(h.port));
  await expect.element(page.getByTestId("person-facts-note")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Remember a fact" }));
  await expect.element(page.getByTestId("person-fact-editor")).toBeVisible();
  // Save is refused for an empty fact.
  await expect.element(page.getByTestId("person-fact-save")).toBeDisabled();
  await userEvent.fill(page.getByTestId("person-fact-input"), "Our sales sheet is Q4 Pipeline.");
  await userEvent.click(page.getByTestId("person-fact-save"));
  await expect.element(page.getByText("Our sales sheet is Q4 Pipeline.")).toBeVisible();
  expect(text(container)).toContain("Added by you · Shared");
  expect(text(container)).toContain("1 of 40 facts");
  // Edit it.
  await userEvent.click(page.getByRole("button", { name: "Edit" }));
  await userEvent.fill(page.getByTestId("person-fact-input"), "Sales sheet: Q1 Pipeline.");
  await userEvent.click(page.getByTestId("person-fact-save"));
  await expect.element(page.getByText("Sales sheet: Q1 Pipeline.")).toBeVisible();
  const saved = h.requests.filter((r) => (r as { action: string }).action === "person_save");
  expect((saved[1] as { expectedRevision: string | null }).expectedRevision).toBe("r1");
  // Pause it: Bots stop getting it.
  await userEvent.click(page.getByRole("switch", { name: /Use this fact/ }));
  await expect.element(page.getByText(/Added by you · Paused/)).toBeVisible();
  noOverflow(container);
  await shot(`person-facts-list-${width}`, width);
  // Forget it.
  await userEvent.click(page.getByRole("button", { name: "Forget" }));
  await expect.element(page.getByTestId("person-facts-note")).toBeVisible();
  expect(text(container)).toContain("No shared facts yet.");
});

test("on a phone Remember a fact sits under the facts, whole and inside the screen", async () => {
  const container = await mount(320, facts(host([row("a", "Short.")]).port));
  await expect.element(page.getByTestId("person-fact-a")).toBeVisible();
  const add = page.getByTestId("person-fact-add").element().getBoundingClientRect();
  const card = page.getByTestId("person-fact-a").element().getBoundingClientRect();
  expect(add.top).toBeGreaterThanOrEqual(card.bottom);
  expect(add.right).toBeLessThanOrEqual(320);
  noOverflow(container);
});

test.each(WIDTHS)("long facts wrap inside the card at %ipx", async (width) => {
  const container = await mount(
    width,
    facts(host([row("a", LONG), row("b", "Short."), row("c", "X".repeat(300))]).port),
  );
  await expect.element(page.getByTestId("person-fact-b")).toBeVisible();
  noOverflow(container);
  const card = container.querySelector('[data-testid="person-fact-a"]') as HTMLElement;
  expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
  await expect.element(page.getByRole("button", { name: "Edit" }).first()).toBeVisible();
  await shot(`person-facts-long-${width}`, width);
});

test.each(WIDTHS)(
  "offline and older computers get the unavailable state at %ipx",
  async (width) => {
    const request = vi.fn();
    const container = await mount(
      width,
      facts({ supported: () => false, request } as unknown as BotsPersonFactsPort),
    );
    expect(text(container)).toContain("Shared facts are unavailable until this computer");
    expect(container.querySelector('[data-testid="person-fact-add"]')).toBeNull();
    expect(request).not.toHaveBeenCalled();
    noOverflow(container);
  },
);

test.each(WIDTHS)("a refused read shows denied and no way to add at %ipx", async (width) => {
  const container = await mount(width, facts(host([], { deny: true }).port));
  await expect.element(page.getByTestId("person-facts-note")).toBeVisible();
  expect(text(container)).toContain(
    "Only the owner of this computer can see or change shared facts.",
  );
  await expect.element(page.getByRole("button", { name: "Remember a fact" })).toBeDisabled();
  expect(container.querySelector('[data-testid^="person-fact-use-"]')).toBeNull();
  noOverflow(container);
  await shot(`person-facts-denied-${width}`, width);
});

test.each(WIDTHS)("a failed read is an error with Try again at %ipx", async (width) => {
  const container = await mount(width, facts(host([], { fail: true }).port));
  // The first read failing is its own state, not an empty list, and offers a retry.
  await expect.element(page.getByTestId("person-facts-note")).toBeVisible();
  expect(text(container)).toContain("Couldn't load shared facts.");
  expect(text(container)).not.toContain("No shared facts yet.");
  await expect.element(page.getByRole("button", { name: "Try again" })).toBeVisible();
  noOverflow(container);
});

test("a refused write keeps the list and says why", async () => {
  const h = host([row("a", "Keep me.")]);
  const original = h.port.request;
  let refuse = false;
  h.port.request = async (serverId, request) => {
    if (refuse && request.action === "person_save") throw new Error("BOT_KNOWLEDGE_LIMIT");
    return original(serverId, request);
  };
  const container = await mount(390, facts(h.port));
  await expect.element(page.getByText("Keep me.")).toBeVisible();
  refuse = true;
  await userEvent.click(page.getByRole("button", { name: "Remember a fact" }));
  await userEvent.fill(page.getByTestId("person-fact-input"), "One more");
  await userEvent.click(page.getByTestId("person-fact-save"));
  await expect.element(page.getByTestId("person-facts-failure")).toBeVisible();
  expect(text(container)).toContain("You can keep up to 40 shared facts.");
  expect(text(container)).toContain("Keep me.");
  noOverflow(container);
});

test.each(WIDTHS)(
  "the Memory page lists shared facts above Bot-only memories at %ipx",
  async (width) => {
    const data = readDotsData({
      ...emptyDotsData(),
      dots: [{ id: "a", name: "Researcher", instructions: "", spaceId: null }],
      chats: [
        {
          draftId: "d1",
          dotId: "a",
          serverId: "s",
          agentId: "agent-a",
          workspaceId: "w",
          pageId: null,
          title: "Chat",
          createdAt: 1,
        },
      ],
    });
    const h = host([row("a", "Prefers metric units.")]);
    const container = await mount(
      width,
      <BotsMemoriesPage
        data={data}
        active
        restoreBot={noop}
        openMemories={noop}
        personFacts={h.port}
        loadMemories={loadOne}
      />,
    );
    await expect.element(page.getByText("Prefers metric units.")).toBeVisible();
    await expect.element(page.getByText("Use short bullet lists.")).toBeVisible();
    expect(text(container)).toContain("Shared with all your Bots");
    expect(text(container)).toContain("This Bot only · Picked up by the Bot");
    noOverflow(container);
    await shot(`memories-page-${width}`, width);
  },
);
