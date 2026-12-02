import { describe, expect, test, vi } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { SongBotDocument } from "@getpaseo/protocol/song-bots";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { BotsPagesService, type BotsPagesAccess } from "../pages/index.js";
import {
  createCoordinatorHost,
  MAX_TRACKER_ENTRIES,
  TRACKER_TITLE,
  registerCoordinatorTools,
  type TeamAgent,
} from "./index.js";
import { parseTrackerPage, renderTrackerPage } from "./tracker.js";

const label = (dotId: string) => ({
  [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
    version: 1,
    dotId,
    name: dotId,
    instructions: "x",
    createdAt: 1,
  }),
});

const agents: TeamAgent[] = [
  { agentId: "agent-writer", labels: label("dot-writer"), status: "running", title: "Writer" },
  { agentId: "agent-poster", labels: label("dot-poster"), status: "idle", title: "Poster" },
  { agentId: "agent-outsider", labels: label("dot-outsider"), status: "idle", title: "Outsider" },
  { agentId: "rimuru", labels: {}, status: "running", title: "Rimuru" },
];

interface Variant {
  projectSpace?: boolean;
  authorized?: boolean;
  linked?: boolean;
  bound?: boolean;
  mode?: "read" | "write";
  members?: string[];
}

function documentFor(variant: Variant): SongBotDocument {
  const space = variant.projectSpace === false ? null : "space-m";
  const authorized = variant.authorized === false ? [] : ["space-m"];
  return {
    version: 1,
    bots: [
      { id: "dot-writer", name: "Writer", instructions: "writes", spaceId: null },
      { id: "dot-poster", name: "Poster", instructions: "posts", spaceId: null },
      { id: "dot-outsider", name: "Outsider", instructions: "other", spaceId: null },
      {
        id: "coordinator-project-m",
        name: "Coordinator",
        instructions: "c",
        spaceId: "space-m",
        authorizedSpaceIds: authorized,
      },
    ],
    spaces: [
      {
        id: "space-m",
        name: "Marketing Team",
        description: "",
        ...(variant.linked === false ? {} : { hostBinding: { serverId: "host", spaceId: "hs-m" } }),
      },
    ],
    projects: [
      {
        id: "project-m",
        name: "Marketing",
        spaceId: space,
        dotIds: variant.members ?? ["dot-writer", "dot-poster"],
      },
    ],
    chats: [
      {
        draftId: "c1",
        dotId: "coordinator-project-m",
        pageId: null,
        title: "t",
        createdAt: 1,
        serverId: "host",
        workspaceId: "ws",
        agentId: "rimuru",
      },
    ],
  } as unknown as SongBotDocument;
}

async function fixture(variant: Variant = {}) {
  const stores = new Map<string, unknown>();
  const service = new BotsPagesService({
    persistence: {
      load: async (key) => structuredClone(stores.get(key) ?? null),
      save: async (key, state) => {
        stores.set(key, structuredClone(state));
      },
    },
  });
  const owner: BotsPagesAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
    authorizeAgent: async () => true,
  };
  await service.execute(owner, {
    action: "link_space",
    spaceId: "hs-m",
    name: "M",
    description: "",
  });
  if (variant.bound !== false)
    await service.execute(owner, {
      action: "bind_agent",
      agentId: "rimuru",
      dotId: "coordinator-project-m",
      spaceIds: ["hs-m"],
      defaultSpaceId: "hs-m",
      mode: variant.mode ?? "write",
      expectedRevision: 0,
    });
  const access = (agentId: string): BotsPagesAccess => ({
    ownerId: "owner",
    actor: "agent",
    agentId,
    authorize: async () => true,
  });
  const doc = documentFor(variant);
  const log = vi.fn();
  const host = createCoordinatorHost({
    readDocument: async () => structuredClone(doc),
    agents: async () => agents,
    pages: { service, resolveAccess: async (agentId) => access(agentId) },
    log,
  });
  const bindings = async () => {
    const result = await service.execute(owner, { action: "list_bindings" });
    return result.type === "bindings" ? result.bindings : [];
  };
  const pagesOf = async () => {
    const result = await service.execute(owner, { action: "list_pages", spaceId: "hs-m" });
    return result.type === "pages" ? result.pages : [];
  };
  return { host, tracker: host.tracker!, service, owner, bindings, pagesOf, log, doc };
}

