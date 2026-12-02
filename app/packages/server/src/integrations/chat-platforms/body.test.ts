import { expect, it } from "vitest";
import { readPlatformText } from "./body.js";
it("rejects oversized bodies before buffering beyond the platform cap", async () => {
  await expect(
    readPlatformText(new Response("x".repeat(65_537)), new AbortController().signal),
  ).rejects.toThrow("CHANNEL_PLATFORM_BODY_INVALID");
});
it("aborts a stalled stream without waiting on a hanging cancellation hook", async () => {
  const controller = new AbortController();
  const pending = readPlatformText(
    new Response(new ReadableStream({ cancel: () => new Promise(() => undefined) })),
    controller.signal,
  );
  controller.abort(new Error("fixture canceled"));
  await expect(pending).rejects.toThrow("fixture canceled");
});
