import { describe, expect, it } from "vitest";
import { redactBrowserLog, redactLogText, redactLogUrl } from "./redact-log.js";

describe("Bot browser log redaction", () => {
  it("masks cookie and authorization lines", () => {
    expect(redactLogText("Set-Cookie: a=1234567; b=abcdefg")).toBe("Set-Cookie: [redacted]");
    expect(redactLogText("Authorization: Basic dXNlcjpwYXNz")).toBe("Authorization: [redacted]");
  });

  it("masks named values and keeps the rest of the message", () => {
    expect(redactLogText("login failed session_id=abc123xyz status 401")).toBe(
      "login failed session_id=[redacted] status 401",
    );
  });

  it("masks secret query values, fragments and URL passwords", () => {
    expect(redactLogUrl("https://u:p@example.com/a?page=2&access_token=abc#id_token=zz")).toBe(
      "https://example.com/a?page=2&access_token=[redacted]#[redacted]",
    );
  });

  it("drops inline data", () => {
    expect(redactLogUrl("data:text/plain;base64,c2VjcmV0")).toBe("data:text/plain;base64,…");
  });

  it("redacts every entry of a log result", () => {
    const result = redactBrowserLog({
      command: "logs",
      browserId: "tab-1",
      console: [
        { level: "error", message: "GET https://example.com/?key=abc failed", timestamp: 1 },
      ],
      network: [{ url: "https://example.com/?token=abc", startTime: 0, duration: 1 }],
    });
    expect(result.console[0]?.message).toBe("GET https://example.com/?key=[redacted] failed");
    expect(result.network[0]?.url).toBe("https://example.com/?token=[redacted]");
  });
});
