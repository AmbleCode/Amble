// Memories and research as a modal: what a person sees when access is off or refused, that one
// form leads, and that closing the modal keeps what was typed.
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { Dimensions } from "react-native";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import type {
  BotKnowledgePolicy,
  BotKnowledgeRequest,
  BotKnowledgeResult,
} from "@getpaseo/protocol/bot-knowledge";
import type { Theme } from "@/styles/theme";
import { emptyDotsData } from "../model";
import { BotsResearchSetup } from "../research-setup";
import { BotsKnowledgeModal } from "./modal";

const appearance = vi.hoisted(() => ({ mode: "dark" as "light" | "dark" }));

vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const palettes = await import("@/styles/theme");
  const theme = () => (appearance.mode === "dark" ? palettes.darkTheme : palettes.lightTheme);
  return {
    ...original,
    useUnistyles: () => ({
      theme: theme(),
      rt: { ...original.useUnistyles().rt, breakpoint: window.innerWidth < 600 ? "xs" : "md" },
    }),
    UnistylesRuntime: { ...original.UnistylesRuntime, getTheme: () => theme() },
    StyleSheet: {
      ...original.StyleSheet,
      create: (styles: Record<string, unknown> | ((palette: Theme) => Record<string, unknown>)) => {
        if (typeof styles !== "function") return styles;
        return new Proxy(
          {},
          {
            get: (_target, key) => Reflect.get(styles(theme()), key),
            ownKeys: () => Reflect.ownKeys(styles(theme())),
            getOwnPropertyDescriptor: (_target, key) => {
              const descriptor = Object.getOwnPropertyDescriptor(styles(theme()), key);
              return descriptor ? { ...descriptor, configurable: true } : undefined;
            },
          },
        );
      },
    },
    withUnistyles: (Component: React.ElementType, mapping?: (palette: Theme) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (palette: Theme) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});

vi.mock("react-i18next", () => {
  const translation = {
    t: (key: string, values?: Record<string, unknown>) =>
      String(values?.defaultValue ?? key).replace(/\{\{(\w+)\}\}/g, (_match, name: string) =>
        String(values?.[name] ?? ""),
      ),
    i18n: { language: "en" },
  };
  return { useTranslation: () => translation, initReactI18next: { type: "3rdParty", init() {} } };
});

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => false,
}));
vi.mock("@/features/host-presence/update-notices", () => ({ useHostOutdatedFor: () => false }));
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));

const dot = { id: "dot", name: "Rimuru", instructions: "", spaceId: null };
const chat = {
  draftId: "draft",
  dotId: "dot",
  pageId: null,
  title: "Get the team ready",
  createdAt: 1,
  serverId: "srv_wVpt7ziF4RPw",
  workspaceId: "workspace",
  agentId: "agent",
};
const data = { ...emptyDotsData(), dots: [dot], chats: [chat] };
const OFF = { research: false, memory: false, learning: false, skillDelivery: false };
const ON = { research: true, memory: true, learning: true, skillDelivery: true };

function binding(policy: BotKnowledgePolicy) {
  return {
    agentId: "agent",
    dotId: "dot",
    revision: 1,
    pageBindingRevision: 1,
    policy,
    enrollment: { id: "e", enabled: false, createdAt: 1, epoch: "e1", sequence: 0 },
  };
}

/** A computer that answers reads with this policy, or refuses them. */
function computer(policy: BotKnowledgePolicy | "denied") {
  let current = policy === "denied" ? OFF : policy;
  return vi.fn(async (_server: string, input: BotKnowledgeRequest): Promise<BotKnowledgeResult> => {
    if (policy === "denied") throw new Error("BOT_KNOWLEDGE_DENIED");
    if (input.action === "bind_policy") {
      current = input.policy;
      return { type: "binding", binding: binding(current) };
    }
    return {
      type: "snapshot",
      snapshot: {
        generation: 0,
        binding: binding(current),
        latestCapture: null,
        archive: [],
        memories: [],
        proposals: [],
      },
    };
  });
}

function portsFor(policy: BotKnowledgePolicy | "denied") {
  let id = 0;
  return {
    computerName: () => "Studio PC",
    curates: () => true,
    request: computer(policy),
    supports: () => true,
    createId: () => `id-${++id}`,
    confirm: vi.fn(async () => true),
    prepareResearch: vi.fn(async () => undefined),
    renderResearch: () => (
      <BotsResearchSetup
        target={{ serverId: "host", agentId: "agent", dotId: "dot", workspaceId: "workspace" }}
        ports={{
          supports: () => true,
          request: async () => {
            throw new Error("BOT_RESEARCH_UNAVAILABLE");
          },
          createId: () => "run",
          manageSearchService: () => undefined,
        }}
      />
    ),
  };
}

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

async function mount(policy: BotKnowledgePolicy | "denied", width = 1440) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  await expect.poll(() => Dimensions.get("window").width).toBe(width);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const ports = portsFor(policy);
  const close = vi.fn();
  const show = (visible: boolean) =>
    act(async () =>
      root.render(
        <BottomSheetModalProvider>
          <BotsKnowledgeModal
            data={data}
            dot={dot}
            chat={chat}
            ports={ports}
            visible={visible}
            onClose={close}
          />
        </BottomSheetModalProvider>,
      ),
    );
  await show(true);
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return { ports, close, show };
}

