import { expect, test, vi } from "vitest";
import type { SongPageReview } from "@getpaseo/protocol/song-pages";
import { emptyDotsData, type DotChat, type DotsData } from "./model";
import {
  createBotsConversationExport,
  botsExportDestinations,
  SONG_EXPORT_FAILED,
} from "./conversation-export";

const chat: DotChat = {
  dotId: "writer",
  draftId: "draft",
  pageId: null,
  title: "A useful chat",
  createdAt: 1,
  serverId: "host",
  workspaceId: "workspace",
  agentId: "agent",
};
const review: SongPageReview = {
  id: "review",
  requestId: "request",
  digest: "a".repeat(64),
  draft: { spaceId: "remote", title: "Proposal", content: "Content", parentId: null },
  source: { kind: "conversation-export", agentId: "agent" },
  createdAt: 1,
  decision: "pending",
  pageId: null,
  savedRevision: null,
  deleted: false,
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function fixture() {
  let data: DotsData = {
    ...emptyDotsData(),
    selectedDotId: "writer",
    dots: [
      {
        id: "writer",
        name: "Writer",
        instructions: "",
        spaceId: "notes",
        authorizedSpaceIds: ["notes", "other", "local", "foreign"],
      },
    ],
    chats: [chat],
    spaces: [
      {
        id: "other",
        name: "Other",
        description: "",
        hostBinding: { serverId: "host", spaceId: "other-remote" },
      },
      {
        id: "notes",
        name: "Notes",
        description: "",
        hostBinding: { serverId: "host", spaceId: "remote" },
      },
      { id: "local", name: "Device only", description: "" },
      {
        id: "foreign",
        name: "Other computer",
        description: "",
        hostBinding: { serverId: "foreign" },
      },
    ],
  };
  const ports = {
    getData: () => data,
    isCurrent: (target: DotChat) => data.tab === "dots" && data.selectedDotId === target.dotId,
    online: vi.fn(() => true),
    supports: vi.fn(() => true),
    save: vi.fn(async () => {}),
    exportConversation: vi.fn(async () => review),
  };
  const model = createBotsConversationExport(ports);
  return {
    model,
    ports,
    get data() {
      return data;
    },
    change(next: DotsData) {
      data = next;
    },
  };
}
test("eligible destinations preserve authorization and exact computer scope, default first", () => {
  const f = fixture();
  expect(botsExportDestinations(f.data, chat).map((space) => space.id)).toEqual(["notes", "other"]);
  f.data.dots[0].authorizedSpaceIds = [];
  expect(botsExportDestinations(f.data, chat)).toEqual([]);
});
test("opening and selection do not dispatch; pending survives close/reopen and blocks duplicates", async () => {
  const f = fixture();
  const result = deferred<SongPageReview>();
  f.ports.exportConversation.mockImplementation(() => result.promise);
  f.model.open(chat);
  expect(f.ports.exportConversation).not.toHaveBeenCalled();
  const pending = f.model.prepare(chat);
  f.model.closeForm(chat);
  f.model.open(chat);
  await f.model.prepare(chat);
  expect(f.ports.exportConversation).toHaveBeenCalledExactlyOnceWith(chat, "notes");
  expect(f.model.view(chat).form?.phase).toBe("pending");
  const navigate = vi.fn();
  await f.model.openSpace(chat, navigate);
  expect(navigate).not.toHaveBeenCalled();
  result.resolve(review);
  await pending;
  expect(f.model.view(chat).form).toMatchObject({ phase: "ready", review, open: false });
});
test("late completion belongs only to its originating conversation", async () => {
  const f = fixture();
  const result = deferred<SongPageReview>();
  f.ports.exportConversation.mockImplementation(() => result.promise);
  f.model.open(chat);
  const pending = f.model.prepare(chat);
  await Promise.resolve();
  f.data.selectedDotId = "another";
  result.resolve(review);
  await pending;
  expect(f.model.view({ ...chat, draftId: "another" }).form).toBeUndefined();
  expect(f.model.view(chat).form?.phase).toBe("ready");
  const navigate = vi.fn();
  await f.model.openSpace(chat, navigate);
  expect(navigate).not.toHaveBeenCalled();
});
test("revocation before dispatch prevents export; a changed Space binding cannot receive success", async () => {
  const f = fixture();
  const saved = deferred<void>();
  f.ports.save.mockImplementation(() => saved.promise);
  f.model.open(chat);
  const pending = f.model.prepare(chat);
  f.data.dots[0].authorizedSpaceIds = [];
  saved.resolve();
  await pending;
  expect(f.ports.exportConversation).not.toHaveBeenCalled();
  expect(f.model.view(chat).form?.error).toBe(SONG_EXPORT_FAILED);
  const second = fixture();
  const result = deferred<SongPageReview>();
  second.ports.exportConversation.mockImplementation(() => result.promise);
  second.model.open(chat);
  const sending = second.model.prepare(chat);
  await Promise.resolve();
  second.data.spaces[1].hostBinding = {
    serverId: "host",
    spaceId: "remote",
    workspaceId: "changed",
  };
  result.resolve(review);
  await sending;
  expect(second.model.view(chat).form?.phase).toBe("uncertain");
  expect(second.model.view(chat).canOpenSpace).toBe(false);
});
test.each(["source", "space", "kind"])(
  "unqualified %s response never reports a ready proposal",
  async (field) => {
    const f = fixture();
    const invalid = structuredClone(review);
    if (field === "source") invalid.source!.agentId = "wrong";
    if (field === "space") invalid.draft.spaceId = "wrong";
    if (field === "kind") invalid.source!.kind = "agent";
    f.ports.exportConversation.mockResolvedValue(invalid);
    f.model.open(chat);
    await f.model.prepare(chat);
    expect(f.model.view(chat).form).toMatchObject({
      phase: "uncertain",
      error: SONG_EXPORT_FAILED,
    });
  },
);
test("uncertain outcome is retained without replay, and opening Space only navigates", async () => {
  const f = fixture();
  f.ports.exportConversation.mockRejectedValue(Error("SONG_PAGES_RESULT_UNCERTAIN"));
  f.model.open(chat);
  await f.model.prepare(chat);
  f.model.closeForm(chat);
  f.model.open(chat);
  await f.model.prepare(chat);
  expect(f.ports.exportConversation).toHaveBeenCalledTimes(1);
  f.model.dismiss(chat);
  expect(f.model.view(chat).form).toMatchObject({ phase: "uncertain", noticeHidden: true });
  f.model.open(chat);
  await f.model.prepare(chat);
  expect(f.ports.exportConversation).toHaveBeenCalledTimes(1);
  const navigate = vi.fn();
  await f.model.openSpace(chat, navigate);
  expect(navigate).toHaveBeenCalledExactlyOnceWith("notes");
  expect(f.ports.exportConversation).toHaveBeenCalledTimes(1);
  f.model.resetAfterReview(chat);
  expect(f.model.view(chat).form?.phase).toBe("idle");
  expect(f.ports.exportConversation).toHaveBeenCalledTimes(1);
});
test("offline and unsupported reasons stay distinct and prevent dispatch", async () => {
  const f = fixture();
  f.ports.online.mockReturnValue(false);
  f.model.open(chat);
  expect(f.model.view(chat).reason).toBe("offline");
  await f.model.prepare(chat);
  f.ports.online.mockReturnValue(true);
  f.ports.supports.mockReturnValue(false);
  expect(f.model.view(chat).reason).toBe("unsupported");
  await f.model.prepare(chat);
  expect(f.ports.exportConversation).not.toHaveBeenCalled();
});

test("retained activity is rechecked after saving before prepare or Space navigation", async () => {
  const f = fixture();
  let active = true;
  const isActive = () => active;
  const saved = deferred<void>();
  f.ports.save.mockImplementation(() => saved.promise);
  f.model.open(chat);
  const pending = f.model.prepare(chat, isActive);
  active = false;
  saved.resolve();
  await pending;
  expect(f.ports.exportConversation).not.toHaveBeenCalled();

  const other = fixture();
  active = true;
  other.model.open(chat);
  await other.model.prepare(chat, isActive);
  const navigationSave = deferred<void>();
  other.ports.save.mockImplementation(() => navigationSave.promise);
  const selectSpace = vi.fn();
  const navigation = other.model.openSpace(chat, selectSpace, isActive);
  active = false;
  navigationSave.resolve();
  await navigation;
  expect(selectSpace).not.toHaveBeenCalled();
  expect(other.model.view(chat).form?.openingSpace).toBe(false);
  expect(other.ports.exportConversation).toHaveBeenCalledTimes(1);
});
