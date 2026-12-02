import { describe, expect, it } from "vitest";
import { isLocalPreviewHost } from "./local-host";

const host = (type: string, endpoint: string, connectionStatus = "online") => ({
  connectionStatus,
  activeConnection: { type, endpoint },
});

describe("local preview host eligibility", () => {
  it.each(["directPipe", "directSocket"])("supports local %s", (type) => {
    expect(isLocalPreviewHost(host(type, "local"))).toBe(true);
  });
  it.each(["127.0.0.1:1234", "localhost:1234"])("supports loopback %s", (endpoint) => {
    expect(isLocalPreviewHost(host("directTcp", endpoint))).toBe(true);
  });
  it.each(["relay", "remoteSsh"])("denies %s", (type) => {
    expect(isLocalPreviewHost(host(type, "local"))).toBe(false);
  });
  it("denies LAN, missing and disconnected hosts", () => {
    expect(isLocalPreviewHost(host("directTcp", "192.168.1.2:1234"))).toBe(false);
    expect(isLocalPreviewHost(null)).toBe(false);
    expect(isLocalPreviewHost({ connectionStatus: "online", activeConnection: null })).toBe(false);
    expect(isLocalPreviewHost(host("directPipe", "local", "offline"))).toBe(false);
  });
});
