import { expect, test } from "vitest";
import { previewClientKey } from "./preview-client-key.js";

test("a relayed owner/developer principal is counted under the owner family", () => {
  expect(previewClientKey("remote:principal-1")).toEqual({
    family: "owner",
    grantId: "principal-1",
  });
});

test("a local, direct or relay viewer principal is counted under the preview family", () => {
  expect(previewClientKey("device-1")).toEqual({ family: "preview", grantId: "device-1" });
});

test("only a leading remote: selects the owner family, so a value cannot promote itself", () => {
  // A value that merely contains the marker stays in the preview family.
  expect(previewClientKey("device:remote:principal-1")).toEqual({
    family: "preview",
    grantId: "device:remote:principal-1",
  });
  // An empty owner grant id is returned as-is; the identity resolver rejects it later.
  expect(previewClientKey("remote:")).toEqual({ family: "owner", grantId: "" });
});
