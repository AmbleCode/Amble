import { writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { FileBotLookStore } from "./store.js";
import { BotLookService, type BotLookPersistence } from "./service.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const owner = { actor: "owner", current: () => true };
const temporaryRoots: string[] = [];
afterEach(async () => {
  for (const directory of temporaryRoots.splice(0)) {
    if (
      path.dirname(directory) !== path.resolve(os.tmpdir()) ||
      !path.basename(directory).startsWith("amble-bot-look-service-test-")
    )
      throw new Error("Unexpected test cleanup target");
    await removeTempDir(directory);
  }
});

function memory(initial: string | null = null) {
  let value = initial;
  const ports = {
    load: vi.fn(async () => value),
    save: vi.fn(async (next: string) => {
      value = next;
    }),
  };
  return { ports, service: new BotLookService(ports), current: () => value };
}

test("the Owner reads and writes the computer's look", async () => {
  const f = memory();
  expect(await f.service.execute(owner, { action: "look" })).toEqual({
    type: "look",
    look: null,
  });
  expect(await f.service.execute(owner, { action: "set_look", look: "orb" })).toEqual({
    type: "look",
    look: "orb",
  });
  expect(await f.service.execute(owner, { action: "look" })).toEqual({
    type: "look",
    look: "orb",
  });
  expect(f.ports.save).toHaveBeenCalledOnce();
});

test.each(["viewer", "agent"])("a %s is denied before the store is read", async (actor) => {
  const f = memory("orb");
  await expect(
    f.service.execute({ actor, current: () => true }, { action: "look" }),
  ).rejects.toThrow("BOTS_DENIED");
  await expect(
    f.service.execute({ actor, current: () => true }, { action: "set_look", look: "pet" }),
  ).rejects.toThrow("BOTS_DENIED");
  expect(f.ports.load).not.toHaveBeenCalled();
  expect(f.ports.save).not.toHaveBeenCalled();
});

test("a lost session denies a read and a write", async () => {
  let allowed = true;
  const persistence: BotLookPersistence = {
    load: async () => {
      allowed = false;
      return "orb";
    },
    save: async () => undefined,
  };
  const service = new BotLookService(persistence);
  await expect(
    service.execute({ actor: "owner", current: () => allowed }, { action: "look" }),
  ).rejects.toThrow("BOTS_DENIED");
  await expect(
    service.execute({ actor: "owner", current: () => false }, { action: "set_look", look: "orb" }),
  ).rejects.toThrow("BOTS_DENIED");
});

test("an aborted session cannot read or publish", async () => {
  const f = memory("orb");
  const controller = new AbortController();
  controller.abort();
  await expect(f.service.execute(owner, { action: "look" }, controller.signal)).rejects.toThrow(
    "BOTS_DENIED",
  );
  expect(f.ports.load).not.toHaveBeenCalled();
});

test("only the two look actions are accepted", async () => {
  const f = memory();
  for (const input of [
    { action: "get" },
    { action: "save", expectedGeneration: 0, document: {} },
    { action: "set_look", look: "" },
    { action: "set_look", look: "x".repeat(65) },
    { action: "look", look: "orb" },
    { action: "unknown" },
  ]) {
    await expect(f.service.execute(owner, input)).rejects.toThrow("BOTS_INVALID");
  }
  expect(f.ports.save).not.toHaveBeenCalled();
});

test("a storage failure is a typed unavailable, never a changed value", async () => {
  const service = new BotLookService({
    load: async () => {
      throw new Error("disk text that must not escape");
    },
    save: async () => {
      throw new Error("disk text that must not escape");
    },
  });
  await expect(service.execute(owner, { action: "look" })).rejects.toThrow("BOTS_UNAVAILABLE");
  await expect(service.execute(owner, { action: "set_look", look: "orb" })).rejects.toThrow(
    "BOTS_UNAVAILABLE",
  );
});

test("writes are serialized and a later write wins", async () => {
  let value: string | null = null;
  let inFlight = 0;
  const service = new BotLookService({
    load: async () => value,
    save: async (next) => {
      inFlight += 1;
      expect(inFlight).toBe(1);
      await new Promise((resolve) => setTimeout(resolve, 1));
      value = next;
      inFlight -= 1;
    },
  });
  await Promise.all([
    service.execute(owner, { action: "set_look", look: "orb" }),
    service.execute(owner, { action: "set_look", look: "pet" }),
  ]);
  expect(value).toBe("pet");
});

test("an unreadable file reads as no look and still lets the Owner choose a new one", async () => {
  const directory = await createTempDir("amble-bot-look-service-test-", { cleanup: "manual" });
  temporaryRoots.push(directory);
  await writeFile(path.join(directory, "look.json"), "{broken", "utf8");
  const service = new BotLookService(new FileBotLookStore(directory));
  expect(await service.execute(owner, { action: "look" })).toEqual({
    type: "look",
    look: null,
  });
  await expect(service.execute(owner, { action: "set_look", look: "orb" })).resolves.toEqual({
    type: "look",
    look: "orb",
  });
  const next = new BotLookService(new FileBotLookStore(directory));
  expect(await next.execute(owner, { action: "look" })).toEqual({
    type: "look",
    look: "orb",
  });
});
