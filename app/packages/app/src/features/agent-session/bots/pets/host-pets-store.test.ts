import { describe, expect, it, vi } from "vitest";
import type { SongPetEntry, SongPetsRequest, SongPetsResult } from "@getpaseo/protocol/song-pets";
import type { CustomPetRecord } from "./custom-pets";
import {
  createHostPetsStore,
  type HostPetsDependencies,
  type PetLibraryClient,
} from "./host-pets-store";

const REV_A = "a".repeat(64);
const REV_B = "b".repeat(64);

function entry(id: string, revision = REV_A): SongPetEntry {
  return {
    id,
    name: `Pet ${id}`,
    mime: "image/png",
    width: 1536,
    height: 1872,
    bytes: 10,
    revision,
    createdAt: 1,
  };
}
function record(id: string): CustomPetRecord {
  return { id, name: `Pet ${id}`, createdAt: 1, width: 1536, height: 1872, bytes: 10 };
}

/** An in-memory host: the shape of the real library without the transport. */
function fakeHost(initial: SongPetEntry[] = []) {
  const pets = new Map(initial.map((pet) => [pet.id, pet]));
  const calls: SongPetsRequest[] = [];
  const state = { down: false };
  const client: PetLibraryClient = {
    async songPets(request): Promise<SongPetsResult> {
      calls.push(request);
      if (state.down) throw new Error("SONG_PETS_UNAVAILABLE");
      if (request.action === "list") return { type: "list", pets: [...pets.values()] };
      if (request.action === "put") {
        const saved = { ...entry(request.id), name: request.name, revision: REV_B };
        pets.set(request.id, saved);
        return { type: "saved", pet: saved };
      }
      if (request.action === "remove") {
        pets.delete(request.id);
        return { type: "removed", id: request.id };
      }
      const pet = pets.get(request.id);
      if (!pet) throw new Error("SONG_PETS_NOT_FOUND");
      return { type: "pet", pet, data: "QUJD" };
    },
  };
  return { client, pets, calls, state };
}

function setup(
  local: CustomPetRecord[] = [],
  synced: Record<string, string[]> = {},
  { download = false }: { download?: boolean } = {},
) {
  const held = new Map(local.map((value) => [value.id, value]));
  const saved = { ...synced };
  const removeLocal = vi.fn(async (id: string) => {
    held.delete(id);
  });
  let counter = 0;
  const urls = { created: [] as string[], revoked: [] as string[] };
  const deps: HostPetsDependencies = {
    local: {
      list: async () =>
        [...held.values()].map((value) => ({
          record: value,
          blob: new Blob(["x"], { type: "image/png" }),
        })),
      removeLocal,
      ...(download
        ? {
            saveLocal: async (value: CustomPetRecord) => {
              held.set(value.id, value);
            },
          }
        : {}),
    },
    encode: async () => "QUJD",
    decode: (_data, mime) => new Blob(["x"], { type: mime }),
    createUrl: () => {
      counter += 1;
      urls.created.push(`blob:${counter}`);
      return `blob:${counter}`;
    },
    revokeUrl: (url) => urls.revoked.push(url),
    loadSynced: async (serverId) => saved[serverId] ?? [],
    saveSynced: async (serverId, ids) => {
      saved[serverId] = [...ids];
    },
  };
  return { store: createHostPetsStore(deps), removeLocal, saved, urls, held };
}

describe("keeping a computer's pets on this device", () => {
  it("downloads a pet only the computer holds, and remembers it as synced", async () => {
    const host = fakeHost([entry("theirs")]);
    const { store, held, saved } = setup([], {}, { download: true });
    await store.getState().attach("h", host.client);
    expect(held.has("theirs")).toBe(true);
    expect(saved.h).toEqual(["theirs"]);
  });
  it("does not download when this device has no local pet storage", async () => {
    const host = fakeHost([entry("theirs")]);
    const { store, held } = setup();
    await store.getState().attach("h", host.client);
    expect(held.size).toBe(0);
    expect(host.calls.some((call) => call.action === "get")).toBe(false);
  });
  it("keeps going when one sheet cannot be fetched", async () => {
    const host = fakeHost([entry("a"), entry("b")]);
    const original = host.client.songPets.bind(host.client);
    host.client.songPets = async (request) => {
      if (request.action === "get" && request.id === "a") throw new Error("SONG_PETS_UNAVAILABLE");
      return original(request);
    };
    const { store, held } = setup([], {}, { download: true });
    await store.getState().attach("h", host.client);
    expect([...held.keys()]).toEqual(["b"]);
  });
});

