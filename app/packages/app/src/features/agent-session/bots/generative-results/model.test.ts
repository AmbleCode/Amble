import { describe, expect, it } from "vitest";
import type { FormArgs, ReviewArgs } from "@getpaseo/protocol/bot-generative-results";
import type { BotRunAuditEntry } from "@getpaseo/protocol/bot-run-audit";
import { isGroupableToolCall } from "@/tool-calls/detail-level/grouping";
import type { StreamItem } from "@/types/stream";
import {
  answerAfter,
  choiceAnswer,
  readChoiceAnswer,
  readFormAnswer,
  readReviewAnswer,
  reviewAnswer,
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

  it("draws an image card only with a host-checked local image path", () => {
    const value = {
      path: "/home/user/.amble/images/shot.png",
      title: "Preview",
      mtime: 1700000000000,
    };
    expect(
      parseGenerativeCard(
        "mcp__amble__show_image",
        "completed",
        done(envelope("show_image", value)),
      ),
    ).toEqual({ component: "show_image", value });
    expect(
      parseGenerativeCard(
        "show_image",
        "completed",
        done(envelope("show_image", { ...value, path: "  " })),
      ),
    ).toBeNull();
    expect(
      parseGenerativeCard(
        "show_image",
        "completed",
        done(envelope("show_image", { ...value, mtime: -1 })),
      ),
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

describe("showing the answer", () => {
  const options = [{ label: "Lint" }, { label: "Tests" }, { label: "Docs" }];
  const one = { title: "Fix?", options };
  const several = { title: "Fix?", options, multiple: true, other: true };

  it("reads back a pick, several picks and a typed answer", () => {
    expect(readChoiceAnswer(one, choiceAnswer(one, "Tests"))).toEqual(["Tests"]);
    expect(readChoiceAnswer(several, choiceAnswer(several, ["Lint", "the changelog"]))).toEqual([
      "Lint",
      "the changelog",
    ]);
    const other = { ...one, other: true };
    expect(readChoiceAnswer(other, choiceAnswer(other, "Ask Sam"))).toEqual(["Ask Sam"]);
    expect(readChoiceAnswer(one, choiceAnswer(one, "Ask Sam"))).toBeNull();
    expect(readChoiceAnswer(one, "unrelated")).toBeNull();
  });

  it("reads back a form's values, with lines and skipped fields", () => {
    const form: FormArgs = {
      title: "Trip",
      fields: [
        { id: "city", label: "City", type: "text" },
        { id: "days", label: "Days", type: "number" },
        { id: "note", label: "Note", type: "textarea" },
      ],
    };
    const values = new Map([
      ["city", "Vienna"],
      ["note", "one\ntwo"],
    ]);
    expect(readFormAnswer(form, formAnswer(form, values))).toEqual(values);
    expect(readFormAnswer(form, formAnswer(form, new Map()))).toEqual(new Map());
    expect(readFormAnswer(form, 'My answers to "Trip":\n- Colour: red')).toBeNull();
    expect(readFormAnswer(form, "never mind")).toBeNull();
  });

  it("finds the answer after the call, past unrelated messages", () => {
    const detail = {};
    const call = { kind: "tool_call", payload: { data: { detail } } };
    const user = (text: string) => ({ kind: "user_message", text });
    const question = { component: "show_choices", value: one } as const;
    const answer = choiceAnswer(one, "Docs");
    expect(answerAfter([call, user("hold on"), user(answer)], detail, question)).toBe(answer);
    expect(answerAfter([user(answer), call], detail, question)).toBeNull();
  });

  it("merges pick-several and Other from beside the checked value", () => {
    const output = { ...envelope("show_choices", one), choice: { multiple: true, other: true } };
    expect(parseGenerativeCard("show_choices", "completed", done(output))).toEqual({
      component: "show_choices",
      value: several,
    });
    expect(
      parseGenerativeCard("show_choices", "completed", done(envelope("show_choices", one))),
    ).toEqual({ component: "show_choices", value: one });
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

  it("reads and writes a review card's one batched answer", () => {
    const card: ReviewArgs = {
      title: "Logo ideas",
      options: [{ label: "Mark" }, { label: "Wordmark" }, { label: "Badge" }],
    };
    const message = reviewAnswer(card, {
      Mark: { decision: "approve" },
      Wordmark: { decision: "change", note: "Make it shorter" },
      Badge: { decision: "skip" },
    });
    expect(message).toBe(
      'My review of "Logo ideas":\n- Mark: Approve\n- Wordmark: Change — Make it shorter\n- Badge: Skip',
    );
    expect(readReviewAnswer(card, message)).toEqual(
      new Map([
        ["Mark", { decision: "approve" }],
        ["Wordmark", { decision: "change", note: "Make it shorter" }],
        ["Badge", { decision: "skip" }],
      ]),
    );
    expect(readReviewAnswer(card, 'My review of "Other":\n- Mark: Approve')).toBeNull();
    expect(readReviewAnswer(card, 'My review of "Logo ideas":\n- Unknown: Approve')).toBeNull();
    expect(
      parseGenerativeCard("show_review", "completed", done(envelope("show_review", card))),
    ).toEqual({ component: "show_review", value: card });
  });

  it("counts runs per Bot inside the period", () => {
    const entry = (botId: string, at: number, kind: string, phase = "started") =>
      ({ botId, at, phase, initiator: { kind, sourceId: null } }) as BotRunAuditEntry;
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
