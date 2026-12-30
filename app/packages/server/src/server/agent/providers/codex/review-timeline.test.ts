import { expect, test } from "vitest";
import { mapNativeReviewTimelineItem } from "./review-timeline.js";

test("a review saved in a Codex thread still shows in its history", () => {
  expect(
    mapNativeReviewTimelineItem({ id: "item", review: "No problems." }, "exitedReviewMode"),
  ).toEqual({
    type: "assistant_message",
    messageId: "exitedReviewMode:item",
    text: "AI review result\n\nNo problems.",
  });
});
