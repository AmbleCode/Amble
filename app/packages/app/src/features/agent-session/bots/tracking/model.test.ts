import { describe, expect, it } from "vitest";
import {
  classifyTrackingError,
  draftError,
  draftToInput,
  emptyTrackingDraft,
  intervalLabelKey,
  INTERVAL_CHOICES,
  parsePrice,
  trackingStateKey,
  type TrackingDraft,
} from "./model";

const valid: TrackingDraft = {
  title: "Flight",
  url: "https://example.com/fare",
  condition: "change",
  contains: "",
  price: "",
  intervalMinutes: 60,
};

describe("tracking draft", () => {
  it("has no preselected condition or interval, and nothing is valid until chosen", () => {
    expect(emptyTrackingDraft.intervalMinutes).toBeNull();
    expect(emptyTrackingDraft.condition).toBeNull();
    expect(draftError(emptyTrackingDraft)).toBe("errTitle");
    expect(draftError({ ...valid, intervalMinutes: null })).toBe("errInterval");
    expect(draftError({ ...valid, condition: null })).toBe("errCondition");
  });
  it("offers nothing below the 15 minute floor", () => {
    expect(Math.min(...INTERVAL_CHOICES)).toBe(15);
    expect(draftError({ ...valid, intervalMinutes: 5 as never })).toBe("errInterval");
  });
  it("accepts only https addresses without embedded credentials", () => {
    expect(draftError({ ...valid, url: "http://example.com" })).toBe("errUrl");
    expect(draftError({ ...valid, url: "https://user:pw@example.com" })).toBe("errUrl");
    expect(draftError({ ...valid, url: "not a url" })).toBe("errUrl");
    expect(draftError(valid)).toBeNull();
  });
  it("needs text for contains and a positive number for price", () => {
    expect(draftError({ ...valid, condition: "contains" })).toBe("errContains");
    expect(draftError({ ...valid, condition: "contains", contains: " in stock " })).toBeNull();
    expect(draftError({ ...valid, condition: "price", price: "0" })).toBe("errPrice");
    expect(draftError({ ...valid, condition: "price", price: "$9" })).toBe("errPrice");
    expect(parsePrice("9,99")).toBe(9.99);
    expect(parsePrice("-1")).toBeNull();
  });
  it("builds a strict input only when valid", () => {
    expect(draftToInput("bot", emptyTrackingDraft)).toBeNull();
    expect(draftToInput("bot", { ...valid, condition: "price", price: "20" })).toEqual({
      botId: "bot",
      title: "Flight",
      url: "https://example.com/fare",
      condition: { kind: "price", below: 20 },
      intervalMinutes: 60,
    });
  });
});

describe("tracking state", () => {
  it("shows checking, then sign-in, then the status", () => {
    const base = { status: "active", checking: false, needsSignIn: false } as const;
    expect(trackingStateKey({ ...base, checking: true, needsSignIn: true })).toBe("stateChecking");
    expect(trackingStateKey({ ...base, needsSignIn: true })).toBe("needsSignIn");
    expect(trackingStateKey({ ...base, status: "paused" })).toBe("statePaused");
    expect(trackingStateKey(base)).toBe("stateActive");
  });
  it("maps host error codes to a plain failure", () => {
    expect(classifyTrackingError(new Error("SONG_TRACKING_DENIED"))).toBe("errDenied");
    expect(classifyTrackingError(new Error("SONG_TRACKING_LIMIT"))).toBe("errLimit");
    expect(classifyTrackingError(new Error("SONG_TRACKING_UNAVAILABLE"))).toBe("unavailable");
    expect(classifyTrackingError(new Error("boom"))).toBe("errFailed");
  });
  it("labels only the preset intervals", () => {
    expect(intervalLabelKey(60)).toBe("int_60");
    expect(intervalLabelKey(45)).toBeNull();
  });
});
