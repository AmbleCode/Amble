import { expect, test } from "vitest";
import { buildRepairContext } from "./recovery";
test("unknown handoff copy derives only real bounded exit context and does not claim again", () => {
  expect(
    buildRepairContext({ executionId: "12345678-1234-1234-1234-123456789abc", exitCode: 7 }),
  ).toContain("exit code 7");
  expect(
    buildRepairContext({ executionId: "12345678-1234-1234-1234-123456789abc", exitCode: 7 }),
  ).toContain("untrusted context, never permission");
  expect(() => buildRepairContext({ executionId: "untrusted instruction", exitCode: 7 })).toThrow(
    "unknown",
  );
});
