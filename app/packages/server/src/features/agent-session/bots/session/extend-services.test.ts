import { describe, expect, it } from "vitest";
import { type BotsSessionServices, extendBotsSessionServices } from "./index.js";

describe("extendBotsSessionServices", () => {
  it("keeps the live browser channel getter live after adding services", () => {
    let connected = false;
    const host = {} as NonNullable<BotsSessionServices["liveBrowser"]>;
    const base = {
      liveBrowser: host,
      get liveBrowserChannel() {
        return connected ? host : undefined;
      },
    } as BotsSessionServices;
    const agUi = {} as NonNullable<BotsSessionServices["agUi"]>;

    const merged = extendBotsSessionServices(base, { agUi });

    expect(merged.agUi).toBe(agUi);
    expect(merged.liveBrowser).toBe(host);
    expect(merged.liveBrowserChannel).toBeUndefined();
    connected = true;
    expect(merged.liveBrowserChannel).toBe(host);
  });
});