const piece = (title: string, extra: Record<string, unknown> = {}) => ({
  op: "upsert" as const,
  title,
  ...extra,
});
let counter = 0;
const rid = () => `req-${(counter += 1)}`;

describe("the work tracker is one page in the project's Space", () => {
  test("a Coordinator records pieces and reads the whole board back", async () => {
    const f = await fixture();
    expect(await f.tracker.get("rimuru")).toEqual({ pageId: null, revision: null, entries: [] });
    const first = await f.tracker.update("rimuru", {
      requestId: rid(),
      operations: [
        piece("Write the launch post", {
          ownerBotId: "dot-writer",
          status: "handed-off",
          handoffId: "handoff-1",
          note: "brief on the page",
          pageId: "page-brief",
        }),
        piece("Post it on X", { ownerAgentId: "agent-poster" }),
      ],
    });
    expect(first.entries).toHaveLength(2);
    expect(first.entries[0]).toMatchObject({
      title: "Write the launch post",
      ownerBotId: "dot-writer",
      ownerName: "Writer",
      ownerAgentId: "agent-writer",
      status: "handed-off",
      handoffId: "handoff-1",
      pageId: "page-brief",
    });
    expect(first.entries[1]).toMatchObject({ ownerBotId: "dot-poster", status: "queued" });
    // After a restart the board is read back from the page alone.
    const again = await f.tracker.get("rimuru");
    expect(again.entries.map((entry) => entry.title)).toEqual([
      "Write the launch post",
      "Post it on X",
    ]);
    expect(again.revision).toBe(first.revision);
    // It is an ordinary Space page, readable like any other.
    const pages = await f.pagesOf();
    expect(pages.map((page) => page.title)).toEqual([TRACKER_TITLE]);
    const read = await f.service.execute(f.owner, {
      action: "read_page",
      spaceId: "hs-m",
      pageId: pages[0]!.id,
    });
    expect(read.type === "page" && read.page.content).toContain(
      "| Write the launch post | Writer | handed-off |",
    );
  });

  test("a later update changes a piece by id and removes another", async () => {
    const f = await fixture();
    const created = await f.tracker.update("rimuru", {
      requestId: rid(),
      operations: [piece("A", { ownerBotId: "dot-writer" }), piece("B")],
    });
    const [a, b] = created.entries;
    const next = await f.tracker.update("rimuru", {
      requestId: rid(),
      expectedRevision: created.revision!,
      operations: [
        { op: "upsert", id: a!.id, status: "blocked", note: "waiting for assets" },
        { op: "remove", id: b!.id },
      ],
    });
    expect(next.entries).toHaveLength(1);
    expect(next.entries[0]).toMatchObject({
      id: a!.id,
      status: "blocked",
      note: "waiting for assets",
      ownerBotId: "dot-writer",
    });
    expect(next.revision).toBeGreaterThan(created.revision!);
  });

  test("a stale revision is a conflict and changes nothing", async () => {
    const f = await fixture();
    const created = await f.tracker.update("rimuru", {
      requestId: rid(),
      operations: [piece("A")],
    });
    await f.tracker.update("rimuru", { requestId: rid(), operations: [piece("B")] });
    await expect(
      f.tracker.update("rimuru", {
        requestId: rid(),
        expectedRevision: created.revision!,
        operations: [piece("C")],
      }),
    ).rejects.toThrow("CHORDS_TRACKER_CONFLICT");
    expect((await f.tracker.get("rimuru")).entries.map((entry) => entry.title)).toEqual(["A", "B"]);
    // A write raced by another editor between our read and write is a conflict too.
    const read = await f.tracker.get("rimuru");
    await f.service.execute(f.owner, {
      action: "edit_page",
      requestId: rid(),
      spaceId: "hs-m",
      pageId: read.pageId!,
      expectedRevision: read.revision!,
      parentId: null,
      title: TRACKER_TITLE,
      content: renderTrackerPage(read.entries),
    });
    await expect(
      f.tracker.update("rimuru", {
        requestId: rid(),
        expectedRevision: read.revision!,
        operations: [piece("D")],
      }),
    ).rejects.toThrow("CHORDS_TRACKER_CONFLICT");
  });

  test("works for a project with zero, one or many bots", async () => {
    const none = await fixture({ members: [] });
    expect(
      (await none.tracker.update("rimuru", { requestId: rid(), operations: [piece("Unowned")] }))
        .entries[0],
    ).toMatchObject({ ownerBotId: null, ownerName: "" });
    await expect(
      none.tracker.update("rimuru", {
        requestId: rid(),
        operations: [piece("X", { ownerBotId: "dot-writer" })],
      }),
    ).rejects.toThrow("CHORDS_TRACKER_INVALID");
    const one = await fixture({ members: ["dot-writer"] });
    expect(
      (
        await one.tracker.update("rimuru", {
          requestId: rid(),
          operations: [piece("Mine", { ownerBotId: "dot-writer" })],
        })
      ).entries,
    ).toHaveLength(1);
    const many = await fixture();
    const board = await many.tracker.update("rimuru", {
      requestId: rid(),
      operations: [
        piece("W", { ownerBotId: "dot-writer" }),
        piece("P", { ownerBotId: "dot-poster" }),
      ],
    });
    expect(board.entries.map((entry) => entry.ownerName)).toEqual(["Writer", "Poster"]);
  });

  test("an owner outside the project is refused without saying whether the bot exists", async () => {
    const f = await fixture();
    for (const owner of [
      { ownerBotId: "dot-outsider" },
      { ownerBotId: "nobody" },
      { ownerAgentId: "agent-outsider" },
    ]) {
      const attempt = f.tracker.update("rimuru", {
        requestId: rid(),
        operations: [piece("X", owner)],
      });
      await expect(attempt).rejects.toThrow(/CHORDS_TRACKER_INVALID/);
    }
    expect((await f.tracker.get("rimuru")).entries).toEqual([]);
  });
});

