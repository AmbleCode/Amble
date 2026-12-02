import { expect, test, vi } from "vitest";

// The combobox pulls @floating-ui/react-native, which requires the native react-native entry.
vi.mock("@/components/ui/combobox", () => ({ Combobox: () => null, ComboboxItem: () => null }));
import type { SongSpecialistMemory } from "@getpaseo/protocol/song-knowledge";
import type { ProjectMemoryModel } from "@/features/knowledge-and-memory/project-memory";
import { finishBotsMemoryStaging, runBotsReviewOperation } from "./activity";

test("closing and reopening the same key cannot dispatch an old guarded apply", async () => {
  let epoch = 1;
  const captured = epoch;
  let finish!: (client: string) => void;
  const guard = vi.fn(
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  );
  const apply = vi.fn(async () => "applied");
  const pending = runBotsReviewOperation(() => epoch === captured, guard, apply);
  epoch++;
  epoch++; // close, then reopen the same target
  finish("same-client");
  await expect(pending).rejects.toThrow("SONG_KNOWLEDGE_REVIEW_CHANGED");
  expect(apply).not.toHaveBeenCalled();
  await expect(
    runBotsReviewOperation(
      () => true,
      async () => "same-client",
      apply,
    ),
  ).resolves.toBe("applied");
});

test("an operation result cannot appear as current after disconnect/reconnect", async () => {
  let current = true;
  const write = vi.fn(async () => {
    current = false;
    return "known-result";
  });
  await expect(
    runBotsReviewOperation(
      () => current,
      async () => "client",
      write,
    ),
  ).rejects.toThrow("SONG_KNOWLEDGE_REVIEW_CHANGED");
  expect(write).toHaveBeenCalledOnce();
});

const memory = {
  id: "memory",
  title: "Reviewed decision",
  text: "Keep the original decision",
  revision: 2,
  origin: { dotId: "dot", agentId: "agent", createdAt: 1 },
} as SongSpecialistMemory;
function fixture() {
  let state = {
    active: true,
    visible: true,
    busy: false,
    status: "idle",
    error: null as string | null,
    draft: { id: null as string | null, kind: "decision", title: "", text: "" },
  };
  const model = {
    getState: () => state,
    setVisible: (visible: boolean) => {
      state = { ...state, visible };
    },
    load: vi.fn(async () => {
      state = { ...state, status: "ready", error: null };
    }),
    setDraft: (draft: typeof state.draft) => {
      state = { ...state, draft };
    },
  };
  return {
    model,
    staging: { pending: true, memory, model: model as unknown as ProjectMemoryModel },
    fail: () => {
      state = { ...state, status: "error", error: "PROJECT_BRIEF_UNAVAILABLE" };
    },
  };
}

test("reopening retries a failed initial brief load and stages the original reviewed memory", async () => {
  const f = fixture();
  f.model.load.mockImplementationOnce(async () => {
    f.fail();
  });
  await expect(finishBotsMemoryStaging(f.staging, () => true)).rejects.toThrow(
    "SONG_KNOWLEDGE_PROJECT_UNAVAILABLE",
  );
  expect(f.staging.pending).toBe(true);
  await finishBotsMemoryStaging(f.staging, () => true);
  expect(f.model.getState().draft).toMatchObject({
    title: memory.title,
    text: expect.stringContaining("Music memory memory, revision 2"),
  });
  expect(f.staging.pending).toBe(false);
});

test("a user draft entered during recovery is never overwritten by pending staging", async () => {
  const f = fixture();
  f.model.setDraft({ id: null, kind: "decision", title: "User edits", text: "Keep this draft" });
  await finishBotsMemoryStaging(f.staging, () => true);
  expect(f.model.getState().draft.text).toBe("Keep this draft");
  expect(f.staging.pending).toBe(false);
});
