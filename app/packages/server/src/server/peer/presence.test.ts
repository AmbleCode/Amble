import { describe, expect, it } from "vitest";
import { evaluatePeerPresenceLookup } from "./presence.js";
import type { PeerConnectionRecord } from "./consent-store.js";

const repoKey = { host: "github.com", owner: "o", name: "r" };
const otherKey = { host: "github.com", owner: "o", name: "other" };
const connection: PeerConnectionRecord = {
  peerServerId: "peer-1",
  state: "connected",
  scope: "coordinate.claim",
  requestedAt: 1_000,
  connectedAt: 1_000,
};

describe("evaluatePeerPresenceLookup", () => {
  it("denies when the feature is disabled", () => {
    expect(
      evaluatePeerPresenceLookup({
        featureEnabled: false,
        connection,
        requestedRepoKey: repoKey,
        localRepoKeys: [repoKey],
      }),
    ).toEqual({ status: "denied", reason: "feature-disabled" });
  });

  it("denies without a connected record and never inspects local repos", () => {
    expect(
      evaluatePeerPresenceLookup({
        featureEnabled: true,
        connection: null,
        requestedRepoKey: repoKey,
        localRepoKeys: [repoKey],
      }),
    ).toEqual({ status: "denied", reason: "no-connection" });
  });

  it("returns an indistinguishable no-match when connected", () => {
    expect(
      evaluatePeerPresenceLookup({
        featureEnabled: true,
        connection,
        requestedRepoKey: otherKey,
        localRepoKeys: [repoKey],
      }),
    ).toEqual({ status: "granted", consentScope: "coordinate.claim", match: false });
  });

  it("returns match with branch and context", () => {
    expect(
      evaluatePeerPresenceLookup({
        featureEnabled: true,
        connection,
        requestedRepoKey: repoKey,
        localRepoKeys: [repoKey],
        branch: "main",
        worktreeMode: "branch-off",
        agentSummary: { state: "running", count: 2 },
      }),
    ).toEqual({
      status: "granted",
      consentScope: "coordinate.claim",
      match: true,
      branch: "main",
      worktreeMode: "branch-off",
      agentSummary: { state: "running", count: 2 },
    });
  });
});
