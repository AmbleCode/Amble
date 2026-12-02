import { expect, test } from "vitest";
import {
  createAmbleV2ClientChannel,
  createAmbleV2DaemonChannel,
  type Transport,
} from "./amble-v2-channel.js";
import { exportPublicKey, generateKeyPair } from "./crypto.js";

type Frame = string | ArrayBuffer;

/** Real encryption with deterministic in-memory delivery; captured bytes never enter assertions. */
function wire() {
  const captured: Frame[] = [];
  const pending: Array<{ target: Transport; data: Frame }> = [];
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    client.onclose?.(1000, "fixture closed");
    daemon.onclose?.(1000, "fixture closed");
  };
  const daemon: Transport = {
    onmessage: null,
    onclose: null,
    onerror: null,
    close,
    send: (data) => {
      pending.push({ target: client, data });
    },
  };
  const client: Transport = {
    onmessage: null,
    onclose: null,
    onerror: null,
    close,
    send: (data) => {
      captured.push(data);
      pending.push({ target: daemon, data });
    },
  };
  return {
    client,
    daemon,
    captured,
    close,
    replay: (frames: Frame[]) => {
      for (const data of frames) pending.push({ target: daemon, data });
    },
    flush: async () => {
      let delivered = 0;
      while (pending.length) {
        if (closed) break;
        if (++delivered > 100) throw new Error("fixture delivery exceeded bound");
        const next = pending.shift()!;
        await next.target.onmessage?.({
          data: next.data,
          isBinary: next.data instanceof ArrayBuffer,
        });
      }
    },
  };
}

async function admitted(key: ReturnType<typeof generateKeyPair>, dispatch: () => void) {
  const transport = wire();
  const daemon = createAmbleV2DaemonChannel(transport.daemon, key, { onmessage: dispatch });
  const client = createAmbleV2ClientChannel(transport.client, exportPublicKey(key.publicKey));
  try {
    await transport.flush();
    const [sender] = await Promise.all([client, daemon]);
    return { ...transport, sender };
  } catch (error) {
    transport.close();
    throw error;
  }
}

test("duplicate encrypted application write on one channel is never dispatched twice", async () => {
  let mutations = 0;
  const connection = await admitted(generateKeyPair(), () => {
    mutations++;
  });
  try {
    const start = connection.captured.length;
    await connection.sender.send(new TextEncoder().encode("increment").buffer);
    await connection.flush();
    expect(mutations).toBe(1);
    connection.replay(connection.captured.slice(start));
    await connection.flush();
    expect(mutations).toBe(1);
  } finally {
    connection.close();
  }
});

test("captured hello and encrypted writes cannot authorize mutations on a fresh daemon channel", async () => {
  const key = generateKeyPair();
  let mutations = 0;
  const original = await admitted(key, () => {
    mutations++;
  });
  let capture: Frame[];
  try {
    await original.sender.send(new TextEncoder().encode("increment").buffer);
    await original.flush();
    expect(mutations).toBe(1);
    capture = [...original.captured];
  } finally {
    original.close();
  }
  const attacker = wire();
  // An unsuccessful replay may leave the new handshake pending until transport close.
  void createAmbleV2DaemonChannel(attacker.daemon, key, {
    onmessage: () => {
      mutations++;
    },
  }).catch(() => undefined);
  try {
    attacker.replay(capture);
    await attacker.flush();
    expect(mutations).toBe(1);
  } finally {
    attacker.close();
  }
});
