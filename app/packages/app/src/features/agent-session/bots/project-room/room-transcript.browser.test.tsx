/* eslint-disable react-perf/jsx-no-new-object-as-prop, react-perf/jsx-no-new-function-as-prop -- Synthetic fixtures mount with fresh props per test. */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  RoomTranscriptEntry,
  SongRoomTranscriptRequest,
  SongRoomTranscriptResult,
} from "@getpaseo/protocol/song-room-transcript";
import type { BotsProject, DotsData } from "../model";
import { emptyDotsData } from "../model";
import { BotsProjectRoom } from "./room";
import { BotsRoomTranscriptPanel, RoomTranscriptPanel } from "./room-transcript";
import { useRoomTranscript } from "./use-room-transcript";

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
vi.mock("./working", () => ({ useWorkingBotIds: () => new Set<string>() }));
vi.mock("../mascot", () => ({ DotMascot: () => null }));
const host = vi.hoisted(() => ({
  features: { songRoomTranscript: true } as Record<string, boolean>,
  permissions: ["daemon.manage"] as string[],
  client: null as unknown,
  calls: [] as SongRoomTranscriptRequest[],
  pages: [] as Array<SongRoomTranscriptResult | Error>,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: {
        host: { serverInfo: { features: host.features, permissions: host.permissions } },
      },
    }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => host.client,
}));

const project: BotsProject = { id: "p", name: "Launch", spaceId: null, dotIds: ["a", "b"] };
const chat = (dotId: string, agentId: string, createdAt: number) => ({
  draftId: `d-${dotId}`,
  dotId,
  pageId: null,
  title: dotId,
  createdAt,
  serverId: "host",
  workspaceId: "work",
  agentId,
});
const data: DotsData = {
  ...emptyDotsData(),
  dots: ["coordinator-p", "a", "b"].map((id, index) => ({
    id,
    name: ["Coordinator", "Research Bot", "Writer"][index]!,
    instructions: "",
    spaceId: null,
  })),
  projects: [project],
  chats: [chat("coordinator-p", "agent-c", 3), chat("a", "agent-a", 2), chat("b", "agent-b", 1)],
};
const entry = (
  id: string,
  kind: RoomTranscriptEntry["kind"],
  botName: string,
  text: string,
  extra: Partial<RoomTranscriptEntry> = {},
): RoomTranscriptEntry => ({
  id,
  kind,
  botId: botName.toLowerCase(),
  botName,
  toBotId: null,
  toBotName: null,
  text,
  truncated: false,
  at: "2026-11-23T12:00:00.000Z",
  ...extra,
});
const result = (
  entries: RoomTranscriptEntry[],
  extra: Partial<SongRoomTranscriptResult> = {},
): SongRoomTranscriptResult => ({
  type: "room_transcript",
  projectId: "p",
  entries,
  nextCursor: null,
  members: [
    { botId: "coordinator-p", name: "Coordinator", role: "coordinator", readable: true },
    { botId: "a", name: "Research Bot", role: "member", readable: true },
    { botId: "b", name: "Writer", role: "member", readable: true },
  ],
  windowLimited: false,
  membersLimited: false,
  ...extra,
});
function reset() {
  host.features = { songRoomTranscript: true };
  host.permissions = ["daemon.manage"];
  host.calls.length = 0;
  host.pages = [
    result(
      [
        entry("agent-b:9", "reply", "Writer", "Draft ready."),
        entry("agent-a:7", "handoff", "Research Bot", "Check the launch dates", {
          toBotId: "b",
          toBotName: "Writer",
        }),
        entry("agent-a:5", "reply", "Research Bot", "Found three sources."),
      ],
      { nextCursor: "1|2|agent-a", windowLimited: true },
    ),
  ];
  host.client = {
    songRoomTranscript: async (request: SongRoomTranscriptRequest) => {
      host.calls.push(request);
      const next = host.pages.shift();
      if (!next) throw new Error("SONG_ROOM_TRANSCRIPT_UNAVAILABLE");
      if (next instanceof Error) throw next;
      return next;
    },
  };
}
const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (mounted.length) await mounted.pop()!();
  vi.unstubAllGlobals();
});
async function mount(width: number, node: React.ReactElement) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;overflow:auto;padding:8px;box-sizing:border-box";
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(node));
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
}
const WIDTHS = [1440, 390] as const;
const press = async (container: HTMLElement, testID: string) =>
  act(async () => (container.querySelector(`[data-testid="${testID}"]`) as HTMLElement).click());

/** The transcript panel the Coordinator conversation opens from its header button. */
function Room({ dotId = "coordinator-p" }: { dotId?: string }) {
  return <BotsRoomTranscriptPanel data={data} dotId={dotId} active />;
}

test.each(WIDTHS)(
  "shows every room Bot's reply with its name, oldest first, at %ipx",
  async (width) => {
    reset();
    const container = await mount(width, <Room />);
    await expect.element(page.getByTestId("song-room-transcript")).toBeVisible();
    await vi.waitFor(() =>
      expect(container.querySelector('[data-testid="song-room-entry-agent-b:9"]')).not.toBeNull(),
    );
    const text = container.textContent ?? "";
    expect(text).toContain("Research Bot");
    expect(text).toContain("Found three sources.");
    expect(text).toContain("Draft ready.");
    expect(text).toContain("Research Bot handed work to Writer");
    expect(text).toContain("Check the launch dates");
    expect(text.indexOf("Found three sources.")).toBeLessThan(text.indexOf("Draft ready."));
    expect(text).toContain("Only the latest messages of each Bot are read here.");
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
    expect(host.calls).toEqual([{ action: "read", projectId: "p" }]);
  },
);