const question = () => page.getByRole("textbox", { name: "Agent research question", exact: true });
const computerName = () => page.getByText("Studio PC", { exact: false }).first();

describe("Memories and research as a modal", () => {
  for (const width of [1440, 390]) {
    it(`${width}px: is titled with the Bot and the place and closes from the sheet`, async () => {
      const ui = await mount(ON, width);
      await expect.element(page.getByText("Rimuru · Memories & research")).toBeVisible();
      await expect.element(computerName()).toBeVisible();
      expect(document.body.textContent).not.toContain("srv_wVpt7ziF4RPw");
      expect(page.getByRole("button", { name: "Close", exact: true }).query()).toBeNull();
      await page.getByRole("button", { name: "common.actions.close" }).click();
      await expect.poll(() => ui.close.mock.calls.length).toBeGreaterThan(0);
    });
  }

  it("shows one notice with the switches when access is off, and no form that cannot be used", async () => {
    await mount(OFF);
    const notice = page.getByTestId("bot-knowledge-access");
    await expect.element(notice).toHaveTextContent("Access is off");
    await expect.element(notice.getByRole("switch", { name: "Research records" })).toBeVisible();
    expect(question().query()).toBeNull();
    await expect.element(page.getByTestId("bot-research-dedicated")).not.toBeVisible();
    // The empty tab says what to turn on; housekeeping stays a closed row under it.
    await expect
      .element(page.getByText("Allow Research records above before preparing research."))
      .toBeVisible();
    await expect.element(page.getByTestId("bot-record-storage-toggle")).toBeVisible();
    expect(page.getByText("Review closed-record cleanup").query()).toBeNull();
    await notice.getByRole("switch", { name: "Research records" }).click();
    // Once something is on, the same switches stay open under Access & permissions.
    await expect.element(question()).toBeVisible();
    await expect
      .element(page.getByRole("switch", { name: "Explicit specialist memories" }))
      .toBeVisible();
  });

  it("puts the switches in the one notice when the records cannot be read", async () => {
    await mount("denied");
    const notice = page.getByTestId("knowledge-state");
    await expect.element(notice).toHaveTextContent("BOT_KNOWLEDGE_DENIED");
    await expect.element(notice.getByRole("switch", { name: "Research records" })).toBeDisabled();
    expect(page.getByRole("textbox").query()).toBeNull();
    expect(page.getByRole("button", { name: "Memories", exact: true }).query()).toBeNull();
  });

  it("pins and archives in the Memories tab, with a count on each view", async () => {
    const ui = await mount(ON);
    const memory = {
      id: "m1",
      title: "Tone",
      text: "Keep replies short",
      revision: 1,
      enabled: true,
      deleted: false,
      origin: {
        agentId: "agent",
        dotId: "dot",
        bindingRevision: 1,
        pageBindingRevision: 1,
        enrollmentId: "e",
        createdAt: 1,
        method: "explicit-save" as const,
      },
      updatedAt: 1,
    };
    let marks = [{ memoryId: "m1", pinned: true, archived: false }];
    ui.ports.request.mockImplementation(async (_server, input) => {
      if (input.action === "list_memory_marks") return { type: "memory-marks", marks };
      if (input.action === "set_memory_mark") {
        marks = [{ memoryId: "m1", pinned: false, archived: true }];
        return { type: "memory-marks", marks };
      }
      return {
        type: "snapshot",
        snapshot: {
          generation: 0,
          binding: binding(ON),
          latestCapture: null,
          archive: [],
          memories: [memory],
          proposals: [],
        },
      };
    });
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    // Reopening reads the computer again.
    await ui.show(false);
    await ui.show(true);
    await button("Memories").click();
    // A change reads everything again, pins included.
    await button("Disable recall: Tone").click();
    await expect.element(button("Pinned · 1")).toBeVisible();
    await expect.element(button("Unpin: Tone")).toBeVisible();
    await button("Archive: Tone").click();
    await expect.element(button("Archived · 1")).toBeVisible();
    await expect.element(button("All · 0")).toBeVisible();
    await expect.element(page.getByText("Saved memories (0)")).toBeVisible();
    await button("Archived · 1").click();
    await expect.element(button("Restore: Tone")).toBeVisible();
    expect(document.body.textContent).toContain("Written by you ·");
    expect(document.body.textContent).not.toContain("explicit-save");
    expect(button("Disable recall: Tone").query()).toBeNull();
  });

  it("leads with one research form and keeps the separate-model run collapsed", async () => {
    await mount(ON);
    await expect.element(question()).toBeVisible();
    expect(page.getByTestId("bot-research-setup").query()).toBeNull();
    await page.getByTestId("bot-research-dedicated-toggle").click();
    await expect.element(page.getByTestId("bot-research-setup")).toBeVisible();
  });

  it("keeps a draft while the modal is closed", async () => {
    const ui = await mount(ON);
    await question().fill("Keep this question");
    await ui.show(false);
    await expect.poll(() => page.getByRole("dialog").query()).toBeNull();
    await ui.show(true);
    await expect.element(question()).toHaveValue("Keep this question");
  });
});
