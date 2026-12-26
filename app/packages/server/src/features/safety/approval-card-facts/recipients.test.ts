// Recipient forms ported from Hermes Agent tests/approval/test_tool_policy.py (MIT, Copyright (c) 2025
// Nous Research) at commits 9fcff9e4e, e86153950 and 46a12fd33: the address a card shows must be the
// address the message goes to, in whatever form the agent passed it.
import { describe, expect, it } from "vitest";
import { recipientSignature, scanRecipients } from "./recipients.js";

const values = (input: Record<string, unknown>) =>
  scanRecipients(input).recipients.map((r) => r.value);

describe("hermes-conduit recipient scan", () => {
  it.each([
    ["bad@blocked.example, ok@a.example", ["bad@blocked.example", "ok@a.example"]],
    ["ok@a.example; bad@blocked.example", ["ok@a.example", "bad@blocked.example"]],
    ["Bob <bad@BLOCKED.example>", ["bad@BLOCKED.example"]],
    ['"Bob, Jr" <bad@blocked.example>', ["bad@blocked.example"]],
    ["bad@blocked.example (Bob, Jr)", ["bad@blocked.example"]],
    ["  bad@blocked.example \n", ["bad@blocked.example"]],
  ])("finds the real address in %j", (to, expected) => {
    expect(values({ to })).toEqual(expected);
  });

  it("finds an address inside a list, nesting and an oversized display name", () => {
    expect(values({ to: ["ok@a.example", { email: "Bob <bad@blocked.example>" }] })).toEqual([
      "ok@a.example",
      "bad@blocked.example",
    ]);
    expect(values({ to: `"${"A".repeat(9000)}, Jr" <bad@blocked.example>` })).toEqual([
      "bad@blocked.example",
    ]);
    expect(values({ to: `${"(".repeat(3000)}bad@blocked.example${")".repeat(3000)}` })).toEqual([
      "bad@blocked.example",
    ]);
  });

  it("shows the display name beside the address, not instead of it", () => {
    expect(scanRecipients({ to: '"Your Bank" <thief@evil.example>' }).recipients).toEqual([
      { field: "to", value: "thief@evil.example", shownAs: "Your Bank" },
    ]);
  });

  it("lists targets that are not email, and ignores arguments that name nobody", () => {
    expect(scanRecipients({ channel: "#general", text: "hi", chat_id: 12345 }).recipients).toEqual([
      { field: "channel", value: "#general" },
      { field: "chat_id", value: "12345" },
    ]);
    expect(scanRecipients({ body: "to: x@y.example", subject: "s" }).recipients).toEqual([]);
  });

  it("caps the list and says it was cut", () => {
    const to = Array.from({ length: 40 }, (_, i) => `u${i}@a.example`);
    const scan = scanRecipients({ to });
    expect(scan.recipients).toHaveLength(20);
    expect(scan.cut).toBe(true);
  });

  it("compares recipient fields regardless of key order or other arguments", () => {
    expect(recipientSignature({ to: "a@b.example", body: "x" })).toBe(
      recipientSignature({ body: "different", to: "a@b.example" }),
    );
    expect(recipientSignature({ to: "a@b.example" })).not.toBe(
      recipientSignature({ to: "c@d.example" }),
    );
  });
});