describe("it needs the Coordinator's Space access and never creates or widens a grant", () => {
  const needed = /CHORDS_TRACKER_SPACE_ACCESS_NEEDED: Space access needed/;
  const cases: [string, Variant][] = [
    ["the project has no Space", { projectSpace: false }],
    ["the owner has not approved the Space for the Coordinator", { authorized: false }],
    ["the Space is not linked to this computer", { linked: false }],
    ["the Coordinator has no page binding", { bound: false }],
  ];
  test.each(cases)("%s", async (_name, variant) => {
    const f = await fixture(variant);
    const before = await f.bindings();
    await expect(f.tracker.get("rimuru")).rejects.toThrow(needed);
    await expect(
      f.tracker.update("rimuru", { requestId: rid(), operations: [piece("A")] }),
    ).rejects.toThrow(needed);
    // Nothing was created and no binding or grant changed.
    expect(await f.pagesOf()).toEqual([]);
    expect(await f.bindings()).toEqual(before);
  });

  test("a read-only binding can read the board but cannot write it", async () => {
    const f = await fixture({ mode: "read" });
    expect(await f.tracker.get("rimuru")).toEqual({ pageId: null, revision: null, entries: [] });
    await expect(
      f.tracker.update("rimuru", { requestId: rid(), operations: [piece("A")] }),
    ).rejects.toThrow(needed);
    expect(await f.pagesOf()).toEqual([]);
  });

  test("only a Coordinator may use it", async () => {
    const f = await fixture();
    for (const caller of ["agent-writer", "agent-outsider", "stranger"]) {
      await expect(f.tracker.get(caller)).rejects.toThrow("CHORDS_COORDINATOR_ONLY");
      await expect(
        f.tracker.update(caller, { requestId: rid(), operations: [piece("A")] }),
      ).rejects.toThrow("CHORDS_COORDINATOR_ONLY");
    }
  });
});

