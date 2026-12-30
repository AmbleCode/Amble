// The screens added to a Bot: they draw with real English wording, and each does its one job.
// Screenshots go to app/output/bot-extras for review.
import React, { act } from "react";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { createRegistriesRoot } from "@/core-actions/testing";
import { emptyDotsData, type Dot, type DotsData } from "../model";
import { TemplateLibrary } from "../next/template-library";
import { BotsHandoffCard } from "../timeline/handoff-card";
import { BotsInstructionsCard } from "../timeline/instructions-card";
import { BotsSetupCard } from "../timeline/setup-change-card";
import { DriftNotice } from "./drift-notice";
import { BotFromFile } from "./from-file";
import type { BotExtras } from "./model";
import { BotExtrasSection } from "./section";
import { botExtrasStore } from "./store";
import { TeamExtras } from "./team-extras";
import { TeamMap } from "./team-map";

const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));
const store = vi.hoisted(() => ({ data: null as unknown, snapshot: null as unknown }));

vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("react-native-unistyles", async () => {
  const palettes = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  const theme = () => (appearance.mode === "dark" ? palettes.darkTheme : palettes.lightTheme);
  const breakpoint = () => (window.innerWidth < 576 ? "xs" : "lg");
  return {
    useUnistyles: () => ({ theme: theme(), rt: { breakpoint: breakpoint() } }),
    UnistylesRuntime: {
      themeName: appearance.mode,
      setTheme: () => undefined,
      getTheme: () => theme(),
    },
    StyleSheet: {
      ...nativeStyles,
      create: (styles: Record<string, unknown> | ((value: unknown) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(theme())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (value: unknown) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: unknown) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
vi.mock("react-i18next", async () => {
  const { botExtrasResources } = await import("@/i18n/resources/bot-extras");
  const t = (key: string, values: Record<string, unknown> = {}) => {
    const found = key
      .replace(/^botExtras\./, "")
      .split(".")
      .reduce<unknown>(
        (node, part) => (node as Record<string, unknown> | undefined)?.[part],
        botExtrasResources.en,
      );
    return String(typeof found === "string" ? found : key).replace(
      /\{\{(\w+)\}\}/gu,
      (_match, name: string) => String(values[name] ?? ""),
    );
  };
  const translation = { t, i18n: { language: "en" } };
  return {
    initReactI18next: { type: "3rdParty", init: () => undefined },
    useTranslation: () => translation,
  };
});
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({
    entries: [{ provider: "claude", label: "Claude", models: [{ id: "sonnet", label: "Sonnet" }] }],
  }),
}));
vi.mock("../device-store", () => ({
  dotsRepository: {
    change: (update: (data: DotsData) => DotsData) => {
      store.data = update(store.data as DotsData);
      store.snapshot = null;
      return true;
    },
    getSnapshot: () => (store.snapshot ??= { data: store.data, status: "saved", ready: true }),
    load: async () => undefined,
    subscribe: () => () => undefined,
  },
}));

const scout: Dot = {
  id: "scout",
  name: "Scout",
  instructions: "Find sources and say what you could not check.",
  spaceId: null,
};
const clerk: Dot = { id: "clerk", name: "Clerk", instructions: "File invoices.", spaceId: null };
const data: DotsData = {
  ...emptyDotsData(),
  dots: [scout, clerk],
  projects: [{ id: "ops", name: "Operations", spaceId: null, dotIds: ["scout"] }],
};
const playbook = {
  id: "p1",
  name: "Invoices",
  triggers: ["invoice", "receipt"],
  steps: "Check the total against the order.",
};

async function seed() {
  await botExtrasStore.change(
    (): BotExtras => ({
      playbooks: { scout: [playbook] },
      presets: [
        { id: "pre", name: "Inbox helper", instructions: "Sort mail.", playbooks: [playbook] },
      ],
      teamInstructions: { ops: "Write in plain English." },
      history: { scout: [{ at: 1, name: "Scout", instructions: "Find sources." }] },
      draftAdditions: {},
      bookmarks: [
        {
          id: "b1",
          botId: "scout",
          serverId: "host",
          agentId: "agent",
          messageId: "m1",
          role: "bot",
          text: "The three sources agree on the date.",
          at: 1,
        },
      ],
    }),
  );
}

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  vi.unstubAllGlobals();
});

