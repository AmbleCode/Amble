import { describe, expect, it } from "vitest";
import { formatGrants, parseGrants } from "./model";

describe("browser agent access list", () => {
  it("reads agent and workspace lines, trimming and ignoring blanks and repeats", () => {
    expect(parseGrants(" agent: a-1 \n\nworkspace:w-1\r\nAgent:a-1\n")).toEqual({
      grants: [
        { kind: "agent", id: "a-1" },
        { kind: "workspace", id: "w-1" },
      ],
      invalid: [],
    });
  });

  it("reports lines it cannot read instead of dropping them", () => {
    expect(parseGrants("agent:\nproject:p\nnoprefix\nagent:ok")).toEqual({
      grants: [{ kind: "agent", id: "ok" }],
      invalid: ["agent:", "project:p", "noprefix"],
    });
  });

  it("round-trips through the text form", () => {
    const grants = [
      { kind: "workspace" as const, id: "w" },
      { kind: "agent" as const, id: "a" },
    ];
    expect(parseGrants(formatGrants(grants)).grants).toEqual(grants);
  });

  it("refuses an id too long for the host", () => {
    expect(parseGrants(`agent:${"x".repeat(257)}`).invalid).toHaveLength(1);
  });
});
