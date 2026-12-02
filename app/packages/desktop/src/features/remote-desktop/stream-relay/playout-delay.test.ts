import { describe, expect, test, vi } from "vitest";

vi.mock("electron-log/main", () => ({ default: { info: vi.fn() } }));

import { applyRemotePlayoutDelay, REMOTE_PLAYOUT_ENV } from "./playout-delay.js";

function switches(existing = "") {
  const appended: Array<[string, string | undefined]> = [];
  return {
    appended,
    getSwitchValue: () => existing,
    appendSwitch: (name: string, value?: string) => void appended.push([name, value]),
  };
}

describe("remote playout delay", () => {
  test("asks receivers for their low-latency path by default", () => {
    const commandLine = switches();
    expect(applyRemotePlayoutDelay(commandLine, {})).toBe(500);
    expect(commandLine.appended).toEqual([
      ["force-fieldtrials", "WebRTC-ForceSendPlayoutDelay/min_ms:0,max_ms:500/"],
    ]);
  });

  test("keeps field trials already given", () => {
    const commandLine = switches("Other-Trial/Enabled");
    applyRemotePlayoutDelay(commandLine, { [REMOTE_PLAYOUT_ENV]: "60" });
    expect(commandLine.appended).toEqual([
      ["force-fieldtrials", "Other-Trial/Enabled/WebRTC-ForceSendPlayoutDelay/min_ms:0,max_ms:60/"],
    ]);
  });

  test.each(["off", "0", "501", "2.5", "fast"])("leaves Chromium alone for %s", (value) => {
    const commandLine = switches();
    expect(applyRemotePlayoutDelay(commandLine, { [REMOTE_PLAYOUT_ENV]: value })).toBeNull();
    expect(commandLine.appended).toEqual([]);
  });

  test("an explicit command-line trial wins", () => {
    const commandLine = switches("WebRTC-ForceSendPlayoutDelay/min_ms:20,max_ms:80/");
    expect(applyRemotePlayoutDelay(commandLine, {})).toBeNull();
    expect(commandLine.appended).toEqual([]);
  });
});
