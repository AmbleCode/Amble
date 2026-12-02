import { describe, expect, it } from "vitest";
import { createAssistantImageAcquisitionCache } from "@/assistant-image/acquisition-cache";
import { createMarkdownImageLeases } from "./image-acquisition";

describe("Markdown image acquisition lifetime", () => {
  it("retains a pending image through cache pressure until its renderer releases it", async () => {
    const released: string[] = [];
    const cache = createAssistantImageAcquisitionCache<string>({
      capacity: 1,
      onRetain: (value) => () => released.push(value),
    });
    const owner = createMarkdownImageLeases(cache);
    let complete!: (value: string) => void;
    const first = owner.acquire(
      "first",
      () =>
        new Promise<string>((resolve) => {
          complete = resolve;
        }),
    );
    const second = owner.acquire("second", async () => "second-url");
    await second;
    complete("first-url");
    await first;
    expect(cache.peek("first")).toBe("first-url");
    expect(released).toEqual([]);
    owner.releaseExcept(new Set(["second"]));
    expect(released).toEqual(["first-url"]);
    owner.dispose();
  });
  it("retries a failed acquisition without retaining the failed lease", async () => {
    const cache = createAssistantImageAcquisitionCache<string>({ capacity: 1 });
    const owner = createMarkdownImageLeases(cache);
    await expect(
      owner.acquire("image", async () => {
        throw new Error("denied");
      }),
    ).rejects.toThrow("denied");
    await expect(owner.acquire("image", async () => "current-url")).resolves.toBe("current-url");
    owner.dispose();
  });
});
