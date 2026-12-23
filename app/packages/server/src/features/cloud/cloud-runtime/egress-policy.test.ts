import { describe, expect, it } from "vitest";
import {
  EgressConfigSchema,
  LIMITED_DOMAINS,
  PROVIDER_DOMAINS,
  parseEgressEnvironment,
  renderDnsmasqConfig,
  renderNftRuleset,
  renderOpenDnsmasqConfig,
  renderOpenNftRuleset,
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
    expect(EgressConfigSchema.safeParse({ level: "everything" }).success).toBe(false);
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

describe("open policy", () => {
  const rules = renderOpenNftRuleset({ uid: 1000 });
  const line = (text: string) => rules.indexOf(text);

  it.each([25, 465, 587, 2465, 2525, 2587])("rejects outbound mail on port %i", (port) => {
    const rule = rules.split("\n").find((item) => item.includes("tcp dport"));
    expect(rule).toMatch(new RegExp(`[{ ]${port}[, ]`, "u"));
    expect(rule).toContain("reject");
  });

  it.each([23, 135, 137, 139, 445])("rejects the scan-prone port %i", (port) => {
    const rule = rules.split("\n").find((item) => item.includes("tcp dport"));
    expect(rule).toMatch(new RegExp(`[{ ]${port}[, ]`, "u"));
  });

  it("applies the rate ceilings before the established shortcut", () => {
    for (const ceiling of ["mbytes/second", "dport 22 ct state new", "ct state new limit rate"]) {
      expect(line(ceiling)).toBeGreaterThan(line('oifname "lo" accept'));
      expect(line(ceiling)).toBeLessThan(line("ct state established"));
    }
    expect(rules).toContain("udp dport != { 53, 123, 443 } reject");
  });

  it.each([
    "10.0.0.0/8",
    "172.16.0.0/12",
    "192.168.0.0/16",
    "100.64.0.0/10",
    "169.254.0.0/16",
    "fc00::/7",
    "fe80::/10",
    "::ffff:0:0/96",
  ])("lists %s as blocked", (range) => {
    expect(rules).toContain(range);
  });

  it("does not block web ports and has no catch-all reject", () => {
    expect(rules).not.toMatch(/tcp dport[^\n]*\b(?:80|443)\b/u);
    expect(rules).not.toMatch(/skuid 1000 reject/u);
    expect(rules).toContain("policy accept");
    expect(rules).not.toContain("0.0.0.0/0");
    expect(rules).not.toContain("::/0");
  });

  it("checks loopback first and mail ports before the established shortcut", () => {
    expect(line('oifname "lo" accept')).toBeLessThan(line("tcp dport"));
    expect(line("tcp dport")).toBeLessThan(line("ct state established"));
    expect(line("ct state established")).toBeLessThan(line("@blocked4 reject"));
  });

  it("leaves root alone and refuses to render for root", () => {
    expect(rules).not.toContain("skuid 0");
    expect(() => renderOpenNftRuleset({ uid: 0 })).toThrow("EGRESS_UID_INVALID");
  });

  it("forwards public names and answers NXDOMAIN for provider-internal zones", () => {
    const text = renderOpenDnsmasqConfig({ upstream: "fdaa::3" });
    expect(text).toContain("server=fdaa::3\n");
    expect(text).toContain("address=/internal/\n");
    expect(text).toContain("address=/flycast/\n");
    expect(() => renderOpenDnsmasqConfig({ upstream: "x; reboot" })).toThrow(
      "EGRESS_UPSTREAM_INVALID",
    );
  });

  it("does not change what limited and none allow", () => {
    for (const level of ["none", "limited"] as const) {
      const resolved = resolveEgress({ level, allowedDomains: [] }, platform);
      expect(resolved.domains).not.toContain("example.com");
      expect(renderNftRuleset({ uid: 1000, addresses: [] })).toContain("meta skuid 1000 reject");
    }
  });
});