describe("sizes and content are bounded", () => {
  test("too many pieces, an over-long page and a damaged page are refused", async () => {
    const f = await fixture();
    const many = Array.from({ length: MAX_TRACKER_ENTRIES + 1 }, (_, index) =>
      piece(`Piece ${index}`),
    );
    for (let start = 0; start < many.length; start += 20) {
      const chunk = many.slice(start, start + 20);
      const attempt = f.tracker.update("rimuru", { requestId: rid(), operations: chunk });
      if (start + 20 <= MAX_TRACKER_ENTRIES) await attempt;
      else await expect(attempt).rejects.toThrow("CHORDS_TRACKER_FULL");
    }
    expect((await f.tracker.get("rimuru")).entries).toHaveLength(MAX_TRACKER_ENTRIES);
    // The rendered page stays under the Space page limit.
    const long = await fixture();
    await expect(
      (async () => {
        for (let index = 0; index < 200; index += 1)
          await long.tracker.update("rimuru", {
            requestId: rid(),
            operations: [piece(`T${index}`.padEnd(160, "x"), { note: "n".repeat(500) })],
          });
      })(),
    ).rejects.toThrow("CHORDS_TRACKER_FULL");
    // A page that is not a tracker is refused and left alone.
    const damaged = await fixture();
    await damaged.service.execute(damaged.owner, {
      action: "create_page",
      requestId: rid(),
      spaceId: "hs-m",
      parentId: null,
      title: TRACKER_TITLE,
      content: "someone's own notes",
    });
    await expect(damaged.tracker.get("rimuru")).rejects.toThrow("CHORDS_TRACKER_INVALID");
    await expect(
      damaged.tracker.update("rimuru", { requestId: rid(), operations: [piece("A")] }),
    ).rejects.toThrow("CHORDS_TRACKER_INVALID");
    const page = (await damaged.pagesOf())[0]!;
    const read = await damaged.service.execute(damaged.owner, {
      action: "read_page",
      spaceId: "hs-m",
      pageId: page.id,
    });
    expect(read.type === "page" && read.page.content).toBe("someone's own notes");
  });

  test("bad operations and credentials are refused", async () => {
    const f = await fixture();
    const update = (operations: unknown[]) =>
      f.tracker.update("rimuru", { requestId: rid(), operations: operations as never });
    await expect(update([{ op: "upsert", status: "done" }])).rejects.toThrow(
      "CHORDS_TRACKER_INVALID",
    );
    await expect(update([{ op: "remove", id: "nope" }])).rejects.toThrow("CHORDS_TRACKER_INVALID");
    await expect(update([piece("Deploy", { note: "token: abcd1234efgh5678" })])).rejects.toThrow(
      "looks like a credential",
    );
    await expect(update([piece("key sk-abcdefghijklmnopqrstuvwx")])).rejects.toThrow(
      "looks like a credential",
    );
    expect(await f.pagesOf()).toEqual([]);
  });

  test("the page text is escaped and round-trips", () => {
    const entry = {
      id: "a",
      title: "a | b <script>",
      ownerBotId: null,
      ownerName: "",
      ownerAgentId: null,
      status: "queued" as const,
      handoffId: null,
      pageId: null,
      note: "line one\nline two",
      createdAt: "2026-11-22T10:00:00.000Z",
      updatedAt: "2026-11-22T10:00:00.000Z",
    };
    const content = renderTrackerPage([entry]);
    expect(content).toContain("a \\| b \\<script>");
    expect(content).not.toContain("line one\nline two |");
    expect(parseTrackerPage(content)).toEqual([entry]);
  });
});

