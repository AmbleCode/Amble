// Screenshots for the hand-off target and the proposal review card, for the evidence folder.
// Desktop and 390 px, light and dark, through the real theme and the real strings.
import React, { act, useState } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { emptyDotsData, type DotChat, type DotsData } from "./model";
import { DelegateControl } from "./mentions/delegate-control";
import { openDelegatePicker } from "./mentions/delegate-store";
import { clearDelegateTarget } from "./mentions/delegate-store";
import { BotsProposalCard } from "./timeline/proposal-card";

// Inside the project so the browser may write it; the run copies these to the evidence folder.
const OUT = ".vitest-screenshots/bots-review-delegate";
const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));
const state = vi.hoisted(() => ({ data: null as DotsData | null }));

vi.mock("./device-store", () => ({
  dotsRepository: {
    subscribe: () => () => undefined,
    getSnapshot: () => ({ ready: true, status: "saved", code: null, data: state.data }),
  },
}));
vi.mock("./mentions/composer-tags", () => ({
  useTagTargets: () => [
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
  ],
  // The receipts are another card with their own test; keep their surface quiet here.
  useTagReceipts: () => undefined,
  dismissTagReceipt: () => undefined,
  readTagTargets: () => [],
  useComposerTags: () => ({ intercept: () => false }),
}));
vi.mock("./host-capabilities", () => ({
  supportsBotsRuntime: () => false,
  supportsBotsConnections: () => false,
  requestBotsConnections: () => null,
  requestBotRunSchedule: () => null,
  supportsBotsKnowledge: () => true,
  requestBotsKnowledge: async () => ({ type: "snapshot", snapshot: null }),
}));
vi.mock("expo-router", () => ({ router: { push: () => undefined } }));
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
vi.mock("react-native-unistyles", async () => {
  const ReactModule = await import("react");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      ...nativeStyles,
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
        return ReactModule.createElement(Component, {
          ...props,
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});

const dot = {
  id: "researcher",
  name: "Researcher",
  instructions: "",
  spaceId: null,
  handoffNote: "Long reading, source checks",
};
const chat: DotChat = {
  draftId: "draft-writer",
  dotId: "writer",
  pageId: null,
  title: "Launch notes",
  createdAt: 1,
  serverId: "host",
  workspaceId: "workspace",
  agentId: "agent-writer",
};
const proposal = {
  id: "proposal-1",
  requestId: "request-1",
  digest: "a".repeat(64),
  kind: "skill" as const,
  title: "Launch checklist",
  content:
    "---\nname: launch-checklist\n---\n\n# Launch checklist\n\n- Check the store listing\n- Check the press notes\n- Send the announcement",
  captureIds: ["capture-1"],
  origin: {
    agentId: "agent-writer",
    dotId: "writer",
    bindingRevision: 1,
    pageBindingRevision: 1,
    enrollmentId: "enrollment",
    createdAt: 1,
    method: "agent-reported" as const,
  },
  decision: "pending" as const,
  decidedAt: null,
  memoryId: null,
  appliedSkill: null,
};

let root: ReturnType<typeof createRegistriesRoot> | null = null;
async function frame(width: number) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  state.data = {
    ...emptyDotsData(),
    dots: [
      {
        id: "writer",
        name: "Writer",
        instructions: "",
        composerDraftId: "draft-writer",
        spaceId: null,
        handoffNote: "Draft launches and press notes",
      },
      dot,
      { id: "builder", name: "Builder", instructions: "", spaceId: null },
    ],
    chats: [chat],
  };
  await page.viewport(width, width === 390 ? 780 : 720);
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = appearance.mode === "dark" ? darkTheme : lightTheme;
  const container = document.createElement("div");
  container.style.background = theme.colors.background;
  container.style.padding = "24px";
  container.style.display = "flex";
  container.style.flexDirection = "column";
  container.style.gap = "16px";
  document.body.append(container);
  const mounted = createRegistriesRoot(container);
  function Fixture() {
    const [key, setKey] = useState(0);
    return (
      <>
        <button
          type="button"
          data-testid="open-picker"
          style={{ display: "none" }}
          onClick={() => setKey(key + 1)}
        />
        <div key={key} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <BotsProposalCard
            serverId="host"
            agentId="agent-writer"
            chat={chat}
            dot={{ ...dot, id: "writer", name: "Writer" }}
            proposal={proposal}
            active
          />
          <DelegateControl serverId="host" agentId="draft-writer" enabled />
        </div>
      </>
    );
  }
  await act(async () => mounted.render(<Fixture />));
  root = mounted;
  return container;
}

afterAll(() => {
  clearDelegateTarget({ serverId: "host", agentId: "draft-writer" });
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  document.body.innerHTML = "";
});

test("the card and the hand-off target, desktop", async () => {
  for (const mode of ["light", "dark"] as const) {
    appearance.mode = mode;
    await frame(1440);
    await act(async () => page.getByTestId("bot-proposal-toggle").click());
    await page.screenshot({ path: `${OUT}/proposal-card-desktop-1440-${mode}.png` });
    await act(async () => void openDelegatePicker({ serverId: "host", agentId: "draft-writer" }));
    await page.screenshot({ path: `${OUT}/delegate-picker-desktop-1440-${mode}.png` });
    await act(async () => root!.unmount());
    root = null;
    document.body.innerHTML = "";
  }
  expect(true).toBe(true);
});

test("the card and the hand-off target, 390 px", async () => {
  for (const mode of ["light", "dark"] as const) {
    appearance.mode = mode;
    await frame(390);
    await act(async () => page.getByTestId("bot-proposal-toggle").click());
    await page.screenshot({ path: `${OUT}/proposal-card-390-${mode}.png` });
    await act(async () => void openDelegatePicker({ serverId: "host", agentId: "draft-writer" }));
    await page.screenshot({ path: `${OUT}/delegate-picker-390-${mode}.png` });
    await act(async () => root!.unmount());
    root = null;
    document.body.innerHTML = "";
  }
  expect(true).toBe(true);
});
