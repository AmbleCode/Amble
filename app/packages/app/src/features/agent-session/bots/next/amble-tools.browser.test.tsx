// Amble's own tools in the new layout: Scheduled & activity, Memories & research, a live call and
// the way to Bots settings, opened from one button. Each page is the one the current layout shows,
// so only where they open from, what they are given and that nothing else is sent is proved here.
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { emptyDotsData, type DotsData } from "../model";
import { AmbleTools, ambleToolRows, type AmbleToolRequest } from "./amble-tools";

const seen = vi.hoisted(() => ({
  selected: null as null | { space?: string | null; page?: string | null },
  utility: null as null | {
    kind: string;
    loadSchedules?: unknown;
    loadMemories?: unknown;
    personFacts?: unknown;
    openBot(id: string): void;
    openMemories(id: string): void;
    back(): void;
  },
  restored: [] as string[],
}));

vi.mock("react-i18next", () => {
  const translation = {
    t: (key: string, values?: Record<string, unknown>) =>
      key.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(values?.[name] ?? "")),
  };
  return {
    useTranslation: () => translation,
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});
vi.mock("./spaces-place", () => ({
  SpacesPlace: () => React.createElement("div", { "data-testid": "fake-spaces-place" }),
}));
vi.mock("./backups-place", () => ({
  BackupsPlace: () => React.createElement("div", { "data-testid": "fake-backups-place" }),
}));
vi.mock("./projects-place", () => ({
  ProjectsPlace: () => React.createElement("div", { "data-testid": "fake-projects-place" }),
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveTextInput: () => null,
  AdaptiveModalSheet: (props: {
    header: { title: string };
    testID?: string;
    onClose(): void;
    children: React.ReactNode;
  }) =>
    React.createElement(
      "div",
      { "data-testid": props.testID },
      React.createElement("h2", null, props.header.title),
      React.createElement(
        "button",
        { type: "button", "data-testid": `${props.testID}-close`, onClick: props.onClose },
        "Close",
      ),
      props.children,
    ),
}));
vi.mock("../utility-pages", () => ({
  BotsUtilityPage: (props: NonNullable<typeof seen.utility>) => {
    seen.utility = props;
    return React.createElement("div", { "data-testid": `fake-utility-${props.kind}` });
  },
}));
vi.mock("../call-panel", () => ({
  BotsCallPanel: (props: { dot: { name: string } | null }) =>
    React.createElement("div", { "data-testid": "fake-call-panel" }, props.dot?.name ?? ""),
}));
vi.mock("../utility-pages/ports", () => ({
  loadBotsSchedules: async () => null,
  loadBotsMemories: async () => null,
  PERSON_FACTS_PORT: { supported: () => false, request: async () => null },
}));
vi.mock("../device-store", () => ({
  dotsRepository: {
    change: (update: (data: DotsData) => DotsData) => {
      // A device that holds the Space "notes" with its page "plan".
      const next = update({
        ...emptyDotsData(),
        spaces: [{ id: "notes" }],
        pages: [{ id: "plan", spaceId: "notes" }],
      } as unknown as DotsData);
      seen.selected = { space: next.selectedSpaceId, page: next.selectedPageId };
      seen.restored.push("changed");
      return true;
    },
  },
}));
vi.mock("../actions", () => ({ restoreDot: (data: DotsData) => data }));

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  seen.utility = null;
  seen.restored.length = 0;
  seen.selected = null;
});

function dataWith(): DotsData {
  const base = emptyDotsData();
  return {
    ...base,
    dots: [{ ...base.dots[0], id: "writer", name: "Writer" } as DotsData["dots"][number]],
    spaces: [{ id: "notes" } as DotsData["spaces"][number]],
    pages: [{ id: "plan", spaceId: "notes" } as DotsData["pages"][number]],
  };
}

async function mount(botId: string | null, request?: AmbleToolRequest) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const calls = {
    showBot: vi.fn(),
    showMemory: vi.fn(),
    showBotsSettings: vi.fn(),
    openInCurrent: vi.fn(),
    openRoom: vi.fn(),
    hosts: [],
    openChat: vi.fn(),
    notify: vi.fn(),
    showBotPanel: vi.fn(),
    showRoutines: vi.fn(),
  };
  await act(async () =>
    root.render(<AmbleTools data={dataWith()} botId={botId} request={request} {...calls} />),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return calls;
}

