import { describe, expect, it } from "vitest";
import { belongsToSite, signedInSites } from "./sign-ins.js";

describe("browser sign-ins", () => {
  it("lists sites with a session cookie and folds subdomains into their parent", () => {
    expect(
      signedInSites([
        { domain: ".example.com", name: "session_id" },
        { domain: "app.example.com", name: "x", httpOnly: true },
        { domain: "other.test", name: "theme" },
        { domain: "docs.test", name: "a", httpOnly: true },
      ]),
    ).toEqual(["docs.test", "example.com"]);
  });

  it("matches a site and its subdomains only", () => {
    expect(belongsToSite("a.example.com", "example.com")).toBe(true);
    expect(belongsToSite("badexample.com", "example.com")).toBe(false);
  });
});
