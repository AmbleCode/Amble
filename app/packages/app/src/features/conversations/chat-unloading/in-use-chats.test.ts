import { describe, expect, it } from "vitest";
import type { DraftRecord } from "@/stores/draft-store/state";
import { agentIdsWithUnsentDraft } from "./in-use-chats";

function draft(
  text: string,
  attachments: DraftRecord["input"]["attachments"] = [],
  lifecycle: DraftRecord["lifecycle"] = "active",
): DraftRecord {
  return { input: { text, attachments }, lifecycle, updatedAt: 1, version: 1 };
}

describe("agentIdsWithUnsentDraft", () => {
  it("returns active drafts with text for this host only", () => {
    expect(
      agentIdsWithUnsentDraft(
        {
          "agent:s1:a": draft("hello"),
          "agent:s2:b": draft("other host"),
          "draft:s1:new": draft("not an agent"),
        },
        "s1",
      ),
    ).toEqual(["a"]);
  });
  it("ignores empty, whitespace, sent and abandoned drafts", () => {
    expect(
      agentIdsWithUnsentDraft(
        {
          "agent:s1:a": draft(""),
          "agent:s1:b": draft("   "),
          "agent:s1:c": draft("x", [], "sent"),
          "agent:s1:d": draft("x", [], "abandoned"),
        },
        "s1",
      ),
    ).toEqual([]);
  });
  it("counts attachments without text", () => {
    const attachment = {
      kind: "github_pr",
    } as unknown as DraftRecord["input"]["attachments"][number];
    expect(agentIdsWithUnsentDraft({ "agent:s1:a": draft("", [attachment]) }, "s1")).toEqual(["a"]);
  });
  it("caps the list", () => {
    const drafts = Object.fromEntries(
      Array.from({ length: 100 }, (_, i) => [`agent:s1:a${i}`, draft("x")]),
    );
    expect(agentIdsWithUnsentDraft(drafts, "s1")).toHaveLength(64);
  });
});
