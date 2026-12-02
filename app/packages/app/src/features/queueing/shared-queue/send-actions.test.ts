import { describe, expect, it } from "vitest";
import { runAlternateSendAction, runDefaultSendAction } from "@/composer/input/state";
import { heldEditInputOverrides } from "./held-edit-input";

describe("send actions while a queued request is held for editing", () => {
  it("submits every send action to the owner when there is no separate queue action", () => {
    // A held queued edit withholds onQueue, so queueing must never copy and clear the draft.
    for (const run of [runDefaultSendAction, runAlternateSendAction]) {
      const calls: string[] = [];
      run({
        defaultSendBehavior: "queue",
        isAgentRunning: true,
        onQueue: undefined,
        handleSendMessage: () => calls.push("send"),
        handleQueueMessage: () => calls.push("queue"),
      });
      expect(calls).toEqual(["send"]);
    }
  });

  it("withholds queueing only while a request is held", () => {
    expect(heldEditInputOverrides(undefined, false)).toEqual({});
    const held = heldEditInputOverrides({ attachmentCount: 0 }, false);
    expect(held).toEqual({ hasExternalContent: false, onQueue: undefined });
    expect("onQueue" in held).toBe(true);
    expect(heldEditInputOverrides({ attachmentCount: 2 }, false).hasExternalContent).toBe(true);
    expect(heldEditInputOverrides(undefined, true)).toEqual({});
  });
});
