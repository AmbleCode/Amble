import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import {
  parseGenerativeResult,
  type BarChartArgs,
  type FormArgs,
  type TableArgs,
} from "@getpaseo/protocol/song-generative-results";
import { BarChartCard, TableCard } from "./cards";
import { ChoicesCard, FormCard, type AnswerPort } from "./questions";
import { ActivityReportCard, type ActivityReportPort } from "./report-card";

vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    String(values?.defaultValue ?? key).replace(/\{\{(\w+)\}\}/g, (_match, name: string) =>
      String(values?.[name] ?? name),
    );
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});

const roots: Array<() => void> = [];
afterEach(() => {
  for (const unmount of roots.splice(0)) unmount();
});

async function mount(element: React.ReactElement) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(element));
  roots.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  const byId = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement;
  const click = (id: string) => act(async () => byId(id).click());
  return { container, byId, click };
}

const port = (over: Partial<AnswerPort> = {}): AnswerPort => ({
  interactive: true,
  replied: false,
  send: vi.fn(async () => undefined),
  ...over,
});

const choices = { title: "Which?", options: [{ label: "Staging" }, { label: "Production" }] };

const unchecked: BarChartArgs = {
  title: "Revenue",
  basis: "own-knowledge",
  points: [
    { label: "Sales", value: 1200 },
    { label: "Support", value: 45 },
  ],
};

test("a chart shows every value as text and says when the figures are unchecked", async () => {
  const { container } = await mount(<BarChartCard value={unchecked} />);
  expect(container.textContent).toContain("Sales");
  expect(container.textContent).toContain((1200).toLocaleString());
  expect(container.textContent).toContain("Not checked");
});

const teams: TableArgs = {
  title: "Teams",
  basis: "read",
  sources: [{ title: "Report", url: "https://example.com/r" }],
  columns: ["Team", "Hours"],
  rows: [{ cells: ["B", 2] }, { cells: ["A", 10] }],
};

test("a source address is shown as text and is not a link", async () => {
  const { container, click } = await mount(<TableCard value={teams} />);
  expect(container.textContent).toContain("Report (https://example.com/r)");
  expect(container.querySelector("a")).toBeNull();
  await click("bot-generative-sort-1");
  expect(container.textContent!.indexOf("B")).toBeLessThan(container.textContent!.indexOf("A10"));
  await click("bot-generative-sort-1");
  expect(container.textContent!.indexOf("A10")).toBeLessThan(container.textContent!.indexOf("B2"));
});

test("picking an option sends it once as the person's message", async () => {
  const answer = port();
  const { container, click } = await mount(<ChoicesCard value={choices} port={answer} />);
  await click("bot-generative-choice-0");
  await click("bot-generative-choice-1");
  expect(answer.send).toHaveBeenCalledExactlyOnceWith('My answer to "Which?": Staging');
  expect(container.textContent).toContain("Sent");
});

test.each([
  ["a read-only transcript", { interactive: false }, "Answer in the Bot's conversation."],
  ["a question already answered", { replied: true }, "You replied after this."],
])("%s cannot be answered", async (_name, over, note) => {
  const answer = port(over);
  const { container, click } = await mount(<ChoicesCard value={choices} port={answer} />);
  await click("bot-generative-choice-0");
  expect(answer.send).not.toHaveBeenCalled();
  expect(container.textContent).toContain(note);
});

test("a failed send says so and can be tried again", async () => {
  const send = vi.fn(async () => undefined).mockRejectedValueOnce(new Error("offline"));
  const { container, click } = await mount(<ChoicesCard value={choices} port={port({ send })} />);
  await click("bot-generative-choice-0");
  expect(container.textContent).toContain("Couldn't send your answer");
  await click("bot-generative-choice-0");
  expect(send).toHaveBeenCalledTimes(2);
  expect(container.textContent).toContain("Sent");
});

const room: FormArgs = {
  title: "Room",
  fields: [{ id: "day", label: "Day", type: "text", required: true }],
};

test("a form sends nothing until its required fields are filled", async () => {
  expect(parseGenerativeResult("show_form", room)).not.toBeNull();
  const answer = port();
  const { container, byId, click } = await mount(<FormCard value={room} port={answer} />);
  await click("bot-generative-submit");
  expect(answer.send).not.toHaveBeenCalled();
  expect(container.textContent).toContain("Fill in this field.");
  const input = byId("bot-generative-field-day") as HTMLInputElement;
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(input, "Monday");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click("bot-generative-submit");
  expect(answer.send).toHaveBeenCalledExactlyOnceWith('My answers to "Room":\n- Day: Monday');
});

const threeDays = { days: 3 };
const read = vi.fn(async () => {
  throw new Error("SONG_RUN_AUDIT_DENIED");
});
const reader: ActivityReportPort = { read, botName: (id) => id, now: () => 0 };

test("the report is read for the person and refuses plainly", async () => {
  const { container } = await mount(<ActivityReportCard value={threeDays} port={reader} />);
  expect(read).toHaveBeenCalledTimes(1);
  expect(container.textContent).toContain("Only the owner of this computer");
});
