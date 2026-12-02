import { expect, test, vi } from "vitest";
import type { BotsResponsibilityPorts } from "../responsibilities/index.js";
import { createBotsResponsibilityDelivery } from "./index.js";

function fixture(attention = false) {
  const rows: Array<{ item: { type: string; message?: string } }> = [];
  let current = true;
  const check = () => {
    if (!current) throw new Error("REVOKED");
  };
  const append = vi.fn(async (_agentId, item) => {
    rows.push({ item });
  });
  const notify = vi.fn(async () => {});
  const read = vi.fn(async () => rows);
  const writer = createBotsResponsibilityDelivery({
    loaded: () => true,
    loadStoredHistory: async () => {},
    readCommitted: read,
    append,
    attention: notify,
  });
  const record = { id: "responsibility", target: { agentId: "agent" } } as Parameters<
    BotsResponsibilityPorts["delivery"]["deliver"]
  >[0];
  const update = {
    id: "update",
    digest: "digest",
    report: { summary: "No change", kind: "quiet" },
    attention,
  } as Parameters<BotsResponsibilityPorts["delivery"]["deliver"]>[1];
  const run = () => writer.delivery.deliver(record, update, async () => check(), check);
  return {
    rows,
    writer,
    append,
    notify,
    read,
    run,
    revoke: () => {
      current = false;
    },
  };
}

test("replayed and simultaneous quiet updates append one canonical receipt and no alert", async () => {
  const f = fixture();
  await Promise.all([f.run(), f.run(), f.run()]);
  expect(f.append).toHaveBeenCalledTimes(1);
  expect(f.notify).not.toHaveBeenCalled();
  expect(f.rows[0].item.message).toContain("[Bots update update:digest]");
});

test("meaningful attention follows the committed history barrier", async () => {
  const f = fixture(true);
  await f.run();
  expect(f.notify).toHaveBeenCalledOnce();
  expect(f.read).toHaveBeenCalledTimes(2);
  expect(f.append.mock.invocationCallOrder[0]).toBeLessThan(f.notify.mock.invocationCallOrder[0]);
});

test("revocation during committed-history read prevents append and outgoing attention", async () => {
  const f = fixture(true);
  f.read.mockImplementationOnce(async () => {
    f.revoke();
    return [];
  });
  await expect(f.run()).rejects.toThrow("REVOKED");
  expect(f.append).not.toHaveBeenCalled();
  expect(f.notify).not.toHaveBeenCalled();
});

test("missing commit acknowledgment retains uncertainty without attention", async () => {
  const f = fixture(true);
  f.read.mockImplementation(async () => []);
  await expect(f.run()).rejects.toThrow("SONG_RESPONSIBILITY_UNKNOWN");
  expect(f.notify).not.toHaveBeenCalled();
});

test("disposed writer cannot perform queued delivery", async () => {
  const f = fixture(true);
  f.writer.dispose();
  await expect(f.run()).rejects.toThrow("SONG_RESPONSIBILITY_UNAVAILABLE");
  expect(f.append).not.toHaveBeenCalled();
});

test.each(["Song", "Music"])(
  "a receipt written with the former %s marker is not appended again",
  async (former) => {
    const f = fixture(true);
    f.rows.push({
      item: { type: "notification", message: `No change\n\n[${former} update update:digest]` },
    });
    await f.run();
    expect(f.append).not.toHaveBeenCalled();
    expect(f.rows).toHaveLength(1);
    // Same single attention call as redelivering a receipt with the current marker.
    expect(f.notify).toHaveBeenCalledOnce();
  },
);
