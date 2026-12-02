import { expect, test } from "vitest";
import { groupLocalModelProviders } from "./provider-groups";

const row = (provider: string, key: string | undefined, computer: string, status = "ready") => ({
  provider,
  localEndpointKey: key,
  computer,
  status,
});

test("groups only matching local endpoints on one computer in first-seen order", () => {
  const groups = groupLocalModelProviders(
    [
      row("local-a", "endpoint-1", "mac"),
      row("opencode", undefined, "mac"),
      row("local-b", "endpoint-1", "mac"),
      row("local-c", "endpoint-2", "mac"),
      row("local-d", "endpoint-1", "pc"),
    ],
    (entry) => entry.computer,
  );
  expect(groups.map((group) => group.entries.map((entry) => entry.provider))).toEqual([
    ["local-a", "local-b"],
    ["opencode"],
    ["local-c"],
    ["local-d"],
  ]);
});

test("older hosts keep individual rows and mixed status is never ready", () => {
  const groups = groupLocalModelProviders(
    [
      row("local-a", undefined, "mac"),
      row("local-b", undefined, "mac"),
      row("local-c", "endpoint", "mac", "ready"),
      row("local-d", "endpoint", "mac", "unavailable"),
    ],
    (entry) => entry.computer,
  );
  expect(groups.map((group) => group.status)).toEqual(["ready", "ready", "mixed"]);
  expect(groups.map((group) => group.entries.length)).toEqual([1, 1, 2]);
});
