import { expect, it, vi } from "vitest";
import { previewWithOriginalBytes } from "./decoded-member";
it("captures the exact original bytes through one existing read", async () => {
  const bytes = new Uint8Array([239, 187, 191, 65]);
  const member = { path: "x.txt", size: 4, directory: false, read: vi.fn(async () => bytes) };
  const result = await previewWithOriginalBytes(
    member,
    async (wrapped) => {
      await wrapped.read();
      return { kind: "text", text: "A" };
    },
    () => true,
  );
  expect(result.bytes).toBe(bytes);
  expect(member.read).toHaveBeenCalledTimes(1);
});
it("drops bytes if selection is replaced while previewing", async () => {
  let active = true;
  const bytes = new Uint8Array([65]);
  const result = await previewWithOriginalBytes(
    { path: "x.txt", size: 1, directory: false, read: async () => bytes },
    async (wrapped) => {
      await wrapped.read();
      active = false;
      return { kind: "text", text: "A" };
    },
    () => active,
  );
  expect(result.bytes).toBeUndefined();
});
it("never offers incomplete or directory bytes", async () => {
  for (const directory of [false, true]) {
    const result = await previewWithOriginalBytes(
      { path: "x.txt", size: 2, directory, read: async () => new Uint8Array([65]) },
      async (wrapped) => {
        await wrapped.read();
        return { kind: "text", text: "A" };
      },
      () => true,
    );
    expect(result.bytes).toBeUndefined();
  }
});
