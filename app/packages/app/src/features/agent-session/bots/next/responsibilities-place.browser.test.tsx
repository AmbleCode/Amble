// Responsibilities and tracked pages in the new layout: the place opens on the Bot's newest chat on
// a computer, hands a conversation to the frame, goes to the computer's Connections page, and says
// what is needed when the Bot has no such chat. The panels it mounts have their own suites.
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { emptyDotsData, type DotChat, type DotsData } from "../model";
import { ResponsibilitiesPlace } from "./responsibilities-place";

const seen = vi.hoisted(() => ({
  push: vi.fn(),
  management: null as null | {
    chat: { draftId: string } | null;
    openConversation(chat: unknown, current: () => boolean): Promise<void>;
    openConnections(chat: unknown): void;
    openSchedules(chat: unknown): void;
    onClose(): void;
  },
  tracking: null as null | { serverId: string; botId: string },
}));

vi.mock("expo-router", () => ({ router: { push: seen.push } }));
vi.mock("../responsibility-composition", () => ({
  BotsResponsibilityManagement: (props: NonNullable<typeof seen.management>) => {
    seen.management = props;
    return React.createElement("div", { "data-testid": "fake-management" }, props.chat?.draftId);
  },
}));
vi.mock("../tracking", () => ({
  TrackingSection: (props: NonNullable<typeof seen.tracking>) => {
    seen.tracking = props;
    return React.createElement("div", { "data-testid": "fake-tracking" });
  },
}));
vi.mock("react-native-unistyles", async () => {
  const palettes = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  const theme = () => palettes.lightTheme;
  return {
    useUnistyles: () => ({ theme: theme(), rt: { breakpoint: "lg" } }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined, getTheme: () => theme() },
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
    withUnistyles: (Component: React.ElementType) => Component,
  };
});

let cleanup: (() => Promise<void>) | null = null;
beforeEach(() => {
  seen.push.mockReset();
  seen.management = null;
  seen.tracking = null;
});
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  vi.unstubAllGlobals();
});

function chat(patch: Partial<DotChat>): DotChat {
  return {
    draftId: "c1",
    dotId: "writer",
    pageId: null,
    title: "Notes",
    createdAt: 1,
    serverId: "host",
    workspaceId: "w",
    agentId: "a1",
    ...patch,
  };
}

function device(chats: DotChat[]): DotsData {
  return {
    ...emptyDotsData(),
    dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
    chats,
  } as unknown as DotsData;
}

async function mount(data: DotsData, botId: string | null = "writer") {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const calls = { openChat: vi.fn(), close: vi.fn() };
  const container = document.createElement("div");
  Object.assign(container.style, { height: "700px", width: "600px", display: "flex" });
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(<ResponsibilitiesPlace data={data} botId={botId} {...calls} />),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return calls;
}

const stale = () => false;
const fresh = () => true;

describe("Responsibilities and tracked pages in the new layout", () => {
  it("opens on the Bot's newest chat that a computer has linked, with its tracked pages", async () => {
    await mount(
      device([
        chat({ draftId: "old", createdAt: 1 }),
        chat({ draftId: "unlinked", createdAt: 2, agentId: null }),
        chat({ draftId: "new", createdAt: 3, agentId: "a3" }),
      ]),
    );
    await expect.element(page.getByTestId("fake-management")).toHaveTextContent("new");
    expect(seen.tracking).toEqual({ serverId: "host", botId: "a3" });
    await expect.element(page.getByText("Tracked pages")).toBeVisible();
  });

  it("says what is needed when the Bot has no chat on a computer, and mounts nothing", async () => {
    await mount(device([chat({ agentId: null, workspaceId: null })]));
    await expect
      .element(page.getByTestId("bots-next-responsibilities-empty"))
      .toHaveTextContent("belong to a conversation");
    expect(seen.management).toBeNull();
    expect(seen.tracking).toBeNull();
  });

  it("shows a conversation in the Bot's place and leaves, only while the place is current", async () => {
    const calls = await mount(device([chat({})]));
    const linked = device([chat({})]).chats[0];
    await act(async () => seen.management!.openConversation(linked, stale));
    expect(calls.openChat).not.toHaveBeenCalled();
    await act(async () => seen.management!.openConversation(linked, fresh));
    expect(calls.close).toHaveBeenCalledTimes(1);
    expect(calls.openChat).toHaveBeenCalledWith(linked);
  });

  it("sends the connections button to the computer's Connections page", async () => {
    const calls = await mount(device([chat({})]));
    act(() => seen.management!.openConnections(chat({})));
    expect(calls.close).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(seen.push.mock.calls[0]![0])).toContain("host");
  });
});
