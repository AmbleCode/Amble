import { describe, expect, it } from "vitest";
import { deriveExecutionLocation, type ExecutionLocationInput } from "./derive";

const base: ExecutionLocationInput = {
  serverId: "srv-1",
  hostName: "Studio Mac",
  isLocal: false,
  serverInfoKnown: true,
  cloudComputer: null,
  cloudAvailable: true,
};

describe("deriveExecutionLocation", () => {
  it("labels the local daemon", () => {
    expect(deriveExecutionLocation({ ...base, isLocal: true, serverInfoKnown: false })).toEqual({
      kind: "local",
    });
  });

  it("labels a paired remote computer by its name", () => {
    expect(deriveExecutionLocation(base)).toEqual({ kind: "remote", name: "Studio Mac" });
  });

  it("labels a host that reports it is a Cloud computer", () => {
    expect(
      deriveExecutionLocation({ ...base, cloudComputer: { id: "c1", name: "dev-box" } }),
    ).toEqual({ kind: "cloud", name: "dev-box" });
  });

  it("never names Cloud where it is unavailable (iOS and Android)", () => {
    expect(
      deriveExecutionLocation({
        ...base,
        cloudAvailable: false,
        cloudComputer: { id: "c1", name: "dev-box" },
      }),
    ).toEqual({ kind: "remote", name: "Studio Mac" });
  });

  it("shows nothing when the answer is unknown", () => {
    expect(deriveExecutionLocation({ ...base, serverId: null })).toBeNull();
    expect(deriveExecutionLocation({ ...base, serverId: "  " })).toBeNull();
    expect(deriveExecutionLocation({ ...base, isLocal: null })).toBeNull();
    // Offline / not yet connected: Cloud status not reported, so no label.
    expect(deriveExecutionLocation({ ...base, serverInfoKnown: false })).toBeNull();
    expect(deriveExecutionLocation({ ...base, hostName: null })).toBeNull();
    expect(deriveExecutionLocation({ ...base, hostName: "  " })).toBeNull();
    expect(deriveExecutionLocation({ ...base, cloudComputer: { id: "c1", name: " " } })).toBeNull();
  });
});
