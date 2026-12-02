import { describe, expect, it } from "vitest";
import { classifyAddress, parseEndpoint, resolveEndpoint } from "./endpoint-policy.js";

const code = async (promise: Promise<unknown>) =>
  promise.then(
    () => "ok",
    (error: { code?: string }) => error.code,
  );

describe("AG-UI endpoint policy", () => {
  it("accepts https and normalizes", () => {
    const endpoint = parseEndpoint("https://Agents.Example.com/run");
    expect(endpoint.url).toBe("https://agents.example.com/run");
    expect(endpoint.hostPort).toBe("agents.example.com:443");
    expect(endpoint.loopback).toBe(false);
  });

  it("allows loopback over http for local development, and nothing else over http", () => {
    expect(parseEndpoint("http://127.0.0.1:8000/run").loopback).toBe(true);
    expect(parseEndpoint("http://localhost:8000/run").loopback).toBe(true);
    expect(parseEndpoint("http://[::1]:8000/run").loopback).toBe(true);
    expect(() => parseEndpoint("http://agents.example.com/run")).toThrow(/AGUI_ENDPOINT_BLOCKED/);
    expect(() => parseEndpoint("http://192.168.1.5/run")).toThrow(/AGUI_ENDPOINT_BLOCKED/);
  });

  it("rejects malformed endpoints", () => {
    for (const input of [
      "",
      "not a url",
      "ftp://example.com/x",
      "https://user:pw@example.com/x",
      "https://example.com/x#frag",
      `https://example.com/${"a".repeat(2100)}`,
    ]) {
      expect(() => parseEndpoint(input)).toThrow(/AGUI_ENDPOINT_INVALID/);
    }
  });

  it("refuses private, link-local and single-label hosts even over https", () => {
    for (const input of [
      "https://10.0.0.5/x",
      "https://192.168.0.2/x",
      "https://169.254.169.254/latest/meta-data",
      "https://0.0.0.0/x",
      "https://intranet/x",
      "https://[fe80::1]/x",
      "https://[::ffff:169.254.169.254]/x",
    ]) {
      expect(() => parseEndpoint(input), input).toThrow(/AGUI_ENDPOINT_BLOCKED/);
    }
  });

  it("classifies addresses", () => {
    expect(classifyAddress("8.8.8.8")).toBe("public");
    expect(classifyAddress("127.0.0.1")).toBe("loopback");
    expect(classifyAddress("100.64.0.1")).toBe("private");
    expect(classifyAddress("fd00::1")).toBe("private");
    expect(classifyAddress("169.254.1.1")).toBe("never");
    expect(classifyAddress("224.0.0.1")).toBe("never");
    expect(classifyAddress("::ffff:10.0.0.1")).toBe("private");
    expect(classifyAddress("garbage")).toBe("never");
  });

  it("refuses a public name that resolves to a private, loopback or link-local address", async () => {
    for (const address of ["10.1.2.3", "127.0.0.1", "169.254.169.254"]) {
      expect(
        await code(resolveEndpoint("https://agents.example.com/x", async () => [address])),
      ).toBe("AGUI_ENDPOINT_BLOCKED");
    }
  });

  it("refuses when any one answer is not public (rebinding mix)", async () => {
    expect(
      await code(
        resolveEndpoint("https://agents.example.com/x", async () => ["8.8.8.8", "10.0.0.1"]),
      ),
    ).toBe("AGUI_ENDPOINT_BLOCKED");
  });

  it("returns the address to connect to and reports resolver failure as unreachable", async () => {
    const ok = await resolveEndpoint("https://agents.example.com/x", async () => ["8.8.4.4"]);
    expect(ok.address).toBe("8.8.4.4");
    expect(
      await code(
        resolveEndpoint("https://agents.example.com/x", async () => {
          throw new Error("boom");
        }),
      ),
    ).toBe("AGUI_UNREACHABLE");
    expect((await resolveEndpoint("http://localhost:9/x")).address).toBe("127.0.0.1");
  });
});

describe("AG-UI private-network confirmation (ADR-0183)", () => {
  it("refuses a private literal by default and accepts it only when told the Owner confirmed it", () => {
    expect(() => parseEndpoint("https://192.168.1.20:8443/run")).toThrow(/AGUI_ENDPOINT_BLOCKED/);
    const endpoint = parseEndpoint("https://192.168.1.20:8443/run", { allowPrivate: true });
    expect(endpoint.hostPort).toBe("192.168.1.20:8443");
  });

  it("still refuses plain http, link-local, unspecified and single-label hosts when confirmed", () => {
    for (const input of [
      "http://192.168.1.20/run",
      "https://169.254.169.254/x",
      "https://0.0.0.0/x",
      "https://intranet/x",
      "https://[fe80::1]/x",
    ]) {
      expect(() => parseEndpoint(input, { allowPrivate: true }), input).toThrow(
        /AGUI_ENDPOINT_BLOCKED/,
      );
    }
  });

  it("allows a private answer only for the exact confirmed host:port", async () => {
    const url = "https://nas.lan.example/run";
    const resolver = async () => ["10.0.0.5"];
    expect(await code(resolveEndpoint(url, resolver))).toBe("AGUI_ENDPOINT_BLOCKED");
    expect(await code(resolveEndpoint(url, resolver, undefined, "nas.lan.example:8443"))).toBe(
      "AGUI_ENDPOINT_BLOCKED",
    );
    expect((await resolveEndpoint(url, resolver, undefined, "nas.lan.example:443")).address).toBe(
      "10.0.0.5",
    );
  });

  it("classifies again on every call: a confirmed host that now answers loopback or link-local is refused", async () => {
    const url = "https://nas.lan.example/run";
    let answer = "10.0.0.5";
    const resolver = async () => [answer];
    const confirmed = "nas.lan.example:443";
    expect((await resolveEndpoint(url, resolver, undefined, confirmed)).address).toBe("10.0.0.5");
    for (const rebound of ["127.0.0.1", "169.254.169.254", "0.0.0.0"]) {
      answer = rebound;
      expect(await code(resolveEndpoint(url, resolver, undefined, confirmed)), rebound).toBe(
        "AGUI_ENDPOINT_BLOCKED",
      );
    }
  });

  it("refuses a confirmed host whose answers mix a private and a link-local address", async () => {
    expect(
      await code(
        resolveEndpoint(
          "https://nas.lan.example/run",
          async () => ["10.0.0.5", "169.254.169.254"],
          undefined,
          "nas.lan.example:443",
        ),
      ),
    ).toBe("AGUI_ENDPOINT_BLOCKED");
  });

  it("does not let a confirmation turn a loopback name into a private one or the reverse", async () => {
    expect(
      (await resolveEndpoint("http://localhost:9/x", undefined, undefined, "x:1")).address,
    ).toBe("127.0.0.1");
  });
});
