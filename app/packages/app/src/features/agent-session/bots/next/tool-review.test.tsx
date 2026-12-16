/** @vitest-environment jsdom */
// Settings > Bots > a Bot is one computer's page: the tool review must never reach another
// computer, whether by the chat it opens on, the chats it offers or the Slack association.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyDotsData, type Dot, type DotChat, type DotsData } from "../model";
import { ToolReview } from "./tool-review";

const seen = vi.hoisted(() => ({
  panel: null as null | { data: DotsData; dot: Dot | null; chat: DotChat | null },
}));
vi.mock("../connections", () => ({
  BotsConnectionsPanel: (props: NonNullable<typeof seen.panel>) => {
    seen.panel = props;
    return null;
  },
}));
vi.mock("../connections/host-ports", () => ({
  buildConnectionsPanelPorts: () => ({}),
  stageIntoUnsentMessage: () => async () => undefined,
}));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("@/utils/host-routes", () => ({ buildSettingsHostSectionRoute: () => "/" }));
vi.mock("react-native", async () => {
  const react = await import("react");
  const box = ({ children }: { children?: React.ReactNode }) =>
    react.createElement("div", null, children);
  return { ScrollView: box, View: box };
});
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
}));

afterEach(() => {
  cleanup();
  seen.panel = null;
});

function chat(draftId: string, serverId: string, createdAt: number): DotChat {
  return {
    draftId,
    dotId: "writer",
    pageId: null,
    title: draftId,
    createdAt,
    serverId,
    workspaceId: `workspace-${serverId}`,
    agentId: `agent-${draftId}`,
  };
}

const bot = {
  id: "writer",
  name: "Writer",
  instructions: "",
  spaceId: null,
  computerBinding: { serverId: "b" },
} as unknown as Dot;
// The newest chat is on computer B, and B is also the computer the Bot is bound to.
const data = {
  ...emptyDotsData(),
  dots: [bot],
  chats: [chat("a-old", "a", 1), chat("a-new", "a", 2), chat("b-newest", "b", 3)],
} as DotsData;

function open(serverId: string) {
  render(<ToolReview data={data} bot={bot} serverId={serverId} close={vi.fn()} notify={vi.fn()} />);
  return seen.panel!;
}

describe("a Bot linked on two computers", () => {
  it("opens on the newest chat of the page's computer and offers only its chats", () => {
    const panel = open("a");
    expect(panel.chat?.draftId).toBe("a-new");
    expect(panel.data.chats.map((row) => row.draftId)).toEqual(["a-old", "a-new"]);
  });

  it("leaves out the Slack association of another computer", () => {
    expect(open("a").dot?.computerBinding).toBeUndefined();
  });

  it("keeps the chats and the Slack association on the Bot's own computer", () => {
    const panel = open("b");
    expect(panel.chat?.draftId).toBe("b-newest");
    expect(panel.data.chats.map((row) => row.draftId)).toEqual(["b-newest"]);
    expect(panel.dot?.computerBinding?.serverId).toBe("b");
  });

  it("opens on nothing for a computer the Bot has no chat on", () => {
    const panel = open("c");
    expect(panel.chat).toBeNull();
    expect(panel.data.chats).toEqual([]);
  });
});
