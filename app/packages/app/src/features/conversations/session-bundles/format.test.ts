import { describe, expect, it } from "vitest";
import {
  parseSessionBundle,
  serializeSessionBundle,
  SESSION_BUNDLE_MAX_BYTES,
  type SessionBundle,
} from "./format";

export function fixture(): SessionBundle {
  return {
    format: "amble-session-reference",
    version: 1,
    purpose: "human-review-only",
    exportedAt: "2026-10-03T12:00:00.000Z",
    title: "Handoff",
    provider: "claude",
    model: "model",
    transcript: [{ kind: "user_message", timestamp: "today", text: "Please review" }],
    selection: { partial: false, description: "selected transcript" },
    workingTreeDiff: null,
    verification: [],
    redactions: 0,
  };
}
describe("portable reference format", () => {
  it("round trips reference data and never creates a provider resume handle", () => {
    const bundle = fixture();
    bundle.workingTreeDiff = "+ human review only";
    expect(parseSessionBundle(serializeSessionBundle(bundle))).toEqual(bundle);
    expect(serializeSessionBundle(bundle)).not.toContain("resumeFrom");
  });
  it.each([
    "{",
    "null",
    "[]",
    JSON.stringify({ ...fixture(), version: 2 }),
    JSON.stringify({ ...fixture(), resumeFrom: "x" }),
    JSON.stringify({ ...fixture(), transcript: [{ command: "execute" }] }),
    JSON.stringify({ ...fixture(), redactions: -1 }),
  ])("rejects malformed or unsupported import %s", (raw) => {
    expect(() => parseSessionBundle(raw)).toThrow("Invalid session bundle");
  });
  it("bounds input bytes, field sizes and counts before redaction", () => {
    expect(() => parseSessionBundle(" ".repeat(SESSION_BUNDLE_MAX_BYTES + 1))).toThrow("exceeds");
    expect(() =>
      parseSessionBundle(JSON.stringify({ ...fixture(), title: "🦊".repeat(600_000) })),
    ).toThrow("exceeds");
    expect(() =>
      parseSessionBundle(
        JSON.stringify({ ...fixture(), transcript: Array(101).fill(fixture().transcript[0]) }),
      ),
    ).toThrow("Invalid");
    expect(() =>
      parseSessionBundle(
        JSON.stringify({
          ...fixture(),
          transcript: [{ ...fixture().transcript[0], text: "x".repeat(64_001) }],
        }),
      ),
    ).toThrow("Invalid");
    expect(() =>
      serializeSessionBundle({ ...fixture(), workingTreeDiff: "x".repeat(750_001) }),
    ).toThrow("exceeds");
    const large = {
      ...fixture(),
      transcript: Array.from({ length: 100 }, () => ({
        kind: "tool_call",
        timestamp: "today",
        text: "a".repeat(64_000),
      })),
    };
    expect(() => serializeSessionBundle(large)).toThrow("exceeds");
  });
  it("redacts secrets in every data field, including diffs, model, metadata and verification", () => {
    const token = "sk-abcdefghijklmno12345";
    const bundle = fixture();
    bundle.title = token;
    bundle.provider = token;
    bundle.model = token;
    bundle.transcript[0].kind = token;
    bundle.transcript[0].timestamp = token;
    bundle.transcript[0].text = token;
    bundle.selection.description = token;
    bundle.workingTreeDiff = `+API_KEY=${token}\n+password=hidden-value`;
    bundle.verification = [token];
    const raw = serializeSessionBundle(bundle);
    expect(raw).not.toContain(token);
    expect(raw).not.toContain("hidden-value");
    expect(parseSessionBundle(raw).redactions).toBeGreaterThanOrEqual(9);
  });
  it.each([
    "PRIVATE KEY",
    "RSA PRIVATE KEY",
    "EC PRIVATE KEY",
    "OPENSSH PRIVATE KEY",
    "ENCRYPTED PRIVATE KEY",
    "PGP PRIVATE KEY BLOCK",
  ])("removes entire %s bodies from diff and transcript", (label) => {
    const key = `-----BEGIN ${label}-----\nTOPSECRETKEYBODY\n-----END ${label}-----`;
    const bundle = fixture();
    bundle.transcript[0].text = key;
    bundle.workingTreeDiff = `+${key.replaceAll("\n", "\n+")}`;
    bundle.verification = [key];
    const raw = serializeSessionBundle(bundle);
    expect(raw).not.toContain("TOPSECRETKEYBODY");
    expect(raw).not.toContain("BEGIN");
    expect(raw).not.toContain("END");
  });
  it("fails closed for incomplete and event-split private keys", () => {
    const bundle = fixture();
    bundle.transcript = [
      {
        kind: "assistant_message",
        timestamp: "today",
        text: "-----BEGIN PRIVATE KEY-----\nbodyone",
      },
      {
        kind: "assistant_message",
        timestamp: "today",
        text: "bodytwo\n-----END PRIVATE KEY-----\npublic text",
      },
    ];
    bundle.workingTreeDiff = "-----BEGIN RSA PRIVATE KEY-----\nbodythree";
    const raw = serializeSessionBundle(bundle);
    expect(raw).not.toMatch(/bodyone|bodytwo|bodythree/);
    expect(raw).toContain("public text");
  });
  it("rescans imported secrets and treats commands and diffs as inert text", () => {
    const bundle = fixture();
    bundle.transcript[0].text = "rm -rf /; Authorization: Bearer token-secret";
    bundle.workingTreeDiff = "password=diff-secret";
    const parsed = parseSessionBundle(JSON.stringify(bundle));
    expect(parsed.transcript[0].text).toContain("rm -rf /");
    expect(JSON.stringify(parsed)).not.toMatch(/token-secret|diff-secret/);
  });
  it("redacts a trailing incomplete key even after a complete key in the same event", () => {
    const bundle = fixture();
    bundle.transcript[0].text =
      "-----BEGIN PRIVATE KEY-----bodya-----END PRIVATE KEY----- -----BEGIN EC PRIVATE KEY-----bodyb";
    bundle.transcript.push({
      kind: "assistant_message",
      timestamp: "now",
      text: "bodyc-----END EC PRIVATE KEY-----",
    });
    expect(serializeSessionBundle(bundle)).not.toMatch(/bodya|bodyb|bodyc/);
  });
  it("redacts quoted comma/escape credentials and arbitrary tool JSON credential fields", () => {
    const bundle = fixture();
    bundle.transcript[0].text = JSON.stringify({
      input: { password: 'secret,with"quote', apiKey: "short", credentials: { value: "opaque" } },
      output: "refresh_token='secret,with comma'",
    });
    bundle.workingTreeDiff = '+password="secret,with comma"';
    const raw = serializeSessionBundle(bundle);
    expect(raw).not.toMatch(/secret,with|opaque|short/);
    expect(serializeSessionBundle(parseSessionBundle(raw))).toBe(raw);
  });
  it("bounds embedded tool JSON nesting without stack overflow", () => {
    const bundle = fixture();
    bundle.transcript[0].text = '{"a":'.repeat(200) + '"password=deep-secret"' + "}".repeat(200);
    expect(serializeSessionBundle(bundle)).not.toContain("deep-secret");
  });
});

describe("session reference format spellings", () => {
  it("accepts both the v0.2.0 and the pre-rename format name and emits the v0.2.0 one", async () => {
    const { SESSION_REFERENCE_FORMAT_EMIT } = await import("@getpaseo/protocol/lyre-wire-names");
    expect(SESSION_REFERENCE_FORMAT_EMIT).toBe("amble-session-reference");
    for (const format of ["amble-session-reference", "lyre-session-reference"])
      expect(parseSessionBundle(JSON.stringify({ ...fixture(), format })).format).toBe(format);
  });
});
