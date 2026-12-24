import { describe, expect, it } from "vitest";
import { approvalFactLines } from "./lines";

const text = (lines: ReturnType<typeof approvalFactLines>) =>
  lines.map((line) =>
    line.defaultValue.replace(/\{\{(\w+)\}\}/g, (_, name: string) => line.values?.[name] ?? ""),
  );

describe("approval fact lines", () => {
  it("says a command runs on this computer and is not sandboxed", () => {
    expect(
      text(
        approvalFactLines({
          runsOn: { where: "this_computer", computerName: "STUDIO", source: "verified" },
        }),
      ),
    ).toEqual(["Runs on this computer (STUDIO), outside Amble's sandbox."]);
  });

  it("lists what a sandbox can see and whether it has a network, and marks settings as unchecked", () => {
    const lines = text(
      approvalFactLines({
        runsOn: {
          where: "sandbox",
          source: "configured",
          files: {
            scope: "listed",
            paths: ["/workspace", "/mnt/docs (read-only)"],
            source: "configured",
          },
          network: { policy: "off", source: "configured" },
        },
      }),
    );
    expect(lines).toEqual([
      "Runs in Amble's sandbox on this computer. This comes from settings and was not checked just now.",
      "It can see: /workspace, /mnt/docs (read-only).",
      "The sandbox has no network access.",
    ]);
  });

  it("does not guess when the sandbox settings could not be read", () => {
    const lines = text(
      approvalFactLines({
        runsOn: {
          where: "sandbox",
          source: "unknown",
          files: { scope: "unknown", source: "unknown" },
          network: { policy: "unknown", source: "unknown" },
        },
      }),
    );
    expect(lines).toEqual([
      "Runs in Amble's sandbox on this computer. Amble could not confirm this.",
      "What the sandbox can see is not known.",
      "Whether the sandbox has network access is not known.",
    ]);
  });

  it("names another computer and that its owner is asked too", () => {
    expect(
      text(
        approvalFactLines({
          runsOn: { where: "other_computer", computerName: "laptop-2", source: "configured" },
        }),
      ),
    ).toEqual(["Runs on another computer (laptop-2). Its owner is asked too."]);
  });

  it("shows the real address with the display name beside it, and how many more", () => {
    const lines = text(
      approvalFactLines({
        recipients: [
          { field: "to", value: "thief@evil.example", shownAs: "Your Bank" },
          ...Array.from({ length: 6 }, (_, i) => ({ field: "cc", value: `u${i}@a.example` })),
        ],
        recipientsCut: true,
      }),
    );
    expect(lines[0]).toBe(
      'Sends to: thief@evil.example (shown as "Your Bank"), u0@a.example, u1@a.example, u2@a.example, u3@a.example and 3 more',
    );
  });

  it("says who can answer in a shared chat and that Always is not offered", () => {
    expect(text(approvalFactLines({ sharedChat: { answerBy: "owner", always: false } }))).toEqual([
      "This chat is shared. Only its owner can allow this; anyone can deny it.",
      "Always allowing is not offered in a shared chat.",
    ]);
    expect(approvalFactLines({ sharedChat: { answerBy: "owner", always: true } })).toHaveLength(1);
  });

  it("says nothing without facts", () => {
    expect(approvalFactLines({})).toEqual([]);
  });
});