test("the room keeps only the chat: no view switch, and the transcript is a separate panel", async () => {
  reset();
  const container = await mount(
    1440,
    <BotsProjectRoom data={data} project={project} openBot={() => undefined}>
      <input data-testid="chat-draft" defaultValue="half-written note" />
    </BotsProjectRoom>,
  );
  expect(container.querySelector('[data-testid="song-project-room-views"]')).toBeNull();
  expect(container.querySelector('[data-testid="song-room-transcript"]')).toBeNull();
  expect((container.querySelector('[data-testid="chat-draft"]') as HTMLInputElement).value).toBe(
    "half-written note",
  );
  expect(host.calls).toHaveLength(0);
});

test("a Bot that coordinates no project gets no transcript panel and reads nothing", async () => {
  reset();
  const container = await mount(1440, <Room dotId="a" />);
  expect(container.querySelector('[data-testid="song-room-transcript"]')).toBeNull();
  expect(host.calls).toHaveLength(0);
});

test("nothing is read while the panel is not active", async () => {
  reset();
  await mount(1440, <BotsRoomTranscriptPanel data={data} dotId="coordinator-p" active={false} />);
  await act(async () => undefined);
  expect(host.calls).toHaveLength(0);
});

test("a host without the capability, or a session without Owner authority, shows no transcript and reads nothing", async () => {
  reset();
  host.features = {};
  let container = await mount(1440, <Room />);
  expect(container.querySelector('[data-testid="song-room-transcript"]')).toBeNull();
  reset();
  host.permissions = ["workspace.read"];
  container = await mount(390, <Room />);
  expect(container.querySelector('[data-testid="song-room-transcript"]')).toBeNull();
  expect(host.calls).toHaveLength(0);
});

test("older entries are asked for with the host's cursor and not repeated", async () => {
  reset();
  host.pages.push(
    result([
      entry("agent-a:5", "reply", "Research Bot", "Found three sources."),
      entry("agent-c:1", "reply", "Coordinator", "Plan: research, then write."),
    ]),
  );
  const container = await mount(1440, <Room />);
  await vi.waitFor(() =>
    expect(container.querySelector('[data-testid="song-room-transcript-older"]')).not.toBeNull(),
  );
  await press(container, "song-room-transcript-older");
  await vi.waitFor(() =>
    expect(container.querySelector('[data-testid="song-room-entry-agent-c:1"]')).not.toBeNull(),
  );
  expect(host.calls[1]).toEqual({ action: "read", projectId: "p", cursor: "1|2|agent-a" });
  expect(container.querySelectorAll('[data-testid="song-room-entry-agent-a:5"]')).toHaveLength(1);
  expect(container.querySelector('[data-testid="song-room-transcript-older"]')).toBeNull();
  const text = container.textContent ?? "";
  expect(text.indexOf("Plan: research")).toBeLessThan(text.indexOf("Found three sources."));
});

test.each([
  ["SONG_ROOM_TRANSCRIPT_DENIED", "Only the owner of this computer can read the room transcript."],
  ["SONG_ROOM_TRANSCRIPT_NOT_FOUND", "This room is not on this computer yet."],
  ["SONG_ROOM_TRANSCRIPT_UNAVAILABLE", "needs this computer to be connected and up to date"],
  ["SONG_ROOM_TRANSCRIPT_SOMETHING", "Couldn't read the room transcript."],
])("a host that answers %s says so and shows no entries", async (code, words) => {
  reset();
  host.pages = [new Error(code)];
  const container = await mount(390, <Room />);
  await vi.waitFor(() => expect(container.textContent).toContain(words));
  expect(container.querySelector('[data-testid^="song-room-entry-"]')).toBeNull();
});

test("an empty room says so", async () => {
  reset();
  host.pages = [result([])];
  const container = await mount(1440, <Room />);
  await vi.waitFor(() => expect(container.textContent).toContain("Nothing here yet."));
});

test("an answer for another room is dropped", async () => {
  reset();
  host.pages = [{ ...result([entry("x:1", "reply", "Outsider", "SECRET")]), projectId: "other" }];
  const container = await mount(1440, <Room />);
  await act(async () => undefined);
  expect(container.textContent).not.toContain("SECRET");
});

test("an owner message, a refused hand-off and a shortened message are marked as such", async () => {
  reset();
  function Panel() {
    const model = useRoomTranscript({
      client: host.client as never,
      projectId: "p",
      active: true,
    });
    return <RoomTranscriptPanel model={model} />;
  }
  host.pages = [
    result([
      entry(
        "a:3",
        "notice",
        "Research Bot",
        "Handoff refused: That bot is not an approved handoff target.",
      ),
      entry("a:2", "owner", "Research Bot", "Please look at pricing"),
      entry("a:1", "reply", "Research Bot", "Long…", { truncated: true }),
    ]),
  ];
  const container = await mount(390, <Panel />);
  await vi.waitFor(() => expect(container.textContent).toContain("You to Research Bot"));
  const text = container.textContent ?? "";
  expect(text).toContain("Please look at pricing");
  expect(text).toContain("Note for Research Bot");
  expect(text).toContain("Handoff refused");
  expect(text).toContain("Shortened here. The full message is in Research Bot's own conversation.");
});
