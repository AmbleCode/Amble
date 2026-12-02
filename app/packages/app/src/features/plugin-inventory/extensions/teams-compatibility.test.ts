import { expect, it } from "vitest";
import { supportsTeams, teamsReleaseAvailability } from "./teams-compatibility";

it.each([null, "unknown", "0.1.5", "0.1.6-beta.1", "0.3.0-test", "0.17", "0.11.0-beta.3"])(
  "rejects the published Teams release on incompatible host %s",
  (hostVersion) => {
    expect(
      supportsTeams({ hostVersion, clientVersion: "0.1.6", hostCapability: true, owner: true }),
    ).toBe(false);
  },
);
// Product gates accept a prerelease build that sits inside the declared range (2dc55cb42f).
it.each(["0.1.8-test", "0.1.11-test"])("accepts the in-range prerelease host %s", (hostVersion) => {
  expect(
    supportsTeams({ hostVersion, clientVersion: "0.1.6", hostCapability: true, owner: true }),
  ).toBe(true);
});

it("requires both compatible versions, host support and owner access", () => {
  const supported = {
    hostVersion: "0.1.6",
    clientVersion: "0.1.6",
    hostCapability: true,
    owner: true,
  };
  expect(supportsTeams(supported)).toBe(true);
  expect(supportsTeams({ ...supported, hostCapability: false })).toBe(false);
  expect(supportsTeams({ ...supported, owner: false })).toBe(false);
  expect(supportsTeams({ ...supported, clientVersion: "0.1.5" })).toBe(false);
  expect(supportsTeams({ ...supported, hostVersion: "0.2.0" })).toBe(false);
});

it("explains unavailable releases while retaining strict version and owner checks", () => {
  const input = {
    hostVersion: "0.3.0-test",
    clientVersion: "0.3.0-test",
    hostCapability: true,
    owner: true,
  };
  expect(teamsReleaseAvailability(input)).toContain("compatible download is pending");
  expect(teamsReleaseAvailability({ ...input, owner: false })).toContain("Full Access is required");
  expect(teamsReleaseAvailability({ ...input, hostVersion: null })).toContain("Connect a computer");
  expect(teamsReleaseAvailability({ ...input, hostCapability: false })).toContain(
    "Update the selected computer",
  );
  expect(teamsReleaseAvailability({ ...input, clientVersion: "0.1.8", hostVersion: "0.1.8" })).toBe(
    "Available to download",
  );
});