describe("a delivered handoff updates the tracker only when it exists", () => {
  const delivery = (overrides: Record<string, string> = {}) => ({
    askerAgentId: "rimuru",
    targetAgentId: "agent-writer",
    assignmentId: "handoff-abc123",
    task: "Write the launch post",
    ...overrides,
  });

  test("no tracker page: nothing is created", async () => {
    const f = await fixture();
    expect(await f.tracker.recordHandoff(delivery())).toBe(false);
    expect(await f.pagesOf()).toEqual([]);
  });

  test("with a tracker, a handoff adds a handed-off piece and a follow-up updates it", async () => {
    const f = await fixture();
    await f.tracker.update("rimuru", { requestId: rid(), operations: [piece("Existing")] });
    expect(await f.tracker.recordHandoff(delivery())).toBe(true);
    let board = await f.tracker.get("rimuru");
    expect(board.entries).toHaveLength(2);
    expect(board.entries[1]).toMatchObject({
      title: "Write the launch post",
      ownerBotId: "dot-writer",
      status: "handed-off",
      handoffId: "handoff-abc123",
    });
    // The Coordinator records progress; a follow-up on the same assignment reuses the piece.
    await f.tracker.update("rimuru", {
      requestId: rid(),
      operations: [
        { op: "upsert", id: board.entries[1]!.id, status: "blocked", note: "needs images" },
      ],
    });
    expect(await f.tracker.recordHandoff(delivery())).toBe(true);
    board = await f.tracker.get("rimuru");
    expect(board.entries).toHaveLength(2);
    expect(board.entries[1]).toMatchObject({ status: "handed-off", handoffId: "handoff-abc123" });
  });

  test("a non-Coordinator asker, an outside target and missing Space access record nothing", async () => {
    const f = await fixture();
    await f.tracker.update("rimuru", { requestId: rid(), operations: [piece("Existing")] });
    expect(await f.tracker.recordHandoff(delivery({ askerAgentId: "agent-writer" }))).toBe(false);
    expect(await f.tracker.recordHandoff(delivery({ targetAgentId: "agent-outsider" }))).toBe(
      false,
    );
    expect((await f.tracker.get("rimuru")).entries).toHaveLength(1);
    const noSpace = await fixture({ authorized: false });
    expect(await noSpace.tracker.recordHandoff(delivery())).toBe(false);
    expect(noSpace.log).toHaveBeenCalled();
  });
});

describe("the tracker tools", () => {
  function tools(f: Awaited<ReturnType<typeof fixture>>, authorize = async () => true) {
    const map = new Map<string, PaseoToolDefinition>();
    registerCoordinatorTools({
      register: (name, config, handler) => map.set(name, { name, ...config, handler }),
      port: f.host.tools,
      callerAgentId: () => "rimuru",
      authorize,
      tracker: f.tracker,
    });
    return map;
  }

  test("are registered with the roster only when the host has the Pages service", async () => {
    const f = await fixture();
    expect([...tools(f).keys()]).toEqual([
      "get_project_team",
      "get_project_tracker",
      "update_project_tracker",
    ]);
    const map = new Map<string, PaseoToolDefinition>();
    registerCoordinatorTools({
      register: (name, config, handler) => map.set(name, { name, ...config, handler }),
      port: f.host.tools,
      callerAgentId: () => "rimuru",
      authorize: async () => true,
    });
    expect([...map.keys()]).toEqual(["get_project_team"]);
  });

  test("read and write through the tools, with the owner authority rechecked", async () => {
    const f = await fixture();
    const t = tools(f);
    const written = await t
      .get("update_project_tracker")!
      .handler({ requestId: rid(), operations: [piece("A", { ownerBotId: "dot-writer" })] }, {});
    expect(written.structuredContent).toMatchObject({ entries: [{ title: "A" }] });
    const read = await t.get("get_project_tracker")!.handler({}, {});
    expect(read.structuredContent).toMatchObject({
      entries: [{ title: "A", ownerName: "Writer" }],
    });
    await expect(
      t.get("update_project_tracker")!.handler({ requestId: rid(), operations: [] }, {}),
    ).rejects.toThrow("CHORDS_TRACKER_INVALID");
    const revoked = tools(f, async () => false);
    await expect(revoked.get("get_project_tracker")!.handler({}, {})).rejects.toThrow(
      "SONG_AGENT_SETUP_DENIED",
    );
  });
});
