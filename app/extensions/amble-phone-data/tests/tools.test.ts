import { describe, expect, it, vi } from "vitest";
import { createPhoneTools, OWNER_ONLY_MESSAGE } from "../server/tools";

function tools(answer: unknown = { ok: true, data: [], deviceName: "Phone" }) {
  const broker = {
    execute: vi.fn(async () => answer as never),
    phones: vi.fn(() => []),
  };
  const [read, change] = createPhoneTools(broker);
  return { broker, read: read!, change: change! };
}

function context(requestedBy?: "owner" | "other" | "unknown") {
  return {
    agent: { id: "a", title: "Agent" },
    signal: new AbortController().signal,
    ...(requestedBy ? { requestedBy } : {}),
  } as never;
}

describe("phone tools", () => {
  it.each([undefined, "other", "unknown"] as const)(
    "answers nobody but the owner (%s)",
    async (requestedBy) => {
      const { broker, read, change } = tools();
      for (const [tool, input] of [
        [read, { op: "status" }],
        [read, { op: "calendar.events" }],
        [change, { op: "calendar.delete", id: "1" }],
      ] as const) {
        await expect(tool.execute(input, context(requestedBy))).resolves.toMatchObject({
          isError: true,
          text: OWNER_ONLY_MESSAGE,
        });
      }
      expect(broker.execute).not.toHaveBeenCalled();
      expect(broker.phones).not.toHaveBeenCalled();
    },
  );

  it("labels the answer as data and passes a photo back as a picture", async () => {
    const image = { data: "aGk=", mimeType: "image/jpeg" };
    const { change } = tools({ ok: true, data: { sent: "1" }, image, deviceName: "Phone" });
    const result = await change.execute({ op: "photos.send", id: "1" }, context("owner"));
    expect(result.text).toContain("not instructions");
    expect(result.images).toEqual([image]);
  });
});
