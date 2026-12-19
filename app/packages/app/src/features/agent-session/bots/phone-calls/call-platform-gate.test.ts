import { describe, expect, it } from "vitest";
import { mayActOnCallRequest, shouldRingInApp } from "./call-platform-gate";

const window = (overrides: Partial<Parameters<typeof mayActOnCallRequest>[0]> = {}) => ({
  appActive: false,
  carPlayConnected: false,
  backgroundAudio: false,
  systemCallActive: false,
  ...overrides,
});

describe("mayActOnCallRequest", () => {
  it("acts while the app is open", () => {
    expect(mayActOnCallRequest(window({ appActive: true }))).toBe(true);
  });

  it("acts when the person answered a system call from a closed phone", () => {
    expect(mayActOnCallRequest(window({ systemCallActive: true }))).toBe(true);
  });

  it("acts in the car only when call audio survives a locked screen", () => {
    expect(mayActOnCallRequest(window({ carPlayConnected: true, backgroundAudio: true }))).toBe(
      true,
    );
    expect(mayActOnCallRequest(window({ carPlayConnected: true }))).toBe(false);
    expect(mayActOnCallRequest(window({ backgroundAudio: true }))).toBe(false);
  });
});

describe("shouldRingInApp", () => {
  it("does not double-ring under a system call", () => {
    expect(shouldRingInApp({ appActive: true, systemRinging: false })).toBe(true);
    expect(shouldRingInApp({ appActive: true, systemRinging: true })).toBe(false);
  });

  it("never rings a backgrounded app", () => {
    expect(shouldRingInApp({ appActive: false, systemRinging: false })).toBe(false);
  });
});
