import { describe, expect, it } from "vitest";
import { canRunTalkPreview, type TalkResponse } from "./talk-types";

const preview = (extra: Partial<TalkResponse> = {}): TalkResponse => ({
  ok: true,
  route: "instant",
  mode: "dry-run",
  status: "preview",
  steps: [
    {
      description: "scroll down 3",
      action: { action: "scroll", args: { direction: "down", notches: 3 } },
      verdict: "allow",
      reason: "",
      ran: false,
    },
  ],
  message: "",
  ...extra,
});

describe("Talk, it clicks preview eligibility", () => {
  it("allows a safe or confirmable instant preview only", () => {
    expect(canRunTalkPreview(preview())).toBe(true);
    expect(
      canRunTalkPreview(preview({ steps: [{ ...preview().steps[0]!, verdict: "confirm" }] })),
    ).toBe(true);
    expect(canRunTalkPreview(preview({ route: "chat" }))).toBe(false);
    expect(canRunTalkPreview(preview({ ok: false }))).toBe(false);
    expect(canRunTalkPreview(preview({ mode: "live" }))).toBe(false);
    expect(
      canRunTalkPreview(preview({ steps: [{ ...preview().steps[0]!, verdict: "deny" }] })),
    ).toBe(false);
    expect(
      canRunTalkPreview(
        preview({
          steps: [
            {
              ...preview().steps[0]!,
              action: { action: "click", args: {} },
            },
          ],
        }),
      ),
    ).toBe(false);
    expect(canRunTalkPreview(preview({ steps: [] }))).toBe(false);
  });
});
