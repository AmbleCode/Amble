import { describe, expect, it } from "vitest";
import { hostMayHaveFeature, isHostOlderThanApp, isHostOutdatedFor } from "./index";

type ServerInfo = Parameters<typeof isHostOutdatedFor>[0];
const info = (features: object, permissions: string[] = ["daemon.manage"]) =>
  ({ features, permissions }) as unknown as ServerInfo;

describe("when an update notice is true", () => {
  it("says nothing until the computer has answered", () => {
    expect(isHostOutdatedFor(null, "gitTools")).toBe(false);
    expect(isHostOutdatedFor(undefined, "gitTools")).toBe(false);
    expect(hostMayHaveFeature(null, "gitTools")).toBe(true);
  });

  it("asks for an update only when an answering computer lacks the capability", () => {
    expect(isHostOutdatedFor(info({}), "gitTools")).toBe(true);
    expect(isHostOutdatedFor(info({ gitTools: true }), "gitTools")).toBe(false);
    expect(hostMayHaveFeature(info({}), "gitTools")).toBe(false);
  });

  it("does not blame the version for a capability this connection may not see", () => {
    expect(isHostOutdatedFor(info({}, []), "songResearch", "daemon.manage")).toBe(false);
    expect(isHostOutdatedFor(info({}), "songResearch", "daemon.manage")).toBe(true);
  });
});

describe("offering to update the computer", () => {
  it.each([
    ["0.2.3", "0.2.2", true],
    ["0.2.3", "0.2.3-beta.1", true],
    ["0.2.3-beta.2", "0.2.3-beta.1", true],
    ["v0.2.3", "0.2.3", false],
    ["0.2.3", "0.2.4", false],
    ["0.2.3", "0.18.1", false],
    ["0.2.3-beta.1", "0.2.3", false],
    ["0.2.3", "", false],
    ["0.2.3", "unknown", false],
    [null, "0.2.2", false],
  ])("app %s, computer %s: %s", (app, host, older) => {
    expect(isHostOlderThanApp(app, host)).toBe(older);
  });
});
