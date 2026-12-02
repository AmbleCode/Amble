import { afterEach, expect, test, vi } from "vitest";
import { readDotsData, type DotsData } from "./model";
import {
  previewSampleChatDrafts,
  previewSampleData,
  seedPreviewChatDrafts,
  seedPreviewSample,
} from "./preview-sample";
import { createDotsRepository } from "./repository";

function store(initial: string | null) {
  let value = initial;
  return createDotsRepository({
    getItem: async () => value,
    setItem: async (_key, next) => {
      value = next;
    },
    removeItem: async () => {
      value = null;
    },
  });
}

function stubBrowser() {
  const saved = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    },
  });
  vi.stubEnv("EXPO_PUBLIC_AMBLE_TEST_HOST_BRIDGE", "1");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("sample data satisfies the saved-data schema and relationships", () => {
  expect(() => readDotsData(previewSampleData(Date.now()))).not.toThrow();
});

test("seeding keeps existing bots, runs once and ignores non-test bundles", async () => {
  const existing = {
    ...previewSampleData(1),
    dots: [{ id: "mine", name: "Mine", instructions: "", spaceId: null }],
    spaces: [],
    pages: [],
    projects: [],
    chats: [],
    tasks: {},
    selectedDotId: "mine",
  };
  const repository = store(JSON.stringify(existing));
  await repository.load();
  vi.stubGlobal("window", {});
  seedPreviewSample(repository);
  expect(repository.getSnapshot().data.dots).toHaveLength(1);

  stubBrowser();
  seedPreviewSample(repository);
  const { data } = repository.getSnapshot();
  expect(data.dots.map((dot) => dot.id)).toContain("mine");
  expect(data.dots.length).toBeGreaterThan(5);
  expect(data.projects?.length).toBeGreaterThan(2);
  expect(data.selectedDotId).toBe("mine");

  repository.change((current) => ({ ...current, projects: [] }));
  seedPreviewSample(repository);
  expect(repository.getSnapshot().data.projects).toEqual([]);
});

test("every unbound sample chat gets its own draft so each row opens individually", () => {
  vi.stubEnv("EXPO_PUBLIC_AMBLE_TEST_HOST_BRIDGE", "1");
  const sample = previewSampleData(1);
  const drafts = previewSampleChatDrafts(sample);
  expect(drafts.map((draft) => draft.draftId)).toEqual(sample.chats.map((chat) => chat.draftId));
  expect(new Set(drafts.map((draft) => draft.draftId)).size).toBe(drafts.length);
  expect(
    drafts.every(
      (draft) => draft.text === sample.chats.find((chat) => chat.draftId === draft.draftId)?.title,
    ),
  ).toBe(true);
});

test("bound or non-sample chats keep their canonical owner and get no sample draft", () => {
  vi.stubEnv("EXPO_PUBLIC_AMBLE_TEST_HOST_BRIDGE", "1");
  const base: DotsData = previewSampleData(1);
  const boundChat = {
    ...base.chats.find((chat) => chat.draftId === "sample-c1")!,
    serverId: "host",
    workspaceId: "workspace",
    agentId: "agent",
  };
  const realChat = {
    ...base.chats.find((chat) => chat.draftId === "sample-c2")!,
    dotId: "real-dot",
  };
  expect(
    previewSampleChatDrafts({
      ...base,
      chats: [boundChat, realChat, ...base.chats.filter((chat) => chat.draftId === "sample-c3")],
    }).map((draft) => draft.draftId),
  ).toEqual(["sample-c3"]);
});

test("sample drafts are not offered outside the test preview", () => {
  vi.stubEnv("EXPO_PUBLIC_AMBLE_TEST_HOST_BRIDGE", "0");
  expect(previewSampleChatDrafts(previewSampleData(1))).toEqual([]);
});

test("seeding sample drafts never replaces an existing draft, including an emptied one", () => {
  vi.stubEnv("EXPO_PUBLIC_AMBLE_TEST_HOST_BRIDGE", "1");
  const data = previewSampleData(1);
  const existing = new Set(["sample-c1"]);
  const written: { draftId: string; text: string }[] = [];
  expect(
    seedPreviewChatDrafts(
      data,
      (draftId) => existing.has(draftId),
      (draft) => written.push(draft),
    ),
  ).toBe(data.chats.length - 1);
  expect(written.map((draft) => draft.draftId)).not.toContain("sample-c1");
  expect(written.map((draft) => draft.draftId)).toEqual(
    data.chats.map((chat) => chat.draftId).filter((draftId) => draftId !== "sample-c1"),
  );
});