describe("attaching a host", () => {
  it("lists what the computer keeps", async () => {
    const host = fakeHost([entry("one")]);
    const { store } = setup();
    await store.getState().attach("h", host.client);
    expect(store.getState().hosts.h.entries.map((pet) => pet.id)).toEqual(["one"]);
    expect(store.getState().hosts.h.ready).toBe(true);
  });
  it("copies pets only this device has, and remembers them as synced", async () => {
    const host = fakeHost();
    const { store, saved } = setup([record("mine")]);
    await store.getState().attach("h", host.client);
    expect(host.pets.has("mine")).toBe(true);
    expect(saved.h).toEqual(["mine"]);
    expect(store.getState().hosts.h.entries.map((pet) => pet.id)).toEqual(["mine"]);
  });
  it("drops a local pet that was removed from the computer on another device", async () => {
    const host = fakeHost();
    const { store, removeLocal, saved } = setup([record("gone")], { h: ["gone"] });
    await store.getState().attach("h", host.client);
    expect(removeLocal).toHaveBeenCalledWith("gone");
    expect(host.pets.has("gone")).toBe(false);
    expect(saved.h).toEqual([]);
  });
  it("leaves everything alone when the computer cannot be reached", async () => {
    const host = fakeHost();
    host.state.down = true;
    const { store, removeLocal } = setup([record("mine")], { h: ["mine"] });
    await store.getState().attach("h", host.client);
    expect(removeLocal).not.toHaveBeenCalled();
    expect(store.getState().hosts.h.ready).toBe(false);
  });
  it("retries an upload that failed the next time it attaches", async () => {
    const host = fakeHost();
    const original = host.client.songPets;
    let fail = true;
    host.client.songPets = async (request) => {
      if (request.action === "put" && fail) throw new Error("SONG_PETS_UNAVAILABLE");
      return original(request);
    };
    const { store, saved } = setup([record("mine")]);
    await store.getState().attach("h", host.client);
    expect(host.pets.has("mine")).toBe(false);
    expect(saved.h).toEqual([]);
    fail = false;
    await store.getState().refresh("h");
    expect(host.pets.has("mine")).toBe(true);
  });
  it("forgets a host that is detached", async () => {
    const host = fakeHost([entry("one")]);
    const { store } = setup();
    await store.getState().attach("h", host.client);
    store.getState().detach("h");
    expect(store.getState().hosts).toEqual({});
  });
});

describe("sheets", () => {
  it("fetches a sheet once per revision and shares one request", async () => {
    const host = fakeHost([entry("one")]);
    const { store } = setup();
    await store.getState().attach("h", host.client);
    const [a, b] = await Promise.all([
      store.getState().ensureSheet("one"),
      store.getState().ensureSheet("one"),
    ]);
    expect(a).toBe(b);
    expect(await store.getState().ensureSheet("one")).toBe(a);
    expect(host.calls.filter((call) => call.action === "get")).toHaveLength(1);
  });
  it("fetches again and frees the old image when the sheet changes", async () => {
    const host = fakeHost([entry("one")]);
    const { store, urls } = setup();
    await store.getState().attach("h", host.client);
    const first = await store.getState().ensureSheet("one");
    host.pets.set("one", entry("one", REV_B));
    await store.getState().refresh("h");
    const second = await store.getState().ensureSheet("one");
    expect(second).not.toBe(first);
    expect(urls.revoked).toEqual([first]);
  });
  it("returns null for a pet no computer has, and when the fetch fails", async () => {
    const host = fakeHost([entry("one")]);
    const { store } = setup();
    await store.getState().attach("h", host.client);
    expect(await store.getState().ensureSheet("nope")).toBeNull();
    host.state.down = true;
    expect(await store.getState().ensureSheet("one")).toBeNull();
  });
});

describe("importing and removing", () => {
  it("copies a new import to every attached computer", async () => {
    const one = fakeHost();
    const two = fakeHost();
    const { store } = setup();
    await store.getState().attach("one", one.client);
    await store.getState().attach("two", two.client);
    await store.getState().upload(record("new"), new Blob(["x"], { type: "image/png" }));
    expect(one.pets.has("new")).toBe(true);
    expect(two.pets.has("new")).toBe(true);
  });
  it("removes a pet from every computer and frees its image", async () => {
    const one = fakeHost([entry("p")]);
    const two = fakeHost([entry("p")]);
    const { store, urls } = setup();
    await store.getState().attach("one", one.client);
    await store.getState().attach("two", two.client);
    const url = await store.getState().ensureSheet("p");
    await store.getState().removeEverywhere("p");
    expect(one.pets.size + two.pets.size).toBe(0);
    expect(urls.revoked).toEqual([url]);
    expect(store.getState().sheets.p).toBeUndefined();
  });
  it("keeps offering a pet on a computer it could not be removed from", async () => {
    const host = fakeHost([entry("p")]);
    const { store } = setup();
    await store.getState().attach("h", host.client);
    host.state.down = true;
    await store.getState().removeEverywhere("p");
    expect(store.getState().hosts.h.entries.map((pet) => pet.id)).toEqual(["p"]);
  });
});
