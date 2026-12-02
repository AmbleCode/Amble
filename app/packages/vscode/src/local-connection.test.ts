import { expect, it, vi } from "vitest";
import { resolveLocalConnection } from "./local-connection";

it("uses only the running host's explicit IPC target with its matched owner proof", async () => {
  const readInstance = vi.fn(async () => ({ listen: "pipe://local-pipe" }));
  const readCredential = vi.fn(() => "proof");
  const input = await resolveLocalConnection("approved-home", {
    readInstance: readInstance as never,
    readCredential,
  });
  expect(input).toEqual({
    url: "ws://localhost/ws",
    local: { home: "approved-home", listen: "pipe://local-pipe", socketPath: "local-pipe" },
  });
  expect(readCredential).toHaveBeenCalledWith("approved-home", "pipe://local-pipe");
});

it("refuses TCP, a stopped host and absent matching owner proof", async () => {
  for (const [instance, proof] of [
    [{ listen: "127.0.0.1:6768" }, "proof"],
    [null, "proof"],
    [{ listen: "unix:///tmp/local.sock" }, null],
  ] as const) {
    await expect(
      resolveLocalConnection("home", {
        readInstance: vi.fn(async () => instance) as never,
        readCredential: vi.fn(() => proof),
      }),
    ).rejects.toThrow(/AMBLE_LOCAL_/);
  }
});
