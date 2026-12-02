import { describe, expect, it } from "vitest";
import { computePeerRepoKey, peerRepoKeysMatch } from "./repo-key.js";

describe("computePeerRepoKey", () => {
  it("canonicalizes equivalent remotes to the same key", () => {
    const scp = computePeerRepoKey("git@github.com:o/r.git");
    const https = computePeerRepoKey("https://github.com/o/r");
    const ssh = computePeerRepoKey("ssh://git@github.com/o/r.git");
    expect(scp).toEqual({ host: "github.com", owner: "o", name: "r" });
    expect(https).toEqual(scp);
    expect(ssh).toEqual(scp);
  });

  it("lowercases host, owner and name", () => {
    expect(computePeerRepoKey("https://GitHub.com/Owner/Repo")).toEqual({
      host: "github.com",
      owner: "owner",
      name: "repo",
    });
  });

  it("ignores default ports but keeps non-default ports out of the key", () => {
    expect(computePeerRepoKey("https://github.com:443/o/r")).toEqual({
      host: "github.com",
      owner: "o",
      name: "r",
    });
  });

  it("returns null for shorthand and non two-segment paths", () => {
    expect(computePeerRepoKey("owner/repo")).toBeNull();
    expect(computePeerRepoKey("https://github.com/o/r/extra")).toBeNull();
    expect(computePeerRepoKey("not a remote")).toBeNull();
    expect(computePeerRepoKey("")).toBeNull();
  });
});

describe("peerRepoKeysMatch", () => {
  it("matches only identical canonical keys", () => {
    const key = { host: "github.com", owner: "o", name: "r" };
    expect(peerRepoKeysMatch(key, { ...key })).toBe(true);
    expect(peerRepoKeysMatch(key, { host: "gitlab.com", owner: "o", name: "r" })).toBe(false);
    expect(peerRepoKeysMatch(key, { host: "github.com", owner: "o", name: "other" })).toBe(false);
  });
});
