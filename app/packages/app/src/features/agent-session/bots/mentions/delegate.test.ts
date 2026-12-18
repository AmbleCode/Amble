import { describe, expect, it } from "vitest";
import { delegateTargets, handoffMessage, handoffNoteOf, handoffRefusal } from "./delegate";
import type { TagTarget } from "./tags";

const targets: TagTarget[] = [
  { key: "bot:a", name: "Ada", kind: "bot", botId: "a", serverId: "host", agentId: "agent-a" },
  { key: "bot:b", name: "Bo", kind: "bot", botId: "b", serverId: null, agentId: null },
  { key: "worker:1", name: "Worker", kind: "worker", serverId: "host", agentId: "1" },
];

describe("handing a chat to another Bot", () => {
  it("offers Bots only, including one with no chat yet", () => {
    expect(delegateTargets(targets).map((target) => target.name)).toEqual(["Ada", "Bo"]);
  });

  it("tells the Bot where the work came from", () => {
    expect(handoffMessage("Draft it", "Launch chat")).toBe(
      '(I handed this over from my chat "Launch chat".)\n\nDraft it',
    );
    expect(handoffMessage("Draft it", null)).toBe(
      "(I handed this over from another chat.)\n\nDraft it",
    );
    expect(handoffMessage("x", "  space   here  ")).toContain('"space here"');
    expect(handoffMessage("", "Launch chat")).toBe(
      '(I handed this over from my chat "Launch chat".)',
    );
  });

  it("shows a note as one line, or nothing", () => {
    expect(handoffNoteOf("  Draft launches\nand press notes  ")).toBe(
      "Draft launches and press notes",
    );
    expect(handoffNoteOf("")).toBeNull();
    expect(handoffNoteOf(undefined)).toBeNull();
    expect(handoffNoteOf("x".repeat(200))).toHaveLength(120);
  });

  it("refuses what cannot be handed off, with the reason", () => {
    expect(handoffRefusal({ text: "   ", hasAttachments: false, targetName: "Ada" })).toEqual({
      key: "delegateNeedsBody",
    });
    expect(handoffRefusal({ text: "   ", hasAttachments: true, targetName: "Ada" })).toBeNull();
    expect(handoffRefusal({ text: "for @Ada", hasAttachments: false, targetName: "Ada" })).toEqual({
      key: "delegateTags",
      name: "Ada",
    });
    expect(
      handoffRefusal({ text: "Draft it", hasAttachments: false, targetName: "Ada" }),
    ).toBeNull();
  });

  it("allows handoffs with attachments", () => {
    expect(
      handoffRefusal({ text: "Draft it", hasAttachments: true, targetName: "Ada" }),
    ).toBeNull();
  });
});
