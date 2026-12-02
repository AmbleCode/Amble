import { expect, test } from "vitest";
import { DeveloperScopeSchema } from "@getpaseo/protocol/developer-access";
import { exchange } from "./encrypted-relay.js";

function responseChannel(response: string): Parameters<typeof exchange>[0] {
  let receive: (data: string) => void = () => {};
  return {
    message: (listener) => {
      receive = listener;
      return () => {};
    },
    closed: () => () => {},
    send: async () => {
      queueMicrotask(() => receive(response));
    },
    close: () => {},
  } as Parameters<typeof exchange>[0];
}

test("developer enrollment accepts a maximum escaped project scope only with its bounded opt-in", async () => {
  const developer = DeveloperScopeSchema.parse({
    principalId: "developer",
    projectIds: Array.from({ length: 64 }, (_, index) =>
      String.fromCharCode(index % 32).repeat(128),
    ),
  });
  const response = JSON.stringify({ developer });
  expect(response.length).toBeGreaterThan(4096);
  expect(response.length).toBeLessThan(65536);
  await expect(
    exchange(responseChannel(response), {}, { maxResponseChars: 65536 }),
  ).resolves.toEqual({ developer });
  await expect(exchange(responseChannel(response), {})).rejects.toThrow("PREVIEW_RESPONSE_INVALID");
});

test("developer response limit rejects overbound content and an unbounded option", async () => {
  await expect(
    exchange(responseChannel(JSON.stringify("x".repeat(65536))), {}, { maxResponseChars: 65536 }),
  ).rejects.toThrow("PREVIEW_RESPONSE_INVALID");
  await expect(exchange(responseChannel("{}"), {}, { maxResponseChars: 65537 })).rejects.toThrow(
    "PREVIEW_RESPONSE_LIMIT_INVALID",
  );
});

function closingChannel() {
  let closed!: (code: number) => void;
  const channel = {
    message: () => () => {},
    closed: (listener: (code: number) => void) => {
      closed = listener;
      return () => {};
    },
    send: async () => {},
    close: () => {},
  } as Parameters<typeof exchange>[0];
  return { channel, close: (code: number) => closed(code) };
}

test("a bare close reports disconnection while version mismatch stays explicit", async () => {
  // The host reuses 4003 for revocation, denial, paid-required, and listener
  // withdrawal, so the numeric code alone must not claim any of them.
  const ambiguous = closingChannel();
  const pending = exchange(ambiguous.channel, {});
  ambiguous.close(4003);
  await expect(pending).rejects.toThrow("PREVIEW_DISCONNECTED");
  const stale = closingChannel();
  const outdated = exchange(stale.channel, {});
  stale.close(4004);
  await expect(outdated).rejects.toThrow("E2EE_UPDATE_REQUIRED");
});
