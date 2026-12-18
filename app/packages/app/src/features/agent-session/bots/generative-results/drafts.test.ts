import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/navigation/pending-input/drafts/persistence", () => ({
  PENDING_DRAFT_TTL_MS: 24 * 60 * 60 * 1000,
  PENDING_DRAFT_MAX_RECORDS: 32,
}));
vi.mock("@/storage/validated-storage", () => ({
  readValidatedJson: async (
    storage: { getItem(key: string): Promise<string | null> },
    key: string,
    schema: { parse(value: unknown): unknown },
  ) => {
    const raw = await storage.getItem(key);
    return raw === null ? null : schema.parse(JSON.parse(raw));
  },
}));

const { createFormDraftJournal } = await import("./drafts");

function device() {
  const data = new Map<string, string>();
  return {
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => void data.set(key, value),
    removeItem: async (key: string) => void data.delete(key),
  };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
afterEach(() => vi.useRealTimers());

describe("Bot form drafts", () => {
  it("survives scrolling away (memory) and a reload (device storage)", async () => {
    const storage = device();
    const first = createFormDraftJournal(storage)("form", null);
    first.save({ city: "Vie" });
    expect(first.peek()).toEqual({ city: "Vie" });
    first.flush();
    await settle();
    const reloaded = createFormDraftJournal(storage)("form", null);
    expect((await reloaded.load())?.values).toEqual({ city: "Vie" });
  });

  it("reads what another device left on the host, and prefers the newest", async () => {
    let now = 100_000;
    const remote = {
      get: async () => ({ values: { city: "Graz" }, at: 90_000 }),
      set: vi.fn(async () => undefined),
    };
    const drafts = createFormDraftJournal(device(), () => now)("form", remote);
    expect((await drafts.load())?.values).toEqual({ city: "Graz" });
    now = 110_000;
    drafts.save({ city: "Linz" });
    drafts.flush();
    expect((await drafts.load())?.values).toEqual({ city: "Linz" });
  });

  it("sends one host write after typing stops", async () => {
    vi.useFakeTimers();
    const set = vi.fn(async () => undefined);
    const drafts = createFormDraftJournal(device())("form", { get: async () => null, set });
    drafts.save({ city: "V" });
    drafts.save({ city: "Vi" });
    await vi.advanceTimersByTimeAsync(600);
    expect(set.mock.calls).toEqual([[{ city: "Vi" }]]);
  });

  it("removes the draft once answered, cancelling a waiting save", async () => {
    const storage = device();
    const set = vi.fn(async () => undefined);
    const drafts = createFormDraftJournal(storage)("form", { get: async () => null, set });
    drafts.save({ city: "Vie" });
    drafts.save(null);
    await settle();
    expect(set.mock.calls).toEqual([[null]]);
    expect(await drafts.load()).toBeNull();
  });

  it("drops a draft after 24 hours, and survives a host that fails", async () => {
    let now = 1_000;
    const failing = {
      get: () => Promise.reject(new Error("offline")),
      set: () => Promise.reject(new Error("offline")),
    };
    const drafts = createFormDraftJournal(device(), () => now)("form", failing);
    drafts.save({ city: "Vie" });
    drafts.flush();
    expect((await drafts.load())?.values).toEqual({ city: "Vie" });
    now += 24 * 60 * 60 * 1000;
    expect(await drafts.load()).toBeNull();
  });
});
