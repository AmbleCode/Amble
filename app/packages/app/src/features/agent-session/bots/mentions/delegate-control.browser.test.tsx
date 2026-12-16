import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { emptyDotsData, type DotsData } from "../model";
import type { TagTarget } from "./tags";
import { DelegateControl } from "./delegate-control";
import { openDelegatePicker } from "./delegate-store";
import { clearDelegateTarget, readDelegateTarget } from "./delegate-store";

const state = vi.hoisted(() => ({
  data: null as DotsData | null,
  targets: [] as TagTarget[],
}));
vi.mock("../device-store", () => ({
  dotsRepository: {
    subscribe: () => () => undefined,
    getSnapshot: () => ({ ready: true, status: "saved", code: null, data: state.data }),
  },
}));
// Who may be tagged is `tagTargets`' own unit-tested job; here the list is given.
vi.mock("./composer-tags", () => ({ useTagTargets: () => state.targets }));
// The sheet primitives have their own tests; here the body is all that matters.
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    visible,
    header,
    children,
  }: {
    visible: boolean;
    header?: { title?: string; subtitle?: string };
    children: React.ReactNode;
  }) =>
    visible ? (
      <div>
        {header?.title ? <p>{header.title}</p> : null}
        {header?.subtitle ? <p>{header.subtitle}</p> : null}
        {children}
      </div>
    ) : null,
  AdaptiveTextInput: () => null,
}));
vi.mock("../mascot", () => ({
  DotMascot: ({ identity }: { identity: string }) => <span>{identity}</span>,
}));
vi.mock("react-i18next", async () => {
  const { botsReviewDelegateResources } = await import("@/i18n/resources/bots-review-delegate");
  const defaults: Record<string, string> = botsReviewDelegateResources.en;
  return {
    useTranslation: () => ({
      t: (key: string, values: Record<string, string> = {}) => {
        const leaf = key.slice(key.lastIndexOf(".") + 1);
        const text = defaults[leaf] ?? key;
        return Object.entries(values).reduce(
          (shown, [name, value]) =>
            name === "defaultValue" ? shown : shown.replaceAll(`{{${name}}}`, String(value)),
          text,
        );
      },
    }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});

const source = { serverId: "host", agentId: "draft-writer" };
const targets: TagTarget[] = [
  {
    key: "bot:researcher",
    name: "Researcher",
    kind: "bot",
    botId: "researcher",
    serverId: "host",
    agentId: "agent-researcher",
  },
  {
    key: "bot:builder",
    name: "Builder",
    kind: "bot",
    botId: "builder",
    serverId: null,
    agentId: null,
  },
  { key: "worker:1", name: "Worker", kind: "worker", serverId: "host", agentId: "1" },
];

let root: ReturnType<typeof createRoot> | null = null;
afterEach(async () => {
  clearDelegateTarget(source);
  if (root) await act(async () => root!.unmount());
  root = null;
  document.body.innerHTML = "";
});

async function render() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  state.targets = targets;
  state.data = {
    ...emptyDotsData(),
    dots: [
      {
        id: "writer",
        name: "Writer",
        instructions: "",
        composerDraftId: "draft-writer",
        handoffNote: "This chat's own Bot",
        spaceId: null,
      },
      {
        id: "researcher",
        name: "Researcher",
        instructions: "",
        spaceId: null,
        handoffNote: "Long reading, source checks",
      },
      { id: "builder", name: "Builder", instructions: "", spaceId: null },
    ],
  };
  const container = document.createElement("div");
  document.body.append(container);
  const mounted = createRoot(container);
  await act(async () =>
    mounted.render(<DelegateControl serverId={source.serverId} agentId={source.agentId} enabled />),
  );
  root = mounted;
  return container;
}

test("the message box offers the other Bots, with what to hand each one", async () => {
  await render();
  expect(document.body.textContent).not.toContain("Delegate to…");
  await act(async () => void openDelegatePicker(source));
  expect(document.body.textContent).toContain("Hand this chat to a Bot");
  expect(document.body.textContent).toContain("Researcher");
  expect(document.body.textContent).toContain("Long reading, source checks");
  // A Bot with no note says so; workers are not offered.
  expect(document.body.textContent).toContain("No hand-off note yet.");
  expect(document.body.textContent).not.toContain("Worker");
});

test("choosing a Bot is the target the composer will hand to, and it can be removed", async () => {
  await render();
  await act(async () => void openDelegatePicker(source));
  await act(async () => page.getByTestId("composer-delegate-target-researcher").click());
  expect(readDelegateTarget(source)).toMatchObject({
    name: "Researcher",
    serverId: "host",
    agentId: "agent-researcher",
  });
  expect(document.body.textContent).toContain("To Researcher");
  await act(async () => page.getByTestId("composer-delegate-clear").click());
  expect(readDelegateTarget(source)).toBeNull();
  expect(document.body.textContent).not.toContain("To Researcher");
});
