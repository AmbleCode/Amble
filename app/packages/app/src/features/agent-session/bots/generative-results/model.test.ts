import { describe, expect, it } from "vitest";
import type { FormArgs } from "@getpaseo/protocol/song-generative-results";
import type { SongRunAuditEntry } from "@getpaseo/protocol/song-run-audit";
import { isGroupableToolCall } from "@/tool-calls/detail-level/grouping";
import type { StreamItem } from "@/types/stream";
import {
  choiceAnswer,
  formAnswer,
  formProblems,
  lineRange,
  linePoints,
  parseGenerativeCard,
  pieSlices,
  repliedAfter,
  sortedRows,
  summarizeRuns,
} from "./model";

const bar = { title: "Revenue", basis: "given", points: [{ label: "Sales", value: 1 }] };
const envelope = (component: string, value: unknown) => ({
  type: "shown",
  component,
  value,
  note: "shown",
});
const done = (output: unknown) => ({ type: "unknown", output });

describe("reading a drawing call", () => {
  it.each([
    ["structured content", { structuredContent: envelope("show_bar_chart", bar) }],
    ["a JSON string", JSON.stringify(envelope("show_bar_chart", bar))],
    [
      "MCP text content",
      { content: [{ type: "text", text: JSON.stringify(envelope("show_bar_chart", bar)) }] },
    ],
  ])("finds the result in %s", (_, output) => {
    expect(parseGenerativeCard("mcp__amble__show_bar_chart", "completed", done(output))).toEqual({
      component: "show_bar_chart",
      value: bar,
    });
  });

  it("draws nothing for a pending, failed, unrelated, mismatched or unchecked result", () => {
    const good = done(envelope("show_bar_chart", bar));
    expect(parseGenerativeCard("show_bar_chart", "running", good)).toBeNull();
    expect(parseGenerativeCard("show_bar_chart", "failed", good)).toBeNull();
    expect(parseGenerativeCard("read_file", "completed", good)).toBeNull();
    expect(parseGenerativeCard("show_table", "completed", good)).toBeNull();
    expect(
      parseGenerativeCard(
        "show_bar_chart",
        "completed",
        done(envelope("show_bar_chart", { ...bar, html: "<img src=x>" })),
      ),
    ).toBeNull();
    // The call's input alone is never enough: the host must have accepted it.
    expect(
      parseGenerativeCard("show_bar_chart", "completed", { type: "unknown", output: null }),
    ).toBeNull();
  });

  it("refuses to draw a form that asks for a secret", () => {
    const form = { title: "Sign in", fields: [{ id: "a", label: "Password", type: "text" }] };
    expect(
      parseGenerativeCard("show_form", "completed", done(envelope("show_form", form))),
    ).toBeNull();
  });

  it("keeps a Bot's card outside collapsed tool groups", () => {
    const item = (name: string) =>
      ({
        kind: "tool_call",
        id: name,
        timestamp: new Date(0),
        payload: {
          source: "agent",
          data: {
            provider: "claude",
            callId: name,
            name,
            status: "completed",
            error: null,
            detail: { type: "unknown", input: null, output: null },
          },
        },
      }) as unknown as StreamItem;
    expect(isGroupableToolCall(item("mcp__amble__show_table"))).toBe(false);
    expect(isGroupableToolCall(item("read_file"))).toBe(true);
  });
});

describe("questions", () => {
  it("knows whether the person wrote after the call", () => {
    const detail = {};
    const call = { kind: "tool_call", payload: { data: { detail } } };
    const user = { kind: "user_message" };
    expect(repliedAfter([user, call], detail)).toBe(false);
    expect(repliedAfter([call, { kind: "assistant_message" }], detail)).toBe(false);
    expect(repliedAfter([call, user], detail)).toBe(true);
    expect(repliedAfter([user], detail)).toBe(false);
  });

  it("sends the question with the pick", () => {
    expect(choiceAnswer({ title: "Which?", options: [] }, "Staging")).toBe(
      'My answer to "Which?": Staging',
    );
  });

  const form: FormArgs = {
    title: "Room",
    fields: [
      { id: "who", label: "Who", type: "email", required: true },
      { id: "size", label: "Size", type: "select", options: ["Small"] },
      { id: "count", label: "People", type: "number", min: 1, max: 9 },
      { id: "note", label: "Note", type: "textarea" },
    ],
  };

  it.each([
    [{}, { who: "required" }],
    [{ who: "nope" }, { who: "email" }],
    [{ who: "a@b.co", size: "Huge" }, { size: "option" }],
    [{ who: "a@b.co", count: "many" }, { count: "number" }],
    [{ who: "a@b.co", count: "0" }, { count: "min" }],
    [{ who: "a@b.co", count: "10" }, { count: "max" }],
    [{ who: "a@b.co", note: "x".repeat(2001) }, { note: "tooLong" }],
    [{ who: "a@b.co", size: "Small", count: "3" }, {}],
  ])("checks %j before sending", (values, problems) => {
    expect(
      Object.fromEntries(formProblems(form, new Map(Object.entries(values) as [string, string][]))),
    ).toEqual(problems);
  });

  it("sends only answered fields, keeping lines indented", () => {
    expect(
      formAnswer(
        form,
        new Map([
          ["who", " a@b.co "],
          ["note", "one\ntwo"],
        ]),
      ),
    ).toBe('My answers to "Room":\n- Who: a@b.co\n- Note: one\n  two');
  });
});

describe("drawing", () => {
  it("sorts numbers as numbers, before text, keeping ties in order", () => {
    const rows = [{ cells: [10] }, { cells: ["b"] }, { cells: [9] }, { cells: ["a"] }];
    expect(sortedRows(rows, { column: 0, descending: false }).map((row) => row.cells[0])).toEqual([
      9,
      10,
      "a",
      "b",
    ]);
    expect(sortedRows(rows, { column: 0, descending: true }).map((row) => row.cells[0])).toEqual([
      "b",
      "a",
      10,
      9,
    ]);
    expect(sortedRows(rows, null)).toEqual(rows);
  });

  it("splits a whole and scales a line, including a flat one", () => {
    expect(pieSlices([{ value: 1 }, { value: 3 }])).toEqual([
      { share: 0.25, start: 0 },
      { share: 0.75, start: 0.25 },
    ]);
    expect(lineRange([{ values: [5, 5] }], false)).toEqual({ low: 4, high: 6 });
    expect(lineRange([{ values: [2, 4] }], true)).toEqual({ low: 0, high: 4 });
    expect(linePoints([0, 4], { low: 0, high: 4 }, 100, 40)).toEqual([
      [0, 40],
      [100, 0],
    ]);
  });

  it("counts runs per Bot inside the period", () => {
    const entry = (botId: string, at: number, kind: string, phase = "started") =>
      ({ botId, at, phase, initiator: { kind, sourceId: null } }) as SongRunAuditEntry;
    expect(
      summarizeRuns(
        [
          entry("a", 10, "person"),
          entry("a", 11, "schedule"),
          entry("a", 12, "schedule", "failed"),
          entry("b", 13, "webhook"),
          entry("b", 1, "webhook"),
        ],
        5,
      ),
    ).toEqual([
      { botId: "a", started: 2, unattended: 1, failed: 1 },
      { botId: "b", started: 1, unattended: 1, failed: 0 },
    ]);
  });
});
