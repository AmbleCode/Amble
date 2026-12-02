import { expect, test } from "vitest";
import { addCallTurn, type CallTurn } from "./call-turns";

const ids = () => ({ current: 0 });

test("a growing caption extends the same turn", () => {
  const id = ids();
  let turns: CallTurn[] = addCallTurn([], "you", "hello", id);
  turns = addCallTurn(turns, "you", "hello there", id);
  expect(turns).toEqual([{ id: 0, role: "you", text: "hello there" }]);
});

test("a different caption starts a new turn, and speakers alternate", () => {
  const id = ids();
  let turns: CallTurn[] = addCallTurn([], "you", "hello", id);
  turns = addCallTurn(turns, "bot", "hi, how can I help?", id);
  turns = addCallTurn(turns, "you", "what is on today", id);
  expect(turns.map((turn) => [turn.role, turn.text])).toEqual([
    ["you", "hello"],
    ["bot", "hi, how can I help?"],
    ["you", "what is on today"],
  ]);
});

test("the same caption twice adds nothing", () => {
  const id = ids();
  let turns: CallTurn[] = addCallTurn([], "bot", "done", id);
  turns = addCallTurn(turns, "bot", "done", id);
  expect(turns).toHaveLength(1);
});
