import { describe, expect, it } from "vitest";
import { resolveHostVoicePageState } from "./host-voice-page";

const base = { isConnected: true, supported: true, hasSettings: true, error: null };

describe("resolveHostVoicePageState", () => {
  it("asks an old host to update without enabling speech controls", () => {
    expect(resolveHostVoicePageState({ ...base, supported: false, hasSettings: false })).toBe(
      "update-host",
    );
  });
  it("shows last-known settings read-only while offline, or the offline note without any", () => {
    expect(resolveHostVoicePageState({ ...base, isConnected: false })).toBe("offline-last-known");
    expect(resolveHostVoicePageState({ ...base, isConnected: false, hasSettings: false })).toBe(
      "offline",
    );
  });
  it("never reports an unconnected host as needing an update", () => {
    expect(
      resolveHostVoicePageState({
        ...base,
        isConnected: false,
        supported: false,
        hasSettings: false,
      }),
    ).toBe("offline");
  });
  it("requires Owner access when the host denies the read", () => {
    expect(
      resolveHostVoicePageState({
        ...base,
        hasSettings: false,
        error: new Error("Permission denied: management access required"),
      }),
    ).toBe("owner-required");
    expect(
      resolveHostVoicePageState({ ...base, hasSettings: false, error: new Error("boom") }),
    ).toBe("load-error");
  });
  it("is ready once settings load and loading before", () => {
    expect(resolveHostVoicePageState(base)).toBe("ready");
    expect(resolveHostVoicePageState({ ...base, hasSettings: false })).toBe("loading");
  });
});
