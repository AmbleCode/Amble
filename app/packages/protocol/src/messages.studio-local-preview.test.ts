import { expect, test } from "vitest";
import { ServerInfoStatusPayloadSchema } from "./messages.js";

test("Studio IPC metadata is optional and validates a public key without granting authority", () => {
  const legacy = { status: "server_info", serverId: "host", features: {} };
  expect(ServerInfoStatusPayloadSchema.parse(legacy).studioLocalPreview).toBeUndefined();
  const publicKey = "a".repeat(43) + "=";
  expect(
    ServerInfoStatusPayloadSchema.parse({
      ...legacy,
      studioLocalPreview: { daemonPublicKeyB64: publicKey, rendered: false },
    }).studioLocalPreview,
  ).toEqual({ daemonPublicKeyB64: publicKey, rendered: false });
  expect(
    ServerInfoStatusPayloadSchema.safeParse({
      ...legacy,
      studioLocalPreview: { daemonPublicKeyB64: "invalid", rendered: true },
    }).success,
  ).toBe(false);
  expect(
    ServerInfoStatusPayloadSchema.safeParse({
      ...legacy,
      studioLocalPreview: { daemonPublicKeyB64: publicKey, rendered: true, proof: "private" },
    }).success,
  ).toBe(false);
});
