import { describe, expect, it } from "vitest";
import { describeRouteOutcomes, parseRouteOutcomes } from "./route-cause";

describe("route cause", () => {
  it("reads outcomes from the disconnect error and ignores unknown tokens", () => {
    const error = new Error(
      "Error invoking remote method: PREVIEW_DISCONNECTED (routes: lan-failed bogus relay-failed)",
    );
    expect(parseRouteOutcomes(error)).toEqual(["lan-failed", "relay-failed"]);
  });

  it("returns nothing for a plain disconnect", () => {
    expect(parseRouteOutcomes(new Error("PREVIEW_DISCONNECTED"))).toEqual([]);
    expect(describeRouteOutcomes([])).toBeUndefined();
  });

  it("explains a failed local network attempt followed by a relay failure", () => {
    const text = describeRouteOutcomes(["lan-failed", "relay-failed"]);
    expect(text).toContain("local network first");
    expect(text).toContain("relay");
    expect(text).toContain("firewall");
  });

  it("explains a computer that offered no local connection", () => {
    const text = describeRouteOutcomes(["lan-not-offered", "relay-failed"]);
    expect(text).toContain("did not offer a local network connection");
    expect(text).toContain("allows local network connections");
    expect(text).not.toMatch(/update/i);
  });
});

describe("web channel failure", () => {
  it("explains a connection failure with the routes tried", async () => {
    const { explainWebChannelFailure } = await import("./route-cause");
    const error = explainWebChannelFailure(new Error("PREVIEW_DISCONNECTED"), undefined, [
      "lan-failed",
    ]) as Error;
    expect(parseRouteOutcomes(error)).toEqual(["lan-failed", "lan-not-offered", "relay-failed"]);
  });

  it("keeps a specific error as it is", async () => {
    const { explainWebChannelFailure } = await import("./route-cause");
    const original = new Error("E2EE_UPDATE_REQUIRED");
    expect(explainWebChannelFailure(original, { direct: {} }, [])).toBe(original);
  });
});

describe("route that connected then closed", () => {
  it("says the computer closed the local connection", () => {
    const outcomes = parseRouteOutcomes(new Error("PREVIEW_DISCONNECTED (routes: lan-closed)"));
    expect(describeRouteOutcomes(outcomes)).toContain("closed the connection before answering");
  });
});
