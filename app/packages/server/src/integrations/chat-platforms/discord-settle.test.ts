import { describe, expect, it } from "vitest";
import { createDiscordPromptSurface } from "./discord-prompts.js";

/** Settled Discord cards: edited into one resolved line, deleted only when the edit fails. */
function open(options: { editFails?: boolean; canEdit?: boolean } = {}) {
  const edits: unknown[] = [];
  const deleted: string[] = [];
  const surface = createDiscordPromptSurface({
    thread: {
      post: async () => ({
        ...(options.canEdit === false
          ? {}
          : {
              edit: async (card: unknown) => {
                edits.push(card);
                if (options.editFails) throw new Error("Unknown Message");
              },
            }),
        delete: async () => void deleted.push("card"),
      }),
    } as never,
  });
  return { surface, edits, deleted };
}
const request = {
  token: "tok",
  title: "Run command",
  detail: "ls",
  scopes: ["once", "session"] as const,
  denyOnly: false,
};
const text = (card: unknown) => JSON.stringify(card);

describe("Discord settled cards", () => {
  it.each([
    ["approved", "Approved."],
    ["approved_always", "Approved, and remembered."],
    ["denied", "Denied."],
    ["unavailable", "Answered elsewhere."],
  ])("edits the card for %s into one line without buttons", async (status, line) => {
    const { surface, edits, deleted } = open();
    await surface.sendApprovalPrompt!(request);
    await surface.withdraw!("tok", "answered", { kind: "approval", status });
    expect(edits).toHaveLength(1);
    expect(text(edits[0])).toContain(line);
    expect(text(edits[0])).not.toContain("Approve once");
    expect(text(edits[0])).not.toContain("Deny");
    expect(deleted).toEqual([]);
  });
  it("settles a one-time-code card as well", async () => {
    const { surface, edits, deleted } = open();
    await surface.sendCodePrompt!({ token: "tok", label: "Bank", expiresInMs: 1000 });
    await surface.withdraw!("tok", "answered", { kind: "code", status: "submitted" });
    expect(text(edits[0])).toContain("One-time code received.");
    expect(deleted).toEqual([]);
  });
  it("deletes the card when the edit fails", async () => {
    const { surface, edits, deleted } = open({ editFails: true });
    await surface.sendApprovalPrompt!(request);
    await surface.withdraw!("tok", "answered", { kind: "approval", status: "approved" });
    expect(edits).toHaveLength(1);
    expect(deleted).toEqual(["card"]);
  });
  it("deletes a card that cannot be edited, or that ended without an outcome", async () => {
    const plain = open({ canEdit: false });
    await plain.surface.sendApprovalPrompt!(request);
    await plain.surface.withdraw!("tok", "answered", { kind: "approval", status: "approved" });
    expect(plain.deleted).toEqual(["card"]);
    const ended = open();
    await ended.surface.sendApprovalPrompt!(request);
    await ended.surface.withdraw!("tok", "ended");
    expect(ended.edits).toEqual([]);
    expect(ended.deleted).toEqual(["card"]);
  });
  it("forgets a card once settled, so a second withdraw does nothing", async () => {
    const { surface, edits, deleted } = open();
    await surface.sendApprovalPrompt!(request);
    await surface.withdraw!("tok", "answered", { kind: "approval", status: "denied" });
    await surface.withdraw!("tok", "answered", { kind: "approval", status: "denied" });
    expect(edits).toHaveLength(1);
    expect(deleted).toEqual([]);
  });
});
