import { expect, test } from "vitest";
import { sanitizeGoalHistoryItem } from "./history.js";
import { readGoalTurnReport } from "./prompt.js";
import { GoalReportStream } from "./receipt.js";

const report = { nonce: "5f0c2a52-8d0e-4c43-9d55-7c64f1e2b0a1", goalId: "goal", revision: 1 };
const receipt = `AMBLE_GOAL_REPORT ${report.nonce} {"status":"complete","evidence":"Checks passed"}`;
const proofs = [{ nonce: report.nonce, instructions: "Amble goal instructions:\nShip" }];

function stream(chunks: string[]) {
  const reader = new GoalReportStream(report);
  let visible = "";
  for (const chunk of chunks) visible += reader.push(chunk);
  const final = reader.finish();
  return { visible: visible + final.visible, result: final.result };
}

/** What a saved or provider-history row shows for the same assistant text. */
function history(text: string): string {
  const item = sanitizeGoalHistoryItem({ type: "assistant_message", text }, proofs);
  return item.type === "assistant_message" ? item.text : "";
}

test("text and receipt in one chunk leave the same visible text as history", () => {
  const text = `Verified.\n${receipt}`;
  const live = stream([text]);
  expect(live.visible).toBe("Verified.");
  expect(live.visible).toBe(readGoalTurnReport(text, report)?.text);
  expect(live.visible).toBe(history(text));
  expect(live.result).toMatchObject({ status: "complete", evidence: "Checks passed" });
});

test.each([`Verified.\n${receipt}`, `Verified.\n\n${receipt}`, `Verified.\n${receipt}\n`])(
  "every two-chunk split of %j hides the receipt and its separator",
  (text) => {
    for (let index = 0; index <= text.length; index++) {
      const live = stream([text.slice(0, index), text.slice(index)]);
      expect(live.visible, `split at ${index}`).toBe("Verified.");
      expect(live.result?.status, `split at ${index}`).toBe("complete");
    }
  },
);

test("a receipt streamed in small pieces after blank lines is still removed", () => {
  const live = stream(["Done", ".\n\n", receipt.slice(0, 20), receipt.slice(20), "\n"]);
  expect(live.visible).toBe("Done.");
  expect(live.result?.status).toBe("complete");
});

test.each([
  ["blank lines in the middle", ["one\n", "\n\ntwo\n", "three"]],
  ["a reply ending in a line break", ["one\n", "\ntwo\n", "three", "\n"]],
  ["a reply ending in several line breaks", ["one\ntwo\n\n"]],
])("ordinary text with %s keeps every line break, as history does", (_name, chunks) => {
  const text = chunks.join("");
  const live = stream(chunks);
  expect(live.visible).toBe(text);
  expect(live.visible).toBe(history(text));
  expect(live.result).toBeUndefined();
});

test("a line that starts like the receipt prefix but is not the receipt is released unchanged", () => {
  const text = `Note:\nAMBLE_GOAL_REPORT ${report.nonce} not json\nend`;
  for (let index = 0; index <= text.length; index++) {
    const live = stream([text.slice(0, index), text.slice(index)]);
    expect(live.visible, `split at ${index}`).toBe(text);
    expect(live.result).toBeUndefined();
  }
  expect(stream(["Note:\n", "AMBLE_GOAL_REPORT other\n", "end"]).visible).toBe(
    "Note:\nAMBLE_GOAL_REPORT other\nend",
  );
});
