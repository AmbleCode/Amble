import { describe, expect, it } from "vitest";
import {
  compilePattern,
  describeComputerAction,
  evaluateComputerAction,
  evaluateComputerChain,
  isValidComputerPattern,
  parseComputerPolicy,
  wideningComputerPolicy,
  type ComputerActionKind,
  type ComputerPolicy,
  type ComputerRule,
} from "./evaluator.js";

const ALL: ComputerActionKind[] = ["navigate", "interact", "download", "upload", "command", "file"];
const deny = (pattern: string, kinds: ComputerActionKind[] = ["navigate"]): ComputerRule => ({
  effect: "deny",
  kinds,
  pattern,
});
const allow = (pattern: string, kinds: ComputerActionKind[] = ["navigate"]): ComputerRule => ({
  effect: "allow",
  kinds,
  pattern,
});
const policy = (rules: ComputerRule[], extra: Partial<ComputerPolicy> = {}): ComputerPolicy => ({
  revision: 1,
  rules,
  ...extra,
});
const nav = (p: ComputerPolicy | null, url: string) =>
  evaluateComputerAction(p, { kind: "navigate", url }).effect;

describe("default behavior", () => {
  it("allows everything without a policy or rules", () => {
    expect(nav(null, "https://anything.example/")).toBe("allow");
    expect(nav(policy([]), "https://anything.example/")).toBe("allow");
    expect(evaluateComputerAction(policy([]), { kind: "command" }).effect).toBe("allow");
  });
  it("denies unmatched actions only when the owner chose an allow list", () => {
    const p = policy([allow("good.com")], { defaultEffect: "deny" });
    expect(nav(p, "https://good.com/")).toBe("allow");
    expect(nav(p, "https://other.com/")).toBe("deny");
    expect(evaluateComputerAction(p, { kind: "command" })).toMatchObject({
      effect: "deny",
      reason: "default",
    });
  });
  it("fails closed on an unparseable or non-web URL once a policy exists", () => {
    const p = policy([]);
    for (const url of [
      "not a url",
      "javascript:alert(1)",
      "file:///etc/passwd",
      "data:text/html,x",
    ])
      expect(evaluateComputerAction(p, { kind: "navigate", url })).toMatchObject({
        effect: "deny",
        reason: "unparseable_url",
      });
  });
});

describe("precedence", () => {
  it("deny wins regardless of order", () => {
    const a = policy([allow("example.com"), deny("example.com")]);
    const b = policy([deny("example.com"), allow("example.com")]);
    expect(nav(a, "https://example.com/")).toBe("deny");
    expect(nav(b, "https://example.com/")).toBe("deny");
  });
  it("a broad allow cannot override a narrower deny", () => {
    const p = policy([allow("*"), deny("*.bank.com")], { defaultEffect: "deny" });
    expect(nav(p, "https://www.bank.com/")).toBe("deny");
    expect(nav(p, "https://news.com/")).toBe("allow");
  });
  it("reports the first matching rule of the winning effect", () => {
    const p = policy([allow("example.com"), deny("a.example.com"), deny("*.example.com")]);
    expect(evaluateComputerAction(p, { kind: "navigate", url: "https://a.example.com/" })).toEqual({
      effect: "deny",
      reason: "rule",
      ruleIndex: 1,
    });
    expect(evaluateComputerAction(p, { kind: "navigate", url: "https://example.com/" })).toEqual({
      effect: "allow",
      reason: "rule",
      ruleIndex: 0,
    });
  });
  it("only applies rules to their action kinds", () => {
    const p = policy([deny("example.com", ["interact"])]);
    expect(nav(p, "https://example.com/")).toBe("allow");
    expect(
      evaluateComputerAction(p, { kind: "interact", url: "https://example.com/" }).effect,
    ).toBe("deny");
  });
  it("a `*` rule applies to hostless actions such as commands and files", () => {
    const p = policy([deny("*", ["command", "file"])]);
    expect(evaluateComputerAction(p, { kind: "command" }).effect).toBe("deny");
    expect(evaluateComputerAction(p, { kind: "file" }).effect).toBe("deny");
    expect(evaluateComputerAction(p, { kind: "upload" }).effect).toBe("allow");
  });
  it("host rules never match a hostless action", () => {
    const p = policy([deny("example.com", ALL)]);
    expect(evaluateComputerAction(p, { kind: "command" }).effect).toBe("allow");
  });
});