async function mount(node: React.ReactNode, width = 1000, mode: "light" | "dark" = "light") {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.mode = mode;
  await page.viewport(width, 900);
  store.data = data;
  store.snapshot = null;
  await seed();
  const container = document.createElement("div");
  Object.assign(container.style, {
    width: `${Math.min(width, 420)}px`,
    padding: "16px",
    display: "flex",
    flexDirection: "column",
    background: mode === "dark" ? "#18181b" : "#ffffff",
  });
  document.body.append(container);
  const root = createRegistriesRoot(container);
  await act(async () =>
    root.render(
      <>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <BottomSheetModalProvider>{node}</BottomSheetModalProvider>
      </>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return container;
}

const shot = async (name: string) => {
  // Sheets fade in and the balls draw on the next frames.
  await new Promise((resolve) => setTimeout(resolve, 600));
  await page.screenshot({ path: `../../../../../../../output/bot-extras/${name}.png` });
};
const nothing = () => undefined;

describe("Bot extras screens", () => {
  for (const mode of ["light", "dark"] as const) {
    it(`${mode}: the Bot's extra rows open their sheets`, async () => {
      await mount(<BotExtrasSection data={data} dot={scout} />, 1000, mode);
      await expect.element(page.getByTestId("bot-extras-section")).toBeVisible();
      await shot(`settings-rows-${mode}`);
      await page.getByTestId("bot-extras-playbooks").click();
      await expect
        .element(page.getByText("When a message mentions: invoice, receipt"))
        .toBeVisible();
      await shot(`playbooks-${mode}`);
      await page.getByTestId("bot-playbook-new").click();
      await expect.element(page.getByTestId("bot-playbook-steps")).toBeVisible();
      await shot(`playbook-form-${mode}`);
    });
  }

  for (const [row, sheet, name] of [
    ["bot-extras-told", "bot-told-text", "told"],
    ["bot-extras-history", "bot-history-sheet", "history"],
    ["bot-extras-saved", "bot-saved-row", "saved-messages"],
  ] as const) {
    it(`shows ${name}`, async () => {
      await mount(<BotExtrasSection data={data} dot={scout} />);
      await page.getByTestId(row).click();
      await expect.element(page.getByTestId(sheet)).toBeVisible();
      await shot(name);
    });
  }

  it("previews a Bot file and creates only its words", async () => {
    const onCreated = vi.fn();
    await mount(<BotFromFile onCreated={onCreated} />);
    await page.getByTestId("bot-from-file-text").fill(
      JSON.stringify({
        schema: "amble.bot-package/2",
        bot: { name: "Editor", instructions: "Tighten the wording." },
        schedules: [{ name: "Daily", cron: "0 9 * * *" }],
      }),
    );
    await expect.element(page.getByText("Schedules to set up yourself: 1")).toBeVisible();
    await shot("from-file");
    await page.getByTestId("bot-from-file-create").click();
    await expect.poll(() => onCreated.mock.calls.length).toBe(1);
    expect((store.data as DotsData).dots.at(-1)?.name).toBe("Editor");
  });

  it("offers saved presets above the templates", async () => {
    const usePreset = vi.fn();
    await mount(
      <div style={{ height: 700, display: "flex", flexDirection: "column" }}>
        <TemplateLibrary
          chosenId={null}
          onUse={nothing}
          onBlank={nothing}
          onBack={nothing}
          presets={[{ id: "pre", name: "Inbox helper", instructions: "Sort mail.", playbooks: [] }]}
          onUsePreset={usePreset}
          onDeletePreset={nothing}
        />
      </div>,
    );
    await expect.element(page.getByTestId("bot-preset-list")).toBeVisible();
    await shot("presets");
    await page.getByTestId("bot-preset-pre").click();
    expect(usePreset).toHaveBeenCalledOnce();
  });

  it("edits a team and draws the map", async () => {
    await mount(<TeamExtras project={data.projects![0]!} data={data} active />);
    await expect.element(page.getByTestId("bot-team-instructions")).toBeVisible();
    await shot("team-settings");
    await cleanup?.();
    await mount(
      <TeamMap data={data} openBot={nothing} openRoom={nothing} onClose={nothing} />,
      1000,
      "dark",
    );
    await expect.element(page.getByTestId("bot-team-ops")).toBeVisible();
    await shot("team-map");
  });

  it("draws the chat cards and applies suggested instructions only when asked", async () => {
    await mount(
      <>
        <BotsHandoffCard
          card={{ state: "sent", name: "Clerk", task: "File the May invoices.", route: "/dots" }}
          open={nothing}
        />
        <BotsInstructionsCard
          dotId="scout"
          suggestion={{
            kind: "instructions_suggestion",
            instructions: "Find sources. Always give dates.",
            reason: "You asked for dates every time.",
          }}
        />
        <DriftNotice startNewChat={nothing} />
      </>,
    );
    await page.getByTestId("bot-instructions-compare").click();
    await shot("chat-cards");
    expect((store.data as DotsData).dots[0]!.instructions).toBe(scout.instructions);
    await page.getByTestId("bot-instructions-use").click();
    expect((store.data as DotsData).dots[0]!.instructions).toBe("Find sources. Always give dates.");
  });

  it("fits the chat cards and sheets on a phone in dark", async () => {
    await mount(
      <>
        <BotsHandoffCard
          card={{ state: "sent", name: "Clerk", task: "File the May invoices.", route: "/dots" }}
          open={nothing}
        />
        <BotsSetupCard
          serverId="host"
          agentId="agent"
          suggestion={{
            kind: "setup_suggestion",
            change: { type: "set_new_bot_model", provider: "claude", model: "sonnet" },
            reason: "You pick it for every new Bot.",
          }}
        />
      </>,
      390,
      "dark",
    );
    await expect.element(page.getByText("Claude · Sonnet", { exact: false })).toBeVisible();
    await shot("chat-cards-phone-dark");
    await cleanup?.();
    await mount(<BotExtrasSection data={data} dot={scout} />, 390, "dark");
    await shot("settings-rows-phone-dark");
    await page.getByTestId("bot-extras-saved").click();
    await expect.element(page.getByTestId("bot-saved-row")).toBeVisible();
    await shot("saved-messages-phone-dark");
  });

  it("applies each suggested setup change only when asked", async () => {
    await mount(
      <>
        <BotsSetupCard
          serverId="host"
          agentId="agent"
          suggestion={{
            kind: "setup_suggestion",
            change: {
              type: "create_team",
              name: "Books",
              members: ["Scout", "Clerk"],
              instructions: "Keep receipts with each entry.",
            },
            reason: "Both of them work on the accounts.",
          }}
        />
        <BotsSetupCard
          serverId="host"
          agentId="agent"
          suggestion={{
            kind: "setup_suggestion",
            change: { type: "set_new_bot_model", provider: "claude", model: "sonnet" },
            reason: "You pick it for every new Bot.",
          }}
        />
      </>,
    );
    await expect.element(page.getByText("New team: Books")).toBeVisible();
    await shot("setup-cards");
    expect((store.data as DotsData).projects).toHaveLength(1);
    expect(botExtrasStore.getSnapshot().newBotModel).toBeUndefined();
    await page.getByTestId("bot-setup-apply").first().click();
    const made = (store.data as DotsData).projects!.at(-1)!;
    expect(made).toMatchObject({ name: "Books", dotIds: ["scout", "clerk"] });
    await expect
      .poll(() => botExtrasStore.getSnapshot().teamInstructions[made.id])
      .toBe("Keep receipts with each entry.");
    expect(botExtrasStore.getSnapshot().newBotModel).toBeUndefined();
  });
});
