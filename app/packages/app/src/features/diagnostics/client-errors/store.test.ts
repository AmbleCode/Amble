import { beforeEach, describe, expect, it } from "vitest";
import {
  captureClientError,
  getClientErrorEntries,
  getClientErrorEntriesForHost,
  useClientErrorStore,
  CLIENT_ERROR_MESSAGE_MAX_CHARS,
  MAX_CLIENT_ERROR_ENTRIES,
} from "./store";

beforeEach(() => {
  useClientErrorStore.getState().clear();
});

describe("client error store", () => {
  it("captures a structured entry with a derived diagnostic code", () => {
    const entry = captureClientError({
      source: "global",
      message: "AGENT_REQUEST_FAILED - Unable to ask the agent.",
    });

    expect(entry).not.toBeNull();
    expect(entry?.source).toBe("global");
    expect(entry?.code).toBe("AGENT_REQUEST_FAILED");
    expect(entry?.at).toEqual(expect.any(String));
    expect(getClientErrorEntries()).toHaveLength(1);
  });

  it("formats a caught Error value when no message is supplied", () => {
    const entry = captureClientError({ source: "render", error: new Error("boom") });

    expect(entry?.message).toContain("Message: boom");
  });

  it("bounds message and stack length", () => {
    const entry = captureClientError({
      source: "render",
      message: "x".repeat(CLIENT_ERROR_MESSAGE_MAX_CHARS + 100),
      stack: "y".repeat(10_000),
    });

    expect(entry?.message.endsWith("[truncated]")).toBe(true);
    expect(entry?.stack?.endsWith("[truncated]")).toBe(true);
  });

  it("drops an immediate duplicate but keeps a later distinct error", () => {
    expect(captureClientError({ source: "global", message: "same failure" })).not.toBeNull();
    expect(captureClientError({ source: "global", message: "same failure" })).toBeNull();
    expect(captureClientError({ source: "global", message: "other failure" })).not.toBeNull();
  });

  it("ignores empty captures", () => {
    expect(captureClientError({ source: "global" })).toBeNull();
    expect(getClientErrorEntries()).toHaveLength(0);
  });

  it("keeps only the newest entries", () => {
    for (let index = 0; index < MAX_CLIENT_ERROR_ENTRIES + 5; index += 1) {
      captureClientError({ source: "global", message: `failure ${index}` });
    }

    const entries = getClientErrorEntries();
    expect(entries).toHaveLength(MAX_CLIENT_ERROR_ENTRIES);
    expect(entries[0]?.message).toBe("failure 5");
  });

  it("filters entries by host", () => {
    captureClientError({ source: "connection", message: "host a", hostServerId: "a" });
    captureClientError({ source: "connection", message: "host b", hostServerId: "b" });

    expect(getClientErrorEntriesForHost("a")).toHaveLength(1);
    expect(getClientErrorEntriesForHost("missing")).toHaveLength(0);
    expect(getClientErrorEntriesForHost(null)).toHaveLength(0);
  });
});