describe("host matching and normalization", () => {
  const p = policy([deny("example.com")]);
  it("matches case-insensitively and ignores a trailing dot", () => {
    expect(nav(p, "https://EXAMPLE.com/")).toBe("deny");
    expect(nav(p, "https://example.com./")).toBe("deny");
    expect(nav(policy([deny("EXAMPLE.COM.")]), "https://example.com/")).toBe("deny");
  });
  it("exact host does not match subdomains", () => {
    expect(nav(p, "https://www.example.com/")).toBe("allow");
  });
  it("wildcard matches any subdomain depth but not the apex", () => {
    const w = policy([deny("*.example.com")]);
    expect(nav(w, "https://a.example.com/")).toBe("deny");
    expect(nav(w, "https://a.b.example.com/")).toBe("deny");
    expect(nav(w, "https://example.com/")).toBe("allow");
  });
  it("rejects lookalike hosts for exact and wildcard patterns", () => {
    const w = policy([deny("*.example.com"), deny("example.com")]);
    for (const url of [
      "https://evilexample.com/",
      "https://example.com.evil.com/",
      "https://example.co/",
      "https://notexample.com/",
      "https://example-com.evil.net/",
      "https://examp1e.com/",
    ])
      expect(nav(w, url)).toBe("allow");
  });
  it("allow rules do not match lookalikes either", () => {
    const a = policy([allow("good.com"), allow("*.good.com")], { defaultEffect: "deny" });
    for (const url of ["https://goodd.com/", "https://good.com.evil.io/", "https://agood.com/"])
      expect(nav(a, url)).toBe("deny");
  });
  it("uses the real host for userinfo tricks", () => {
    const a = policy([allow("good.com")], { defaultEffect: "deny" });
    expect(nav(a, "https://good.com@evil.com/")).toBe("deny");
    expect(nav(a, "https://good.com:pw@evil.com/")).toBe("deny");
    expect(nav(a, "https://evil.com@good.com/")).toBe("allow");
    expect(nav(policy([deny("evil.com")]), "https://good.com@evil.com/")).toBe("deny");
    expect(nav(a, "https://good.com%40evil.com/")).toBe("deny");
    // WHATWG (and Chromium) end the authority at the backslash: the host really is good.com.
    expect(nav(a, "https://good.com\\@evil.com/")).toBe("allow");
    expect(nav(policy([deny("evil.com")]), "https://good.com\\@evil.com/")).toBe("allow");
  });
  it("normalizes IDN and punycode to the same host and keeps homoglyphs distinct", () => {
    expect(nav(policy([deny("bücher.example")]), "https://xn--bcher-kva.example/")).toBe("deny");
    expect(nav(policy([deny("xn--bcher-kva.example")]), "https://BÜCHER.example/")).toBe("deny");
    // Cyrillic a (U+0430) is not Latin a.
    expect(nav(policy([deny("apple.com")]), "https://аpple.com/")).toBe("allow");
    expect(nav(policy([allow("apple.com")], { defaultEffect: "deny" }), "https://аpple.com/")).toBe(
      "deny",
    );
    expect(nav(policy([deny("*.bücher.example")]), "https://shop.xn--bcher-kva.example/")).toBe(
      "deny",
    );
  });
  it("normalizes numeric IPv4 forms and IPv6", () => {
    expect(nav(policy([deny("127.0.0.1")]), "http://2130706433/")).toBe("deny");
    expect(nav(policy([deny("127.0.0.1")]), "http://0x7f.1/")).toBe("deny");
    expect(nav(policy([deny("127.0.0.1")]), "http://0177.0.0.1/")).toBe("deny");
    expect(nav(policy([deny("[::1]")]), "http://[::1]:8080/")).toBe("deny");
    expect(nav(policy([deny("[0:0:0:0:0:0:0:1]")]), "http://[::1]/")).toBe("deny");
  });
  it("ignores query and fragment when matching hosts", () => {
    expect(
      nav(policy([allow("good.com")], { defaultEffect: "deny" }), "https://evil.com/?u=good.com"),
    ).toBe("deny");
    expect(
      nav(policy([allow("good.com")], { defaultEffect: "deny" }), "https://evil.com/#good.com"),
    ).toBe("deny");
  });
});

