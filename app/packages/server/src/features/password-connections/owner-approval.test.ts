import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { startRelay } from "../remote-routes/remote-access/relay-testing.js";
import { hashDaemonPassword } from "../../server/auth.js";
import { OWNER_PERMISSIONS } from "../../server/authorization/owner-permissions.js";
import { DaemonClient } from "../../server/test-utils/daemon-client.js";
import { createTestPaseoDaemon } from "../../server/test-utils/paseo-daemon.js";

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

const approval = { label: "Test device", permissions: [...OWNER_PERMISSIONS] };

async function host(password?: string) {
  const relay = await startRelay(cleanups);
  const daemon = await createTestPaseoDaemon({
    relayEnabled: true,
    relayEndpoint: `127.0.0.1:${relay.port}`,
    relayUseTls: false,
    relayPublicUseTls: false,
    ...(password ? { auth: { password: hashDaemonPassword(password) } } : {}),
  });
  cleanups.push(() => daemon.close());
  const connect = async (credential: { password?: string; local?: boolean } = {}) => {
    const token = credential.local
      ? (await readFile(path.join(daemon.paseoHome, "local-credential"), "utf8")).trim()
      : null;
    const client = new DaemonClient({
      url: `ws://127.0.0.1:${daemon.port}/ws`,
      ...(credential.password ? { password: credential.password } : {}),
      ...(token ? { localCredential: () => token } : {}),
    });
    cleanups.push(() => client.close());
    await client.connect();
    return client;
  };
  return { connect };
}

function enrollmentIn(url: string): unknown {
  const fragment = url.slice(url.indexOf("#offer=") + "#offer=".length);
  return (
    JSON.parse(Buffer.from(fragment, "base64url").toString("utf8")) as { enrollment?: unknown }
  ).enrollment;
}

describe("approving a new owner device over the websocket", () => {
  test("is refused to a session admitted only because no password is set", async () => {
    const { connect } = await host();
    const client = await connect();
    await expect(client.getDaemonPairingOffer({ approval })).rejects.toThrow(
      /OWNER_APPROVAL_DENIED/,
    );
    // The refusal is per request: the session keeps working.
    await expect(client.getDaemonPairingOffer()).resolves.toMatchObject({ relayEnabled: true });
  });

  test("still works for this computer's local credential, as the CLI connects", async () => {
    const { connect } = await host();
    const client = await connect({ local: true });
    const { url } = await client.getDaemonPairingOffer({ approval });
    expect(enrollmentIn(url)).toBeTruthy();
  });

  test("still works for a session signed in with the daemon password", async () => {
    const { connect } = await host("correct horse");
    const client = await connect({ password: "correct horse" });
    const { url } = await client.getDaemonPairingOffer({ approval });
    expect(enrollmentIn(url)).toBeTruthy();
  });

  test("leaves the app's plain pairing request alone, which enrolls nobody", async () => {
    const { connect } = await host();
    const client = await connect();
    const { url } = await client.getDaemonPairingOffer();
    expect(enrollmentIn(url)).toBeFalsy();
  });
});
