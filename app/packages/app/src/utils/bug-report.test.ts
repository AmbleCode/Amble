import { describe, expect, it } from "vitest";

import { buildBugReportUrl } from "./bug-report";

describe("buildBugReportUrl", () => {
  it("fills in the version on Amble's issue tracker", () => {
    expect(buildBugReportUrl("0.2.7")).toBe(
      "https://github.com/AmbleCode/amble-releases/issues/new?body=Amble+version%3A+0.2.7",
    );
  });

  it("leaves the body empty when the version is unknown", () => {
    expect(buildBugReportUrl(null)).toBe("https://github.com/AmbleCode/amble-releases/issues/new");
  });
});