describe("ports", () => {
  it("a portless pattern covers every port, a ported pattern one effective port", () => {
    expect(nav(policy([deny("example.com")]), "https://example.com:8443/")).toBe("deny");
    const only = policy([deny("example.com:8443")]);
    expect(nav(only, "https://example.com:8443/")).toBe("deny");
    expect(nav(only, "https://example.com/")).toBe("allow");
    expect(nav(only, "https://example.com:9443/")).toBe("allow");
  });
  it("treats the scheme default port as explicit", () => {
    const p = policy([deny("example.com:443")]);
    expect(nav(p, "https://example.com/")).toBe("deny");
    expect(nav(p, "https://example.com:443/")).toBe("deny");
    expect(nav(p, "http://example.com/")).toBe("allow");
    expect(nav(policy([deny("example.com:80")]), "http://example.com:80/")).toBe("deny");
  });
  it("an allow list on one port does not admit another", () => {
    const a = policy([allow("good.com:443")], { defaultEffect: "deny" });
    expect(nav(a, "https://good.com:8443/")).toBe("deny");
    expect(nav(a, "https://good.com/")).toBe("allow");
  });
  it("a port inside the userinfo is not the port", () => {
    const a = policy([allow("good.com:443")], { defaultEffect: "deny" });
    expect(nav(a, "https://good.com:443@evil.com/")).toBe("deny");
  });
});

describe("paths", () => {
  it("prefix patterns match the directory and everything under it", () => {
    const p = policy([deny("example.com/admin/*")]);
    expect(nav(p, "https://example.com/admin")).toBe("deny");
    expect(nav(p, "https://example.com/admin/")).toBe("deny");
    expect(nav(p, "https://example.com/admin/users?x=1#y")).toBe("deny");
    expect(nav(p, "https://example.com/administrator")).toBe("allow");
    expect(nav(p, "https://example.com/")).toBe("allow");
  });
  it("exact patterns match only that path", () => {
    const p = policy([deny("example.com/login")]);
    expect(nav(p, "https://example.com/login")).toBe("deny");
    expect(nav(p, "https://example.com/login/")).toBe("deny");
    expect(nav(p, "https://example.com/login/extra")).toBe("allow");
  });
  it("resists encoding, case, slash and dot-segment bypasses", () => {
    const p = policy([deny("example.com/admin/*")]);
    for (const url of [
      "https://example.com/ADMIN/x",
      "https://example.com/%61dmin/x",
      "https://example.com/%41dmin/x",
      "https://example.com//admin/x",
      "https://example.com/a/../admin/x",
      "https://example.com/a/%2e%2e/admin/x",
      "https://example.com/admin%2fx",
      "https://example.com/admin%5cx",
      "https://example.com\\admin\\x",
    ])
      expect(nav(p, url), url).toBe("deny");
  });
  it("a path allow list does not admit sibling paths", () => {
    const a = policy([allow("docs.example.com/public/*")], { defaultEffect: "deny" });
    expect(nav(a, "https://docs.example.com/public/a")).toBe("allow");
    expect(nav(a, "https://docs.example.com/private/a")).toBe("deny");
    expect(nav(a, "https://docs.example.com/public/../private/a")).toBe("deny");
  });
  it("a path rule never matches other hosts", () => {
    expect(nav(policy([deny("example.com/admin/*")]), "https://evil.com/admin/x")).toBe("allow");
  });
});

describe("redirect chains", () => {
  const p = policy([deny("evil.com")]);
  it("denies when any hop is denied, even if the first is allowed", () => {
    expect(
      evaluateComputerChain(p, "navigate", [
        "https://good.com/",
        "https://tracker.net/r",
        "https://evil.com/landing",
      ]),
    ).toMatchObject({ effect: "deny", hop: 2, ruleIndex: 0 });
  });
  it("denies when the entry hop is denied", () => {
    expect(evaluateComputerChain(p, "navigate", ["https://evil.com/"])).toMatchObject({
      effect: "deny",
      hop: 0,
    });
  });
  it("allows a fully allowed chain and an empty chain", () => {
    expect(evaluateComputerChain(p, "navigate", ["https://a.com/", "https://b.com/"]).effect).toBe(
      "allow",
    );
    expect(evaluateComputerChain(p, "navigate", []).effect).toBe("allow");
  });
  it("allow lists apply to every hop", () => {
    const a = policy([allow("good.com")], { defaultEffect: "deny" });
    expect(
      evaluateComputerChain(a, "navigate", ["https://good.com/", "https://other.com/"]),
    ).toMatchObject({
      effect: "deny",
      hop: 1,
    });
  });
  it("a malformed hop denies the chain", () => {
    expect(evaluateComputerChain(p, "navigate", ["https://a.com/", "javascript:x"])).toMatchObject({
      effect: "deny",
      reason: "unparseable_url",
      hop: 1,
    });
  });
});

