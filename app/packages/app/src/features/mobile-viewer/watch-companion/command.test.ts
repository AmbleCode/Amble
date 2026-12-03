import { describe, expect, it } from "vitest";
import {
  prepareWatchCommand,
  redactWatchCommand,
  watchCommandText,
  WATCH_COMMAND_MAX_CHARS,
} from "./command";

describe("watch command preparation", () => {
  it("keeps an ordinary command readable", () => {
    const prepared = prepareWatchCommand("npm test -- --runInBand");
    expect(prepared).toEqual({
      command: "npm test -- --runInBand",
      truncated: false,
      redacted: false,
    });
  });

  it("redacts provider tokens, key-value secrets, bearer tokens and private keys", () => {
    const text = [
      "GITHUB_TOKEN=ghp_abcdefghijklmnopqrstuvwxyz012345",
      "curl -H 'Authorization: Bearer abc.def.ghi' https://example.test",
      "aws_secret_access_key=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      "-----BEGIN PRIVATE KEY-----",
      "MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQ",
      "-----END PRIVATE KEY-----",
      "open https://user:pass@example.test/path?token=secret-value",
    ].join("\n");
    const result = redactWatchCommand(text);
    expect(result.redacted).toBe(true);
    expect(result.text).not.toContain("ghp_");
    expect(result.text).not.toContain("abc.def.ghi");
    expect(result.text).not.toContain("wJalrXUtnFEMI");
    expect(result.text).not.toContain("MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQ");
    expect(result.text).not.toContain("user:pass@");
    expect(result.text).not.toContain("secret-value");
    expect(result.text).toContain("[redacted]");
  });

  it("cuts at the cap and says so", () => {
    const prepared = prepareWatchCommand("x".repeat(WATCH_COMMAND_MAX_CHARS + 10));
    expect(prepared?.truncated).toBe(true);
    expect(Array.from(prepared?.command ?? "")).toHaveLength(WATCH_COMMAND_MAX_CHARS);
  });

  it("strips control characters but keeps newlines and tabs", () => {
    const prepared = prepareWatchCommand("echo\u0000 hi\r\n\tthere");
    expect(prepared?.command).toBe("echo hi\n\tthere");
  });

  it("returns undefined for an empty command", () => {
    expect(prepareWatchCommand(undefined)).toBeUndefined();
    expect(prepareWatchCommand("   ")).toBeUndefined();
  });

  it("prefers a command-shaped input field", () => {
    expect(
      watchCommandText({
        name: "Bash",
        description: "Run a command",
        input: { command: "ls -la" },
      }),
    ).toBe("ls -la");
    expect(
      watchCommandText({ name: "Bash", input: { command: ["git", "status", "--short"] } }),
    ).toBe("git status --short");
    expect(watchCommandText({ name: "Bash", title: "Run tests" })).toBe("Run tests");
    expect(watchCommandText({ name: "Bash" })).toBeUndefined();
  });
});
