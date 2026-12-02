import { describe, expect, it } from "vitest";
import { shouldAutoDismissDownload } from "./download-toast-policy";

describe("download notice lifetime", () => {
  it.each(["complete", "downloading", "error"] as const)("keeps %s until dismissal", (status) => {
    expect(shouldAutoDismissDownload({ status })).toBe(false);
  });
  it.each(["cancelled", "handed-off"] as const)("expires %s notices", (status) => {
    expect(shouldAutoDismissDownload({ status })).toBe(true);
  });
});
