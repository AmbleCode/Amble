import { describe, expect, it } from "vitest";
import {
  CLOUD_FAILOVER_GRACE_MS,
  isCloudFailoverSource,
  isRestrictedCloudFailoverRoute,
  shouldStartCloudFailover,
  shouldReturnCloudWork,
  type CloudFailoverDecisionInput,
} from "./decision";

const base: CloudFailoverDecisionInput = {
  localServerId: "local-host",
  localIdResolved: true,
  selectedServerId: "local-host",
  cloudHostServerId: null,
  connectionStatus: "offline",
  authFailureReason: null,
  pathname: "/h/local-host/workspace/app",
  offlineForMs: CLOUD_FAILOVER_GRACE_MS,
  attemptActive: false,
  cooldownUntil: 0,
  now: 10_000,
};

describe("shouldStartCloudFailover", () => {
  it("starts after the offline grace for the selected local host", () => {
    expect(shouldStartCloudFailover(base)).toBe(true);
  });

  it("does not fail over while the host is still connecting or online", () => {
    expect(shouldStartCloudFailover({ ...base, connectionStatus: "connecting" })).toBe(false);
    expect(shouldStartCloudFailover({ ...base, connectionStatus: "online" })).toBe(false);
  });

  it("waits for a desktop's local host identity before deciding", () => {
    expect(shouldStartCloudFailover({ ...base, localIdResolved: false })).toBe(false);
  });

  it("waits through the grace period", () => {
    expect(shouldStartCloudFailover({ ...base, offlineForMs: CLOUD_FAILOVER_GRACE_MS - 1 })).toBe(
      false,
    );
  });

  it("does not fail over from a manually selected different host on desktop", () => {
    expect(shouldStartCloudFailover({ ...base, selectedServerId: "other-host" })).toBe(false);
  });

  it("supports a phone with no local daemon by using the selected saved host", () => {
    expect(
      shouldStartCloudFailover({
        ...base,
        localServerId: null,
        selectedServerId: "main-pc",
      }),
    ).toBe(true);
  });

  it("never fails over away from the cloud host itself", () => {
    expect(
      shouldStartCloudFailover({
        ...base,
        selectedServerId: "cloud-host",
        cloudHostServerId: "cloud-host",
      }),
    ).toBe(false);
  });

  it("does not bypass a password or authentication prompt", () => {
    expect(shouldStartCloudFailover({ ...base, authFailureReason: "password_required" })).toBe(
      false,
    );
    expect(shouldStartCloudFailover({ ...base, authFailureReason: "incorrect_password" })).toBe(
      false,
    );
  });

  it("suppresses app-only and restricted routes", () => {
    expect(isRestrictedCloudFailoverRoute("/shared-app")).toBe(true);
    expect(isRestrictedCloudFailoverRoute("/shared-app/viewer")).toBe(true);
    expect(isRestrictedCloudFailoverRoute("/preview")).toBe(true);
    expect(isRestrictedCloudFailoverRoute("/h/local/workspace/app")).toBe(false);
    expect(shouldStartCloudFailover({ ...base, pathname: "/shared-app" })).toBe(false);
    expect(shouldStartCloudFailover({ ...base, pathname: "/preview" })).toBe(false);
  });

  it("respects an active attempt and a cooldown", () => {
    expect(shouldStartCloudFailover({ ...base, attemptActive: true })).toBe(false);
    expect(shouldStartCloudFailover({ ...base, cooldownUntil: base.now + 1 })).toBe(false);
  });
});

describe("isCloudFailoverSource", () => {
  it("requires a selected host", () => {
    expect(
      isCloudFailoverSource({
        localServerId: null,
        selectedServerId: null,
        cloudHostServerId: null,
      }),
    ).toBe(false);
  });
});

describe("return to original source", () => {
  const input = {
    sourceServerId: "main-pc",
    connectionStatus: "online" as const,
    authFailureReason: null,
    pathname: "/h/cloud-host/workspace/app",
    attempted: false,
  };
  it("can return after navigation to cloud while the original source is online", () => {
    expect(shouldReturnCloudWork(input)).toBe(true);
  });
  it("requires the original source, current access, an ordinary route and no prior attempt", () => {
    expect(shouldReturnCloudWork({ ...input, sourceServerId: null })).toBe(false);
    expect(shouldReturnCloudWork({ ...input, connectionStatus: "offline" })).toBe(false);
    expect(shouldReturnCloudWork({ ...input, connectionStatus: "connecting" })).toBe(false);
    expect(shouldReturnCloudWork({ ...input, authFailureReason: "password_required" })).toBe(false);
    expect(shouldReturnCloudWork({ ...input, pathname: "/shared-app/viewer" })).toBe(false);
    expect(shouldReturnCloudWork({ ...input, attempted: true })).toBe(false);
  });
});
