import { describe, expect, test } from "vitest";
import { isLocalNetworkUrl, mayOpenUntrustedCertificate } from "./policy.js";

describe("local certificate policy", () => {
  test("counts only loopback, private IPv4 and mDNS names as local", () => {
    const local = [
      "https://localhost:8443/",
      "https://127.0.0.1/",
      "https://[::1]:3000/",
      "https://10.1.2.3/",
      "https://172.16.0.1/",
      "https://192.168.1.10/",
      "https://nas.local/",
    ];
    const remote = [
      "https://example.com/",
      "https://172.32.0.1/",
      "https://192.169.0.1/",
      "https://localhost.example.com/",
      "not a url",
    ];
    expect(local.filter((url) => !isLocalNetworkUrl(url))).toEqual([]);
    expect(remote.filter(isLocalNetworkUrl)).toEqual([]);
  });

  test("never offers a revoked certificate or a public address", () => {
    const self = "net::ERR_CERT_AUTHORITY_INVALID";
    expect(mayOpenUntrustedCertificate("https://localhost/", self)).toBe(true);
    expect(mayOpenUntrustedCertificate("https://localhost/", "net::ERR_CERT_REVOKED")).toBe(false);
    expect(mayOpenUntrustedCertificate("https://example.com/", self)).toBe(false);
  });
});
