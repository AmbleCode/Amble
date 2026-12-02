import { describe, expect, it } from "vitest";
import { hasAppOrigin, isTrustedAppIpc } from "./trusted-app.js";

const expected = "paseo://app";

function request(senderUrl: string, frameUrl = senderUrl, mainFrame = true) {
  const frame = { url: frameUrl };
  return {
    sender: {
      getType: () => "window",
      getURL: () => senderUrl,
      mainFrame: mainFrame ? frame : { url: senderUrl },
    },
    senderFrame: frame,
  } as Parameters<typeof isTrustedAppIpc>[0];
}

describe("privileged app IPC", () => {
  it("accepts the packaged and development app main frames", () => {
    expect(isTrustedAppIpc(request("paseo://app/workspace"), expected)).toBe(true);
    expect(
      isTrustedAppIpc(request("http://localhost:8081/workspace"), "http://localhost:8081"),
    ).toBe(true);
  });

  it("denies IPC after navigation to a foreign origin", () => {
    expect(isTrustedAppIpc(request("https://example.com/"), expected)).toBe(false);
    expect(isTrustedAppIpc(request("https://example.com/"), "http://localhost:8081")).toBe(false);
  });

  it("denies subframes, stale frames, and other hosts", () => {
    expect(isTrustedAppIpc(request("paseo://app/", "paseo://app/", false), expected)).toBe(false);
    expect(isTrustedAppIpc(request("paseo://app/", "https://example.com/"), expected)).toBe(false);
    expect(hasAppOrigin("paseo://evil/", expected)).toBe(false);
    expect(hasAppOrigin("file:///tmp/index.html", expected)).toBe(false);
  });
});
