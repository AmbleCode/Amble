import { describe, expect, it } from "vitest";
import { setComposerPillShown } from "./pill-visibility";

describe("setComposerPillShown", () => {
  it("hides and shows one type and keeps the others", () => {
    const hidden = setComposerPillShown(["artifacts"], "tasks", false);
    expect(hidden).toEqual(["tasks", "artifacts"]);
    expect(setComposerPillShown(hidden, "artifacts", true)).toEqual(["tasks"]);
  });
});
