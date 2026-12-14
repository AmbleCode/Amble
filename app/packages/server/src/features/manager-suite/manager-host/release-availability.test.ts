import { expect, test } from "vitest";

import { DaemonClient } from "../../../server/test-utils/daemon-client.js";
import { createTestPaseoDaemon } from "../../../server/test-utils/paseo-daemon.js";

async function probe(isDev: boolean) {
  const daemon = await createTestPaseoDaemon({ isDev });
  const client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
  try {
    await client.connect();
    const features = client.getLastServerInfoMessage()?.features;
    return { manager: features?.manager, managerPeer: features?.managerPeer };
  } finally {
    await client.close();
    await daemon.close();
  }
}

test("a release daemon does not offer Manager", async () => {
  expect(await probe(false)).toEqual({ manager: undefined, managerPeer: undefined });
}, 60_000);

test("a development daemon still offers Manager", async () => {
  const offered = await probe(true);
  expect(offered.manager?.version).toBe(1);
  expect(offered.managerPeer?.version).toBe(1);
}, 60_000);
