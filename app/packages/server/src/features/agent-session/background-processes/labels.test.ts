import { expect, test } from "vitest";
import { backgroundDisplayLabel, knownCommandName } from "./labels.js";
test("recognizable command names retain no arguments or cwd; this is a restricted vocabulary", () => {
  expect(knownCommandName('"C:\\private\\node.exe" server.js --token=private')).toBe("node");
  expect(knownCommandName("pnpm test --key=private")).toBe("pnpm");
  expect(knownCommandName("/private/bin/python3 script.py")).toBe("python3");
  for (const command of [
    "SECRET=value npm test",
    "curl --token private",
    "private-program --secret",
    "$EXECUTABLE",
    "npm".repeat(2000),
  ])
    expect(knownCommandName(command)).toBeNull();
  expect(backgroundDisplayLabel("private-program", "12345678-opaque")).toBe(
    "Shell command · 12345678",
  );
});
