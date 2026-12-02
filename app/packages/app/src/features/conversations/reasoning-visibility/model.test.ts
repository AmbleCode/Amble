import { expect, it } from "vitest";
import { reasoningSummaryPreference, visibleReasoningItems } from "./model";
import type { StreamItem } from "@/types/stream";

it("requests summaries separately from the amount of reasoning", () => {
  expect(reasoningSummaryPreference(true)).toBe("auto");
  expect(reasoningSummaryPreference(false)).toBe("none");
});

it("retains source arrays and non-reasoning identities when nothing needs hiding", () => {
  const answer: StreamItem = {
    kind: "assistant_message",
    id: "answer",
    text: "Hello",
    timestamp: new Date(0),
  };
  const items = [answer];
  expect(visibleReasoningItems(items, true)).toBe(items);
  expect(visibleReasoningItems(items, false)).toBe(items);
});
