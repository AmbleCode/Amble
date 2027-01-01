import { describe, expect, it } from "vitest";
import { stripSecretsFromText } from "./strip-secrets";

describe("stripSecretsFromText", () => {
  it("removes links, urls, bearer tokens and key-value secrets", () => {
    const text = stripSecretsFromText(
      "open amble://pair?code=123456 at https://example.com/hook?token=abc123 " +
        "with Bearer aaa.bbb.ccc and password=hunter2",
    );
    expect(text).not.toMatch(/123456|example\.com|abc123|aaa\.bbb\.ccc|hunter2/);
    expect(text).toContain("[redacted-link]");
    expect(text).toContain("[redacted-url]");
  });

  it("leaves ordinary text alone", () => {
    expect(stripSecretsFromText("The host did not respond.")).toBe("The host did not respond.");
    expect(stripSecretsFromText("")).toBe("");
  });
});
