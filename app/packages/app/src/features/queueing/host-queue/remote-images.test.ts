import { describe, expect, it, vi } from "vitest";
import { loadHostImages } from "./remote-images";

const target = { serverId: "host", agentId: "agent", count: 2 };

describe("loadHostImages", () => {
  it("fetches each image once and reuses it", async () => {
    const getQueuedAgentImage = vi.fn(async (_agent: string, _message: string, index: number) => ({
      data: `bytes${index}`,
      mimeType: "image/png",
    }));
    const input = { ...target, messageId: "one", client: { getQueuedAgentImage } };
    const expected = ["data:image/png;base64,bytes0", "data:image/png;base64,bytes1"];
    expect(await loadHostImages(input)).toEqual(expected);
    expect(await loadHostImages(input)).toEqual(expected);
    expect(getQueuedAgentImage).toHaveBeenCalledTimes(2);
  });

  it("tries again after a failure", async () => {
    const getQueuedAgentImage = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(null);
    const input = { ...target, messageId: "two", client: { getQueuedAgentImage } };
    await expect(loadHostImages(input)).rejects.toThrow("offline");
    await expect(loadHostImages(input)).resolves.toEqual([]);
  });
});