describe("Amble's tools in the new layout", () => {
  it("lists the call only while a Bot is in view", () => {
    expect(ambleToolRows(true)).toEqual([
      "activity",
      "memories",
      "projects",
      "spaces",
      "call",
      "backups",
      "settings",
      "current",
    ]);
    expect(ambleToolRows(false)).toEqual([
      "activity",
      "memories",
      "projects",
      "spaces",
      "backups",
      "settings",
      "current",
    ]);
  });

  it("opens Scheduled & activity and Memories & research on the shared reads", async () => {
    const calls = await mount("writer");
    await page.getByTestId("bots-next-open-amble-tools").click();
    await page.getByTestId("bots-next-amble-tool-activity").click();
    await expect
      .poll(() => document.querySelector('[data-testid="fake-utility-activity"]'))
      .not.toBeNull();
    expect(seen.utility?.loadSchedules).toBeTypeOf("function");
    // A row in the page opens that Bot's chat and closes the page.
    await act(async () => seen.utility?.openBot("writer"));
    expect(calls.showBot).toHaveBeenCalledWith("writer");
    expect(document.querySelector('[data-testid="fake-utility-activity"]')).toBeNull();

    await page.getByTestId("bots-next-open-amble-tools").click();
    await page.getByTestId("bots-next-amble-tool-memories").click();
    await expect
      .poll(() => document.querySelector('[data-testid="fake-utility-memories"]'))
      .not.toBeNull();
    expect(seen.utility?.loadMemories).toBeTypeOf("function");
    expect(seen.utility?.personFacts).toBeTruthy();
    await act(async () => seen.utility?.openMemories("writer"));
    expect(calls.showMemory).toHaveBeenCalledWith("writer");
    expect(calls.showBotsSettings).not.toHaveBeenCalled();
  });

  it("calls the Bot in view, and offers no call without one", async () => {
    await mount("writer");
    await page.getByTestId("bots-next-open-amble-tools").click();
    await page.getByTestId("bots-next-amble-tool-call").click();
    await expect.element(page.getByTestId("fake-call-panel")).toBeVisible();
    expect(document.querySelector('[data-testid="fake-call-panel"]')?.textContent).toBe("Writer");
    await cleanup?.();
    cleanup = null;
    await mount(null);
    await page.getByTestId("bots-next-open-amble-tools").click();
    expect(document.querySelector('[data-testid="bots-next-amble-tool-call"]')).toBeNull();
  });

  it("opens Spaces in place, and not in the current layout", async () => {
    const calls = await mount("writer");
    await page.getByTestId("bots-next-open-amble-tools").click();
    await page.getByTestId("bots-next-amble-tool-spaces").click();
    await expect.element(page.getByTestId("fake-spaces-place")).toBeInTheDocument();
    expect(calls.openInCurrent).not.toHaveBeenCalled();
  });

  it("opens a Space and page a link names in the Spaces place, selecting them first", async () => {
    await mount("writer", { tool: "spaces", spaceId: "notes", pageId: "plan", key: 1 });
    await expect.element(page.getByTestId("fake-spaces-place")).toBeInTheDocument();
    expect(seen.selected).toEqual({ space: "notes", page: "plan" });
  });

  it("opens no place for a Space link this device does not hold", async () => {
    await mount("writer", { tool: "spaces", spaceId: "gone", key: 1 });
    expect(document.querySelector('[data-testid="fake-spaces-place"]')).toBeNull();
    expect(seen.selected).toBeNull();
  });

  it("opens the project a heading names in the Projects place", async () => {
    await mount("writer", { tool: "projects", projectId: "launch", key: 1 });
    await expect.element(page.getByTestId("fake-projects-place")).toBeInTheDocument();
  });

  it("opens Backups, connections and advanced in place, and not in the current layout", async () => {
    const calls = await mount("writer");
    await page.getByTestId("bots-next-open-amble-tools").click();
    await page.getByTestId("bots-next-amble-tool-backups").click();
    await expect.element(page.getByTestId("fake-backups-place")).toBeInTheDocument();
    expect(calls.openInCurrent).not.toHaveBeenCalled();
  });

  it("opens Projects in place, and not in the current layout", async () => {
    const calls = await mount("writer");
    await page.getByTestId("bots-next-open-amble-tools").click();
    await page.getByTestId("bots-next-amble-tool-projects").click();
    await expect.element(page.getByTestId("fake-projects-place")).toBeInTheDocument();
    expect(calls.openInCurrent).not.toHaveBeenCalled();
  });

  it("sends Bots settings to the computer's Bots page and the rest to the current layout", async () => {
    const calls = await mount("writer");
    await page.getByTestId("bots-next-open-amble-tools").click();
    await page.getByTestId("bots-next-amble-tool-settings").click();
    expect(calls.showBotsSettings).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-testid="bots-next-amble-tools"]')).toBeNull();
    await page.getByTestId("bots-next-open-amble-tools").click();
    await page.getByTestId("bots-next-amble-tool-current").click();
    expect(calls.openInCurrent).toHaveBeenCalledTimes(1);
  });
});
