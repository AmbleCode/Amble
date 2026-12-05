import { describe, expect, it } from "vitest";
import { redactText } from "./redact-text.js";

describe("redactText", () => {
  it.each([
    ["sk-ant-api03-abcdefghijklmnopqrstuv", "api-key"],
    ["ghp_abcdefghijklmnopqrstuvwxyz0123456789", "github-token"],
    ["xoxb-1234567890-abcdefghij", "slack-token"],
    ["AKIAABCDEFGHIJKLMNOP", "aws-key-id"],
    ["glpat-abcdefghijklmnopqrst", "gitlab-token"],
    ["eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk", "jwt"],
  ])("replaces %s with a sentinel", (secret, kind) => {
    const out = redactText(`before ${secret} after`);
    expect(out).toBe(`before [REDACTED:${kind}] after`);
    expect(out).not.toContain(secret.slice(4));
  });

  it("masks credential assignments but keeps the key name", () => {
    expect(redactText("export GH_TOKEN=abc123xyz && run")).toBe(
      "export GH_TOKEN=[REDACTED:credential] && run",
    );
    expect(redactText('{"api_key": "hunter2"}')).toContain('"api_key": [REDACTED:credential]');
    expect(redactText("password: hunter2")).toBe("password: [REDACTED:credential]");
  });

  it("leaves variable references and ordinary prose alone", () => {
    expect(redactText("token=$TOKEN")).toBe("token=$TOKEN");
    expect(redactText("The author wrote a book.")).toBe("The author wrote a book.");
  });

  it("removes private key blocks, including a truncated one", () => {
    const body = "-----BEGIN RSA PRIVATE KEY-----\nMIIabc\n-----END RSA PRIVATE KEY-----";
    expect(redactText(`k:\n${body}\nend`)).toBe("k:\n[REDACTED:private-key]\nend");
    expect(redactText("-----BEGIN PRIVATE KEY-----\nMIIabc")).toBe("[REDACTED:private-key]");
  });

  it("removes URL credentials and bearer tokens", () => {
    expect(redactText("git clone https://user:s3cret@host/repo")).toBe(
      "git clone https://[REDACTED:url-credentials]@host/repo",
    );
    expect(redactText("Authorization: Bearer abcdefghijklmnopqrstuvwxyz")).toContain(
      "Bearer [REDACTED:bearer-token]",
    );
  });

  it("applies plugin patterns and is idempotent", () => {
    const once = redactText("ticket ACME-9917 token=abc", { extraPatterns: [/ACME-\d+/] });
    expect(once).toBe("ticket [REDACTED:custom] token=[REDACTED:credential]");
    expect(redactText(once)).toBe(once);
  });

  it("returns an empty string for non-text", () => {
    expect(redactText(undefined as unknown as string)).toBe("");
  });

  it("delegates to the shared redactor for shapes this list lacks", () => {
    expect(redactText("db postgres://app:hunter22@db.internal/prod")).not.toContain("hunter22");
    expect(redactText("password=hunter22 and Bearer abcdefghijklmnopqrstu")).not.toContain(
      "hunter22",
    );
  });
});
