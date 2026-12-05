import { describe, expect, it } from "vitest";
import {
  EgressConfigSchema,
  LIMITED_DOMAINS,
  PROVIDER_DOMAINS,
  parseEgressEnvironment,
  renderDnsmasqConfig,
  renderNftRuleset,
  resolveEgress,
} from "./egress-policy.js";

const platform = {
  controlUrl: "https://amble-cloud-control.fly.dev/v1/cloud-runtime/abc/heartbeat",
  relayEndpoint: "relay.example.net:443",
};

describe("egress configuration", () => {
  it("normalizes extra domains and defaults to none", () => {
    const config = EgressConfigSchema.parse({
      level: "limited",
      allowedDomains: [" Example.COM "],
    });
    expect(config.allowedDomains).toEqual(["example.com"]);
    expect(EgressConfigSchema.parse({ level: "none" }).allowedDomains).toEqual([]);
  });

  it("rejects wildcards, paths, schemes, bare labels and unknown fields", () => {
    for (const bad of [
      "*.example.com",
      "example.com/path",
      "https://example.com",
      "localhost",
      "",
    ]) {
      expect(
        EgressConfigSchema.safeParse({ level: "limited", allowedDomains: [bad] }).success,
      ).toBe(false);
    }
    expect(EgressConfigSchema.safeParse({ level: "limited", extra: true }).success).toBe(false);
    expect(EgressConfigSchema.safeParse({ level: "open" }).success).toBe(false);
  });

  it("returns null for no policy and refuses malformed JSON", () => {
    expect(parseEgressEnvironment(undefined)).toBeNull();
    expect(parseEgressEnvironment('{"level":"full"}')?.level).toBe("full");
    expect(() => parseEgressEnvironment("{not json")).toThrow("CLOUD_EGRESS_INVALID");
    expect(() => parseEgressEnvironment('{"level":"nope"}')).toThrow("CLOUD_EGRESS_INVALID");
  });
});

describe("resolved allowlist", () => {
  it("always allows the control service, the relay and provider APIs", () => {
    const none = resolveEgress({ level: "none", allowedDomains: [] }, platform);
    expect(none.domains).toContain("amble-cloud-control.fly.dev");
    expect(none.domains).toContain("relay.example.net");
    for (const domain of PROVIDER_DOMAINS) expect(none.domains).toContain(domain);
    expect(none.domains).not.toContain("github.com");
  });

  it("adds registries and source hosts at limited, plus the operator's domains", () => {
    const limited = resolveEgress(
      { level: "limited", allowedDomains: ["internal.corp.example"] },
      platform,
    );
    for (const domain of LIMITED_DOMAINS) expect(limited.domains).toContain(domain);
    expect(limited.domains).toContain("internal.corp.example");
    expect(new Set(limited.domains).size).toBe(limited.domains.length);
  });

  it("allows an IP-literal relay directly instead of resolving it", () => {
    const resolved = resolveEgress(
      { level: "none", allowedDomains: [] },
      { controlUrl: platform.controlUrl, relayEndpoint: "203.0.113.7:443" },
    );
    expect(resolved.addresses).toEqual(["203.0.113.7"]);
    expect(resolved.domains).not.toContain("203.0.113.7");
  });

  it("ignores a missing or unparsable relay without failing", () => {
    const resolved = resolveEgress({ level: "none", allowedDomains: [] }, { controlUrl: "x" });
    expect(resolved.domains).toContain("anthropic.com");
  });
});

describe("rendered configuration", () => {
  it("makes dnsmasq answer only for listed domains and fill both nft sets", () => {
    const text = renderDnsmasqConfig({ domains: ["github.com"], upstream: "fdaa::3" });
    expect(text).toContain("no-resolv");
    expect(text).toContain("server=/github.com/fdaa::3");
    expect(text).toContain("nftset=/github.com/4#inet#egress#allowed4,6#inet#egress#allowed6");
    expect(text).not.toMatch(/^server=[^/]/mu);
  });

  it("refuses an invalid domain or upstream so no config is written", () => {
    expect(() => renderDnsmasqConfig({ domains: ["bad domain"], upstream: "1.1.1.1" })).toThrow(
      "EGRESS_DOMAIN_INVALID",
    );
    expect(() => renderDnsmasqConfig({ domains: ["a.com"], upstream: "x; rm -rf /" })).toThrow(
      "EGRESS_UPSTREAM_INVALID",
    );
  });

  it("rejects the computer user's other traffic and leaves root alone", () => {
    const text = renderNftRuleset({ uid: 1000, addresses: ["203.0.113.7", "2001:db8::1"] });
    expect(text).toContain("meta skuid 1000 reject");
    expect(text).toContain("meta skuid 1000 ip daddr @allowed4 accept");
    expect(text).toContain("meta skuid 1000 ip6 daddr @allowed6 accept");
    expect(text).toContain("elements = { 203.0.113.7 }");
    expect(text).toContain("elements = { 2001:db8::1 }");
    expect(text.indexOf("accept")).toBeLessThan(text.indexOf("reject"));
    expect(text).not.toContain("skuid 0");
  });

  it("refuses a uid that is root or not an integer", () => {
    expect(() => renderNftRuleset({ uid: 0, addresses: [] })).toThrow("EGRESS_UID_INVALID");
    expect(() => renderNftRuleset({ uid: 1.5, addresses: [] })).toThrow("EGRESS_UID_INVALID");
  });
});