describe("pattern validation", () => {
  it("accepts well-formed patterns", () => {
    for (const pattern of [
      "*",
      "example.com",
      "*.example.com",
      "example.com:8443",
      "*.example.com:443/path/*",
      "example.com/a/b",
      "[::1]",
      "[::1]:8080",
      "127.0.0.1",
      "bücher.example",
    ])
      expect(isValidComputerPattern(pattern), pattern).toBe(true);
  });
  it("rejects malformed or dangerous patterns", () => {
    for (const pattern of [
      "",
      "  ",
      "*.com",
      "*.*.example.com",
      "ex*mple.com",
      "example.com:0",
      "example.com:70000",
      "example.com:abc",
      "user@example.com",
      "https://example.com",
      "example.com/a*b/c",
      "*.127.0.0.1",
      "exa mple.com",
      "x".repeat(400),
    ])
      expect(isValidComputerPattern(pattern), pattern).toBe(false);
  });
  it("compiles hosts to their ASCII form", () => {
    expect(compilePattern("Bücher.Example.")?.host).toBe("xn--bcher-kva.example");
  });
});

describe("policy parsing and widening", () => {
  it("parses a valid policy and rejects invalid ones", () => {
    expect(parseComputerPolicy({ revision: 0, rules: [deny("a.com")] })).not.toBeNull();
    expect(parseComputerPolicy({ revision: 0, rules: [deny("*.com")] })).toBeNull();
    expect(parseComputerPolicy({ revision: 0, rules: [], extra: 1 })).toBeNull();
    expect(
      parseComputerPolicy({
        revision: 0,
        rules: [{ effect: "deny", kinds: [], pattern: "a.com" }],
      }),
    ).toBeNull();
    expect(parseComputerPolicy({ revision: -1, rules: [] })).toBeNull();
    expect(
      parseComputerPolicy({ revision: 0, rules: Array.from({ length: 65 }, () => deny("a.com")) }),
    ).toBeNull();
    expect(parseComputerPolicy("x")).toBeNull();
  });
  it("classifies loosening changes as widening", () => {
    const base = policy([deny("a.com")]);
    // Nothing saved means BASIC applies (ADR-0250): a first policy that leaves private hosts open loosens.
    expect(wideningComputerPolicy(null, base)).toBe(true);
    expect(wideningComputerPolicy(null, policy([], { defaultEffect: "deny" }))).toBe(false);
    expect(wideningComputerPolicy(base, policy([deny("a.com"), deny("b.com")]))).toBe(false);
    expect(wideningComputerPolicy(base, policy([]))).toBe(true);
    expect(wideningComputerPolicy(base, policy([deny("a.com"), allow("c.com")]))).toBe(true);
    expect(wideningComputerPolicy(base, policy([deny("A.com ")]))).toBe(false);
    expect(wideningComputerPolicy(policy([], { defaultEffect: "deny" }), policy([]))).toBe(true);
    expect(wideningComputerPolicy(policy([], { preview: true }), policy([]))).toBe(true);
    expect(wideningComputerPolicy(policy([]), policy([], { preview: true }))).toBe(false);
  });
});

describe("describeComputerAction", () => {
  it("shows host and kind but never path, query, credentials or typed text", () => {
    const described = describeComputerAction({
      kind: "navigate",
      url: "https://user:secret@Example.com/private/path?token=abc#frag",
      verb: "Open a page",
    });
    expect(described).toEqual({ kind: "navigate", host: "example.com", detail: "Open a page" });
    expect(JSON.stringify(described)).not.toMatch(/secret|token|private|frag/);
    const typed = describeComputerAction({
      kind: "interact",
      url: "https://example.com/",
      verb: "Type into a field",
      characters: 12,
    });
    expect(typed.detail).toBe("Type into a field (12 characters, text hidden)");
  });
});
