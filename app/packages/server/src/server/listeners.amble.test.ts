import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import { createDaemonListeners } from "./listeners.js";

describe("Amble keeps the daemon on its main listener", () => {
  const listeners = () =>
    createDaemonListeners({
      http: createServer(),
      listen: "127.0.0.1:6777",
      overridden: false,
      getMain: () => ({ type: "tcp", host: "127.0.0.1", port: 6777 }),
      getTailscaleNetwork: () => ({ addresses: ["100.64.0.1"], otherAddresses: new Set() }),
      allowExtraListeners: false,
    });

  it("opens no extra address from saved configuration", async () => {
    const daemon = listeners();
    await daemon.apply("127.0.0.1:6777,127.0.0.1:45871");
    expect(daemon.status().extraListeners).toEqual([]);
    await daemon.stop();
  });

  it("refuses to switch Tailscale listening on", () => {
    expect(() => listeners().prepareTailscaleChange(undefined, true, undefined, false)).toThrow(
      "Tailscale listen address cannot be changed",
    );
  });
});
