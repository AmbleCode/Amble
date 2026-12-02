import { afterEach, expect, it, vi } from "vitest";
import { previewTestTransport } from "./preview-test-transport";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function enable() {
  vi.stubEnv("EXPO_PUBLIC_AMBLE_TEST_HOST_BRIDGE", "1");
  vi.stubEnv("EXPO_PUBLIC_AMBLE_TEST_METRO_PORT", "8086");
  vi.stubGlobal("window", { location: new URL("http://127.0.0.1:12345/") });
}
it("does not supply a fixture transport in ordinary builds", () => {
  expect(previewTestTransport("localhost:6770")).toBeUndefined();
});
it("sends ordered JSON over its own HTTP origin and fails uncertain writes without retry", async () => {
  enable();
  const operations: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, options: RequestInit) => {
      expect(_url).toBe("/__amble/test-session");
      const body = JSON.parse(String(options.body));
      operations.push(body.op);
      if (body.op === "open") return new Response(JSON.stringify({ token: "test-session" }));
      if (body.op === "send") throw new Error("Lost response after dispatch");
      if (body.op === "close") return new Response(JSON.stringify({ closed: true }));
      return new Promise<Response>((_resolve, reject) =>
        options.signal?.addEventListener("abort", () => reject(new Error("aborted")), {
          once: true,
        }),
      );
    }),
  );
  const transport = previewTestTransport("localhost:12345")!({ url: "ignored" });
  const open = vi.fn(() => transport.send("hello"));
  const close = vi.fn();
  const error = vi.fn();
  transport.onOpen(open);
  transport.onClose(close);
  transport.onError(error);
  await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(open).toHaveBeenCalledOnce();
  expect(error).toHaveBeenCalledOnce();
  expect(operations.filter((op) => op === "send")).toHaveLength(1);
  expect(operations.slice(0, 2)).toEqual(["open", "send"]);
  expect(() => transport.send("late")).toThrow(/FRAME_DENIED/);
});
