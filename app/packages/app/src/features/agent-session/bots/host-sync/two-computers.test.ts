import { afterEach, expect, test, vi } from "vitest";
import type {
  SongBotDocument,
  SongBotsRequest,
  SongBotsResult,
} from "@getpaseo/protocol/song-bots";
import { emptyDotsData } from "../model";
import { createDotsRepository, DOTS_STORAGE_KEY } from "../repository";
import { createHostSyncController, type HostSyncCache } from "./controller";
import { deviceDocument, documentIds, emptyHostDocument } from "./document";
import { createBotsOwnership } from "./ownership";

const bot = (id: string, home: string, name = id) => ({
  id,
  name,
  instructions: "x",
  spaceId: null,
  computerBinding: { serverId: home, workspaceId: null, source: null },
});
const holding = (...bots: ReturnType<typeof bot>[]): SongBotDocument => ({
  ...emptyHostDocument(),
  bots,
});

function computer(document: SongBotDocument) {
  let state = { type: "document" as const, generation: 1, document };
  return {
    request: async (input: SongBotsRequest): Promise<SongBotsResult> => {
      if (input.action === "save") {
        if (input.expectedGeneration !== state.generation)
          return { type: "conflict", generation: state.generation };
        state = {
          type: "document",
          generation: state.generation + 1,
          document: structuredClone(input.document),
        };
      }
      return structuredClone(state);
    },
    names: () => state.document.bots.map((row) => row.name).sort(),
    generation: () => state.generation,
    change(next: SongBotDocument) {
      state = { type: "document", generation: state.generation + 1, document: next };
    },
  };
}

interface Upgrade {
  data: unknown;
  synced: Record<string, SongBotDocument>;
}
async function device(computers: Record<string, ReturnType<typeof computer>>, upgrade?: Upgrade) {
  vi.useFakeTimers();
  const values = new Map([[DOTS_STORAGE_KEY, JSON.stringify(upgrade?.data ?? emptyDotsData())]]);
  const repository = createDotsRepository({
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => {
      values.set(key, value);
    },
    removeItem: async (key) => {
      values.delete(key);
    },
  });
  await repository.load();
  const ownership = createBotsOwnership({
    computers: () => Object.keys(computers),
    claims: new Map(),
  });
  const controllers = Object.entries(computers).map(([serverId, host]) => {
    const synced = upgrade?.synced[serverId];
    let cache: HostSyncCache | null = synced
      ? {
          generation: 0,
          document: synced,
          tracked: documentIds(deviceDocument(repository.getSnapshot().data)),
          migrated: true,
        }
      : null;
    let adopted = false;
    return createHostSyncController({
      repository,
      serverId,
      owns: ownership(serverId),
      adoption: {
        needed: async () => !adopted,
        backup: async () => {},
        done: async () => {
          adopted = true;
        },
      },
      current: () => true,
      request: host.request,
      load: async () => cache,
      save: async (next) => {
        cache = structuredClone(next);
      },
      backup: async () => {},
    });
  });
  for (const controller of controllers) await controller.start();
  const settle = () => vi.advanceTimersByTimeAsync(40_000);
  await settle();
  const names = () =>
    repository
      .getSnapshot()
      .data.dots.map((row) => row.name)
      .sort();
  return { repository, settle, names, close: () => controllers.forEach((c) => c.close()) };
}

afterEach(() => {
  vi.useRealTimers();
});

test("never copies one computer's Bots to another", async () => {
  const desktop = computer(holding(bot("a", "desktop")));
  const laptop = computer(holding(bot("b", "laptop")));
  const app = await device({ desktop, laptop });
  expect(app.names()).toEqual(["a", "b"]);
  expect(desktop.names()).toEqual(["a"]);
  expect(laptop.names()).toEqual(["b"]);
  app.close();
});

test("ignores another computer's leftover copy, and leaves it where it is", async () => {
  const desktop = computer(holding(bot("a", "desktop", "current")));
  const laptop = computer(holding(bot("a", "desktop", "stale"), bot("gone", "desktop", "removed")));
  const app = await device({ laptop, desktop });
  expect(app.names()).toEqual(["current"]);
  expect(desktop.names()).toEqual(["current"]);
  expect(laptop.names()).toEqual(["removed", "stale"]);
  expect(laptop.generation()).toBe(1);
  app.close();
});

test("follows additions, renames and removals on the owning computer only", async () => {
  const desktop = computer(holding(bot("a", "desktop"), bot("b", "desktop")));
  const laptop = computer(holding(bot("a", "desktop"), bot("b", "desktop")));
  const app = await device({ desktop, laptop });
  desktop.change(holding(bot("a", "desktop", "renamed"), bot("c", "desktop")));
  await app.settle();
  expect(app.names()).toEqual(["c", "renamed"]);
  expect(desktop.names()).toEqual(["c", "renamed"]);
  expect(laptop.names()).toEqual(["a", "b"]);
  app.close();
});

test("sends this device's edits and removals only to the owning computer", async () => {
  const desktop = computer(holding(bot("a", "desktop"), bot("b", "desktop")));
  const laptop = computer(holding(bot("a", "desktop"), bot("c", "laptop")));
  const app = await device({ desktop, laptop });
  app.repository.change((data) => ({
    ...data,
    dots: data.dots
      .filter((row) => row.id !== "b")
      .map((row) => (row.id === "a" ? Object.assign({}, row, { name: "edited" }) : row)),
  }));
  await app.settle();
  expect(app.names()).toEqual(["c", "edited"]);
  expect(desktop.names()).toEqual(["edited"]);
  expect(laptop.names()).toEqual(["a", "c"]);
  app.close();
});

test("keeps a Bot the person moves to another computer", async () => {
  const desktop = computer(holding(bot("a", "desktop")));
  const laptop = computer(holding(bot("c", "laptop")));
  const app = await device({ desktop, laptop });
  app.repository.change((data) => ({
    ...data,
    dots: data.dots.map((row) =>
      row.id === "a"
        ? { ...row, computerBinding: { serverId: "laptop", workspaceId: null, source: null } }
        : row,
    ),
  }));
  await app.settle();
  expect(app.names()).toEqual(["a", "c"]);
  expect(laptop.names()).toEqual(["a", "c"]);
  app.close();
});

test("resets a device that held merged copies to what each computer has", async () => {
  const current = holding(bot("a", "desktop", "current"));
  const leftover = holding(bot("a", "desktop", "stale"), bot("gone", "desktop", "removed"));
  const app = await device(
    { laptop: computer(leftover), desktop: computer(current) },
    {
      data: { ...emptyDotsData(), dots: leftover.bots },
      synced: { desktop: current, laptop: leftover },
    },
  );
  expect(app.names()).toEqual(["current"]);
  app.close();
});
