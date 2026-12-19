import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AMBLE_V2_RETIREMENT_DATE,
  ambleV2RetiredAt,
  openClientSecureChannel,
  openDaemonSecureChannel,
  SecureChannelRejectedError,
} from "./secure-channel.js";
import { createAmbleV2ClientChannel, createAmbleV2DaemonChannel } from "./amble-v2-channel.js";
import type { Transport, TransportMessage } from "./encrypted-channel.js";
import { exportPublicKey, generateKeyPair } from "./crypto.js";

/** In-memory transport pair with asynchronous, ordered delivery. */
function pipe(): { client: Transport; daemon: Transport } {
  const make = (): Transport => ({
    onmessage: null,
    onclose: null,
    onerror: null,
    send: () => {},
    close: () => {},
  });
  const client = make();
  const daemon = make();
  const link = (from: Transport, to: Transport) => {
    from.send = (data) => {
      const message: TransportMessage = { data, isBinary: typeof data !== "string" };
      queueMicrotask(() => void to.onmessage?.(message));
    };
    from.close = (code, reason) => {
      queueMicrotask(() => to.onclose?.(code ?? 1000, reason ?? ""));
    };
  };
  link(client, daemon);
  link(daemon, client);
  return { client, daemon };
}

async function until(predicate: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !predicate(); i++) await new Promise((r) => setTimeout(r, 5));
  expect(predicate()).toBe(true);
}

describe("previous-release Amble peers (endpoint protocol v2)", () => {
  // These peers are admitted only before the v2 retirement date, so the date is pinned.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T00:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("updated daemon admits a previous-release client and exchanges both frame kinds", async () => {
    const key = generateKeyPair();
    const { client, daemon } = pipe();
    const received: Array<string | ArrayBuffer> = [];
    const daemonPromise = openDaemonSecureChannel(daemon, {
      daemonKeyPair: key,
      events: { onmessage: (d) => received.push(d) },
    });
    const old = await createAmbleV2ClientChannel(client, exportPublicKey(key.publicKey));
    const secure = await daemonPromise;
    await until(() => old.isOpen());
    expect(secure.securityMode()).toBe("legacy");
    await old.send("ping");
    await old.send(new Uint8Array([1, 2, 3]).buffer);
    await until(() => received.length === 2);
    expect(received[0]).toBe("ping");
  });

  it("updated client reaches a previous-release daemon when told the peer protocol", async () => {
    const key = generateKeyPair();
    const { client, daemon } = pipe();
    const received: Array<string | ArrayBuffer> = [];
    const oldDaemon = createAmbleV2DaemonChannel(daemon, key, {
      onmessage: (d) => received.push(d),
    });
    const secure = await openClientSecureChannel(client, {
      daemonPublicKeyB64: exportPublicKey(key.publicKey),
      peerProtocol: "amble-v2",
    });
    await oldDaemon;
    await until(() => secure.isOpen());
    await secure.send("hello");
    await until(() => received.length === 1);
    expect(received[0]).toBe("hello");
  });

  it("a protected minimum refuses a previous-release client", async () => {
    const key = generateKeyPair();
    const { client, daemon } = pipe();
    const daemonPromise = openDaemonSecureChannel(daemon, {
      daemonKeyPair: key,
      minimumMode: "protected",
    });
    void createAmbleV2ClientChannel(client, exportPublicKey(key.publicKey)).catch(() => undefined);
    await expect(daemonPromise).rejects.toBeInstanceOf(SecureChannelRejectedError);
  });

  it("a protected client minimum refuses to speak amble-v2", async () => {
    const { client } = pipe();
    await expect(
      openClientSecureChannel(client, {
        daemonPublicKeyB64: exportPublicKey(generateKeyPair().publicKey),
        peerProtocol: "amble-v2",
        minimumMode: "protected",
      }),
    ).rejects.toBeInstanceOf(SecureChannelRejectedError);
  });
});

describe("the dated retirement (ADR-0123)", () => {
  afterEach(() => vi.useRealTimers());

  it("uses 2026-12-25 as the owner's date and keeps v2 until it starts", () => {
    expect(AMBLE_V2_RETIREMENT_DATE).toBe("2026-12-25");
    expect(ambleV2RetiredAt(Date.parse("2026-12-24T23:59:59.999Z"))).toBe(false);
    expect(ambleV2RetiredAt(Date.parse("2026-12-25T00:00:00.000Z"))).toBe(true);
  });

  it("refuses a v2-only peer with the close its own client understands", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T00:00:00.000Z"));
    const key = generateKeyPair();
    const { client, daemon } = pipe();
    const daemonPromise = openDaemonSecureChannel(daemon, { daemonKeyPair: key });
    void createAmbleV2ClientChannel(client, exportPublicKey(key.publicKey)).catch(() => undefined);
    await expect(daemonPromise).rejects.toMatchObject({
      closeCode: 4004,
      closeReason: "E2EE_UPDATE_REQUIRED",
    });
  });

  it("a new client does not speak the retired protocol", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T00:00:00.000Z"));
    const { client } = pipe();
    await expect(
      openClientSecureChannel(client, {
        daemonPublicKeyB64: exportPublicKey(generateKeyPair().publicKey),
        peerProtocol: "amble-v2",
      }),
    ).rejects.toMatchObject({ closeCode: 4004, closeReason: "E2EE_UPDATE_REQUIRED" });
  });
});
