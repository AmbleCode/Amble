// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import { isHttpUrl } from "./http-url";
import { openExternalUrl } from "./open-external-url";

describe("external URL refusal", () => {
  it.each([
    "mailto:person@example.com",
    "javascript:alert(1)",
    "/relative",
    "invalid",
    "C:/work/test-20260913b/ANDROID-STATUS.md",
    "~/.paseo/plans/file-preview.md",
  ])("safely ignores %s for fire-and-forget callers", async (url) => {
    await expect(openExternalUrl(url)).resolves.toBeUndefined();
  });

  it("never treats a host file path as an external URL", () => {
    // The reported checkpoint link is a host path, not a web URL; the opener must refuse
    // it so the resolver can route it instead of silently doing nothing.
    expect(isHttpUrl("C:/work/test-20260913b/ANDROID-STATUS.md")).toBe(false);
    expect(isHttpUrl("https://example.com/docs")).toBe(true);
  });
});
