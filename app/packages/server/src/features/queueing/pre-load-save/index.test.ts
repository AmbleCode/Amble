import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createPreLoadSaves, type PreLoadMessage } from "./index.js";

const message: PreLoadMessage = {
  agentId: "agent",
  messageId: "message",
  text: "Second question",
  attachments: [],
  fingerprint: "print",
  details: { taskMode: "plan" },
};

let directory: string;
let filePath: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "pre-load-save-"));
  filePath = join(directory, "pre-load-sends.json");
});
afterEach(() => rm(directory, { recursive: true, force: true }));

const saved = async () => JSON.parse(await readFile(filePath, "utf8")) as PreLoadMessage[];
const failOnError = (error: unknown) => {
  throw error;
};

test("the message is on disk while the chat loads and gone once it has", async () => {
  const saves = createPreLoadSaves(filePath, failOnError);

  await saves.during(message, async () => expect(await saved()).toEqual([message]));

  expect(await saved()).toEqual([]);
});

test("a chat that cannot load keeps no copy", async () => {
  const saves = createPreLoadSaves(filePath, failOnError);

  await expect(
    saves.during(message, async () => {
      throw new Error("history is broken");
    }),
  ).rejects.toThrow("history is broken");

  expect(await saved()).toEqual([]);
});

test("a message left by a stopped daemon returns as a held queue item with its task mode", async () => {
  let stop = () => {};
  const loading = new Promise<void>((resolve) => (stop = resolve));
  let entered = () => {};
  const started = new Promise<void>((resolve) => (entered = resolve));
  const first = createPreLoadSaves(filePath, failOnError);
  const unfinished = first.during(message, () => {
    entered();
    return loading;
  });
  await started;
  const enqueue = vi.fn(async () => ({ status: "inserted" }) as never);
  const record = vi.fn(async () => {});

  await createPreLoadSaves(filePath, failOnError).restore({ enqueue }, { record });

  expect(record).toHaveBeenCalledWith("agent", "message", { taskMode: "plan" });
  expect(enqueue).toHaveBeenCalledWith(
    expect.objectContaining({
      id: "message",
      recipientId: "agent",
      text: "Second question",
      fingerprint: "print",
      held: true,
      urgency: null,
    }),
  );
  expect(await saved()).toEqual([]);
  stop();
  await unfinished;
});

test("a message the queue refuses stays saved for the next start", async () => {
  const first = createPreLoadSaves(filePath, failOnError);
  let restored: Promise<void> = Promise.resolve();
  await first.during(message, async () => {
    const enqueue = vi.fn(async () => ({ status: "full", limit: 1 }) as never);
    restored = createPreLoadSaves(filePath, failOnError).restore(
      { enqueue },
      { record: async () => {} },
    );
    await restored;
    expect(await saved()).toEqual([message]);
  });
});
