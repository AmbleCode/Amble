import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseWebPushToken, webPushToken } from "@getpaseo/protocol/web-push";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createWebPushSender, encryptWebPush, isPushServiceEndpoint } from "./web-push.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function browser() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = Buffer.alloc(16, 7);
  const subscription = {
    endpoint: "https://fcm.googleapis.com/fcm/send/abc",
    p256dh: ecdh.getPublicKey().toString("base64url"),
    auth: auth.toString("base64url"),
  };
  const open = (body: Buffer) => {
    const salt = body.subarray(0, 16);
    const senderPublic = body.subarray(21, 21 + body[20]!);
    const sealed = body.subarray(21 + body[20]!);
    const derive = (ikm: Buffer, s: Buffer, info: Buffer, length: number) =>
      Buffer.from(hkdfSync("sha256", ikm, s, info, length));
    const ikm = derive(
      ecdh.computeSecret(senderPublic),
      auth,
      Buffer.concat([Buffer.from("WebPush: info\0"), ecdh.getPublicKey(), senderPublic]),
      32,
    );
    const decipher = createDecipheriv(
      "aes-128-gcm",
      derive(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16),
      derive(ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12),
    );
    decipher.setAuthTag(sealed.subarray(-16));
    const clear = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
    return clear.subarray(0, -1).toString();
  };
  return { subscription, open };
}

describe("web push", () => {
  it("encrypts the RFC 8291 example", () => {
    const body = encryptWebPush(
      {
        p256dh:
          "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
        auth: "BTBZMqHH6r4Tts7J_aSIgg",
      },
      Buffer.from("When I grow up, I want to be a watermelon"),
      {
        senderPrivateKey: Buffer.from("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url"),
        salt: Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url"),
      },
    );
    expect(body.toString("base64url")).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });

  it("sends a signed body the browser can open, and keeps its keys", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "amble-web-push-"));
    dirs.push(dir);
    const filePath = path.join(dir, "keys.json");
    const sendRequest = vi.fn<typeof fetch>(async () => new Response(null, { status: 201 }));
    const sender = createWebPushSender({ filePath, sendRequest });
    const { subscription, open } = browser();
    expect(await sender.send(subscription, "hello")).toBe("delivered");

    const [, init] = sendRequest.mock.calls[0]!;
    expect(open(Buffer.from(init!.body as Uint8Array))).toBe("hello");
    const [, token, key] = /^vapid t=([^,]+), k=(.+)$/.exec(
      (init!.headers as Record<string, string>).Authorization!,
    )!;
    const [header, claims, signature] = token!.split(".");
    const point = Buffer.from(key!, "base64url");
    const publicKey = createPublicKey({
      format: "jwk",
      key: {
        kty: "EC",
        crv: "P-256",
        x: point.subarray(1, 33).toString("base64url"),
        y: point.subarray(33).toString("base64url"),
      },
    });
    expect(
      verify(
        "sha256",
        Buffer.from(`${header}.${claims}`),
        { key: publicKey, dsaEncoding: "ieee-p1363" },
        Buffer.from(signature!, "base64url"),
      ),
    ).toBe(true);
    const reloaded = createWebPushSender({ filePath });
    await reloaded.ready();
    expect(reloaded.publicKey()).toBe(key);
  });

  it("drops gone subscriptions and never calls a host that is not a push service", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "amble-web-push-"));
    dirs.push(dir);
    const sendRequest = vi.fn<typeof fetch>(async () => new Response(null, { status: 410 }));
    const sender = createWebPushSender({ filePath: path.join(dir, "k.json"), sendRequest });
    const { subscription } = browser();
    expect(await sender.send(subscription, "x")).toBe("gone");
    expect(await sender.send({ ...subscription, endpoint: "https://127.0.0.1/admin" }, "x")).toBe(
      "gone",
    );
    expect(sendRequest).toHaveBeenCalledTimes(1);
    expect(isPushServiceEndpoint("https://evilfcm.googleapis.com.example.org/x")).toBe(false);
    expect(isPushServiceEndpoint("https://web.push.apple.com/x")).toBe(true);
    expect(parseWebPushToken(webPushToken(subscription))).toEqual(subscription);
  });
});
