import { describe, expect, it } from "vitest";
import { BOT_APPROVAL_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import { evaluateBotApproval, neverAllowedComputerTarget } from "./precedence.js";

const base = {
  surface: "connection" as const,
  kind: "other" as const,
  host: null,
  deniedByPolicy: false,
  standing: null,
  defaultAsk: false,
  ownerCanAnswer: true,
};

describe("neverAllowedComputerTarget (the fixed host floor)", () => {
  it.each([
    // Cloud instance-metadata and account-credential endpoints, every address form.
    "http://169.254.169.254/latest/meta-data/",
    "http://169.254.169.254:80/latest/meta-data/",
    "http://169.254.170.2/v2/credentials",
    "http://169.254.0.23/latest/meta-data/",
    "http://100.100.100.200/latest/meta-data/",
    "http://192.0.0.192/opc/v1/instance/",
    "http://[::ffff:169.254.169.254]/",
    "http://[::ffff:a9fe:a9fe]/",
    "http://[::a9fe:a9fe]/",
    "http://[64:ff9b::169.254.169.254]/",
    "http://[64:ff9b::a9fe:a9fe]/",
    "http://[fd00:ec2::254]/",
    // Name forms.
    "http://metadata/",
    "http://metadata.google.internal/",
    "http://metadata.google.internal./computeMetadata/",
    "http://metadata.goog/",
    "http://instance-data/",
    "http://instance-data.ec2.internal/",
    "http://metadata.tencentyun.com/",
    // The daemon's own API ports on loopback, including the wildcard addresses that name this host.
    "http://localhost:6767/api",
    "http://127.0.0.1:6767/",
    "http://[::1]:6767/",
    "http://0.0.0.0:6767/",
    "http://[::]:6767/",
    // URLs that carry credentials.
    "https://user:pass@example.com/",
    "https://user@example.com/",
  ])("%s is never allowed", (url) => {
    expect(neverAllowedComputerTarget(url, [6767])).toBe(true);
  });

  it.each([
    // ADR-0250: private and local targets are refused by default but an Owner may approve them.
    "http://192.168.1.5/",
    "http://10.0.0.7/",
    "http://172.16.4.2/",
    "http://169.254.9.9/",
    "http://100.64.0.7/",
    "http://[fd00::1]/",
    "http://[fe80::1]/",
    "http://printer.local/",
    "http://router.internal/",
    "http://nas.lan/",
    "http://device.localdomain/",
    "http://home.home.arpa/",
    "http://intranet/",
    "http://nas/",
    // Public, the Bot's own dev server, and addresses the policy evaluator judges.
    "https://example.com/",
    "http://localhost:3000/",
    "http://127.0.0.1:5173/app",
    "http://0.0.0.0:3000/",
    "http://[::]:3000/",
    "not a url",
    "about:blank",
    "file:///etc/passwd",
  ])("%s is not on the floor", (url) => {
    expect(neverAllowedComputerTarget(url, [6767])).toBe(false);
  });

  it("cannot be widened by a caller-supplied protected port list", () => {
    expect(neverAllowedComputerTarget("http://localhost:6767/", [])).toBe(true);
    expect(neverAllowedComputerTarget("http://localhost:6767/", [3000])).toBe(true);
  });
});

describe("evaluateBotApproval", () => {
  it("layer 1 (never allowed) cannot be overridden by any later layer", () => {
    const result = evaluateBotApproval({
      ...base,
      surface: "computer",
      kind: "send",
      standing: "always",
      defaultAsk: false,
      target: { url: "http://169.254.169.254/latest/meta-data/", protectedPorts: [6767] },
    });
    expect(result.outcome).toBe("never");
    expect(result.layer).toBe("never_allowed");
    expect(result.code).toBe(BOT_APPROVAL_DIAGNOSTIC_CODES.NEVER_ALLOWED);
    expect(result.answers).toEqual([]);
  });

  it("a private LAN address is not on the floor and may be approved", () => {
    const result = evaluateBotApproval({
      ...base,
      surface: "computer",
      kind: "other",
      defaultAsk: true,
      target: { url: "http://192.168.1.5/", protectedPorts: [6767] },
    });
    expect(result.outcome).toBe("ask");
    expect(result.layer).toBe("default_ask");
  });

  it.each(["pay", "delete", "send", "share", "post"] as const)(
    "layer 2: %s asks even when the surface says no ask",
    (kind) => {
      const result = evaluateBotApproval({ ...base, kind, defaultAsk: false });
      expect(result.outcome).toBe("ask");
      expect(result.layer).toBe("always_ask");
      expect(result.code).toBe(BOT_APPROVAL_DIAGNOSTIC_CODES.ASK_REQUIRED);
    },
  );

  it.each(["pay", "share"] as const)("%s offers only Allow once", (kind) => {
    const result = evaluateBotApproval({ ...base, kind });
    expect(result.answers).toEqual(["once"]);
  });

  it.each(["delete", "send", "post"] as const)("%s offers the three allows", (kind) => {
    const result = evaluateBotApproval({ ...base, kind });
    expect(result.answers).toEqual(["once", "conversation", "always"]);
  });

  it("layer 3: an Owner standing answer resolves the always-ask ask", () => {
    const result = evaluateBotApproval({
      ...base,
      kind: "delete",
      standing: "conversation",
    });
    expect(result.outcome).toBe("allow");
    expect(result.layer).toBe("owner_answer");
    expect(result.answeredBy).toBe("conversation");
  });

  it("layer 3: a deny rule beats an Owner standing answer", () => {
    const result = evaluateBotApproval({
      ...base,
      kind: "send",
      deniedByPolicy: true,
      standing: "always",
    });
    expect(result.outcome).toBe("deny");
    expect(result.layer).toBe("owner_answer");
  });

  it("a standing answer never covers pay, share, credential_change or other", () => {
    for (const kind of ["pay", "share", "credential_change"] as const) {
      const result = evaluateBotApproval({
        ...base,
        kind,
        standing: "always",
        defaultAsk: false,
      });
      expect(result.outcome).toBe("ask");
    }
    // `other` is not made safe by a standing answer; the surface default still decides.
    const none = evaluateBotApproval({ ...base, kind: "other", defaultAsk: false });
    const claimed = evaluateBotApproval({
      ...base,
      kind: "other",
      standing: "always",
      defaultAsk: false,
    });
    expect(claimed).toEqual(none);
    expect(claimed.answeredBy).toBeUndefined();
  });

  it("layer 4: Smart mode never approves, even when a caller says the model approved", () => {
    const result = evaluateBotApproval({
      ...base,
      kind: "other",
      defaultAsk: false,
      smartApprovedLowRisk: true,
    });
    expect(result.outcome).toBe("ask");
    expect(result.layer).toBe("smart");
    expect(result.code).toBe(BOT_APPROVAL_DIAGNOSTIC_CODES.AUTOREVIEW_DISABLED);
    expect(result.answers).toContain("once");
  });

  it("layer 5: the surface default asks, and the ask falls back to deny with no Owner UI", () => {
    const asked = evaluateBotApproval({ ...base, kind: "other", defaultAsk: true });
    expect(asked.outcome).toBe("ask");
    expect(asked.layer).toBe("default_ask");
    const unreachable = evaluateBotApproval({
      ...base,
      kind: "other",
      defaultAsk: true,
      ownerCanAnswer: false,
    });
    expect(unreachable.outcome).toBe("deny");
    expect(unreachable.code).toBe(BOT_APPROVAL_DIAGNOSTIC_CODES.UI_UNREACHABLE);
  });

  it("no UI denies an always-ask kind too", () => {
    const result = evaluateBotApproval({
      ...base,
      kind: "pay",
      ownerCanAnswer: false,
    });
    expect(result.outcome).toBe("deny");
    expect(result.code).toBe(BOT_APPROVAL_DIAGNOSTIC_CODES.UI_UNREACHABLE);
  });

  it("a website credential change is a hand-off, never a Bot action", () => {
    const result = evaluateBotApproval({
      ...base,
      surface: "computer",
      kind: "credential_change",
      standing: "always",
    });
    expect(result.outcome).toBe("handoff");
    expect(result.code).toBe(BOT_APPROVAL_DIAGNOSTIC_CODES.CREDENTIAL_HANDOFF);
  });

  it("a credential rotated through a connection asks like the other kinds", () => {
    const result = evaluateBotApproval({ ...base, kind: "credential_change" });
    expect(result.outcome).toBe("ask");
  });

  it("allows only where no layer asks", () => {
    const result = evaluateBotApproval({ ...base, kind: "other", defaultAsk: false });
    expect(result.outcome).toBe("allow");
    expect(result.code).toBe(BOT_APPROVAL_DIAGNOSTIC_CODES.ALLOWED);
  });

  it("every outcome carries a diagnostic code", () => {
    const requests = [
      base,
      { ...base, kind: "send" as const },
      { ...base, kind: "send" as const, deniedByPolicy: true },
      { ...base, kind: "send" as const, ownerCanAnswer: false },
      { ...base, surface: "computer" as const, target: { url: "http://127.0.0.1:6767/" } },
      { ...base, surface: "computer" as const, kind: "credential_change" as const },
    ];
    for (const request of requests) {
      const result = evaluateBotApproval(request);
      expect(result.code).toMatch(/^BOT_/);
    }
  });
});
