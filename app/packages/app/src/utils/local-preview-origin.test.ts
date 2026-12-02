import { describe, expect, it } from "vitest";
import { isLocalPreviewHost } from "./local-preview-origin";

describe("local preview origins", () => {
  it.each([undefined, null])(
    "handles a native runtime without browser location: %s",
    (location) => {
      expect(isLocalPreviewHost(location)).toBe(false);
    },
  );

  it.each(["localhost", "app--workspace.localhost", "LOCALHOST"])(
    "allows the existing HTTP loopback gateway: %s",
    (hostname) => {
      expect(isLocalPreviewHost({ hostname, protocol: "http:" })).toBe(true);
    },
  );

  it.each([
    { hostname: "localhost", protocol: "https:" },
    { hostname: "localhost.example.com", protocol: "http:" },
    { hostname: "notlocalhost", protocol: "http:" },
  ])("rejects unsupported gateway origins: %s", (location) => {
    expect(isLocalPreviewHost(location)).toBe(false);
  });
});
