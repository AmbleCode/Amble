import { describe, expect, it } from "vitest";
import { startsWithPreview } from "./script-start";

const scripts = [
  { scriptName: "landing", type: "service" as const },
  { scriptName: "android-test", type: "script" as const },
];

describe("startsWithPreview", () => {
  it("opens the App Preview for a service, which serves an app", () => {
    expect(startsWithPreview(scripts, "landing")).toBe(true);
  });

  it("does not for a plain script", () => {
    expect(startsWithPreview(scripts, "android-test")).toBe(false);
  });

  it("does not for a script the workspace does not list", () => {
    expect(startsWithPreview(scripts, "missing")).toBe(false);
    expect(startsWithPreview([], "landing")).toBe(false);
  });
});
