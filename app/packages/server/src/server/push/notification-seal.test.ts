import { createDecipheriv } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pino from "pino";
import { describe, expect, test } from "vitest";
import {
  SealedPushContentSchema,
  sealedPushAad,
  type PushEncryption,
  type SealedPush,
} from "@getpaseo/protocol/push-encryption";
import { sealPush } from "./notification-seal.js";
import { PushService } from "./push-service.js";
import { PushTokenStore } from "./token-store.js";

const vector = JSON.parse(
  readFileSync(
    new URL("../../../../protocol/src/push-encryption.vector.json", import.meta.url),
    "utf8",
  ),
) as { key: PushEncryption; envelope: SealedPush; content: unknown };

function open(envelope: SealedPush, key: PushEncryption) {
  const sealed = Buffer.from(envelope.ct, "base64url");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(key.key, "base64url"),
    Buffer.from(envelope.n, "base64url"),
  );
  decipher.setAAD(Buffer.from(sealedPushAad(envelope.kid, envelope.iat)));
  decipher.setAuthTag(sealed.subarray(-16));
  const opened = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
  return SealedPushContentSchema.parse(JSON.parse(opened.toString("utf8")));
}

const permission = {
  title: "Agent needs permission",
  body: "Run: git push",
  data: { serverId: "srv-1", agentId: "agent-1", reason: "permission" },
  categoryId: "lyre.agent-permission",
  name: "Release chat",
};

describe("sealed push", () => {
  test("the shared vector the phone opens is what this computer's format produces", () => {
    expect(open(vector.envelope, vector.key)).toEqual(vector.content);
  });

  test("seals the whole notification under a fresh nonce", () => {
    const first = sealPush(permission, vector.key, () => 1_800_000_000_000);
    const second = sealPush(permission, vector.key, () => 1_800_000_000_000);
    expect(first).toMatchObject({ v: 1, kid: vector.key.keyId, iat: 1_800_000_000 });
    expect(first.n).not.toBe(second.n);
    expect(open(first, vector.key)).toEqual(permission);
  });

  test("a changed cleartext field no longer opens", () => {
    const envelope = sealPush(permission, vector.key);
    expect(() => open({ ...envelope, iat: envelope.iat + 1 }, vector.key)).toThrow();
  });

  test("marks a preview the builder cut, so it cannot be approved unseen", () => {
    const envelope = sealPush({ ...permission, body: `${"x".repeat(217)}...` }, vector.key);
    expect(open(envelope, vector.key).cut).toBe(true);
  });

  test("oversized content keeps its routing and stays under Expo's limit", () => {
    const envelope = sealPush(
      {
        ...permission,
        body: "é".repeat(5_000),
        data: { ...permission.data, data: { blob: "y".repeat(5_000) } },
      },
      vector.key,
    );
    expect(JSON.stringify(envelope).length).toBeLessThan(3_700);
    expect(open(envelope, vector.key)).toMatchObject({ cut: true, data: permission.data });
    expect(open(envelope, vector.key).data).not.toHaveProperty("data");
  });

  test("what reaches Expo holds none of the notification's words or ids", async () => {
    const requests: string[] = [];
    const service = new PushService({
      logger: pino({ level: "silent" }),
      revokeToken: () => undefined,
      sendRequest: async (_url, init) => {
        requests.push(String(init?.body));
        const messages = JSON.parse(String(init?.body)) as unknown[];
        return new Response(JSON.stringify({ data: messages.map(() => ({ status: "ok" })) }));
      },
    });
    const sealedToken = "ExponentPushToken[sealed]";
    const plainToken = "ExponentPushToken[plain]";
    await service.sendPush(
      [sealedToken, plainToken],
      permission,
      undefined,
      new Map([[sealedToken, 2]]),
      new Map([[sealedToken, vector.key]]),
    );
    const [sealed, plain] = JSON.parse(requests[0]!) as Array<Record<string, unknown>>;
    expect(sealed).toEqual({
      to: sealedToken,
      title: "Amble",
      body: "Open Amble to see this notification.",
      data: { ambleSealed: expect.objectContaining({ kid: vector.key.keyId }) },
      sound: "default",
      priority: "high",
      channelId: "default",
      mutableContent: true,
      badge: 2,
    });
    expect(JSON.stringify(sealed)).not.toMatch(/git push|agent-1|srv-1|Release chat|permission/);
    // A phone without encryption gets exactly what it got before, and never the chat's name.
    expect(plain).toEqual({
      to: plainToken,
      title: permission.title,
      body: permission.body,
      data: permission.data,
      categoryId: permission.categoryId,
      channelId: "default",
      sound: "default",
      priority: "high",
    });
  });

  test("a key that cannot seal sends nothing rather than plain text", async () => {
    const requests: string[] = [];
    const service = new PushService({
      logger: pino({ level: "silent" }),
      revokeToken: () => undefined,
      sendRequest: async (_url, init) => {
        requests.push(String(init?.body));
        return new Response(JSON.stringify({ data: [] }));
      },
    });
    await service.sendPush(
      ["ExponentPushToken[bad]"],
      permission,
      undefined,
      undefined,
      new Map([["ExponentPushToken[bad]", { keyId: vector.key.keyId, key: "short" }]]),
    );
    expect(requests).toEqual([]);
  });

  test("the token store keeps the key across a restart and drops it when registration does", () => {
    const directory = mkdtempSync(path.join(tmpdir(), "amble-push-seal-"));
    try {
      const file = path.join(directory, "tokens.json");
      const store = () => new PushTokenStore(pino({ level: "silent" }), file, () => 1_000, 60_000);
      store().renewToken("token", undefined, { encryption: vector.key });
      expect(store().getActiveSubscribers()[0]?.encryption).toEqual(vector.key);
      const restarted = store();
      restarted.renewToken("token", undefined, {});
      expect(store().getActiveSubscribers()[0]?.encryption).toBeUndefined();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
