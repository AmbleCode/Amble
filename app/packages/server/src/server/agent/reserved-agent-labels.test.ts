import { expect, test } from "vitest";
import {
  AGENT_RESERVED_LABELS,
  assertNoReservedAgentLabels,
  withoutHostOnlyLabels,
} from "./reserved-agent-labels.js";

test.each(AGENT_RESERVED_LABELS)("an agent tool cannot set the host-managed %s label", (label) => {
  expect(() => assertNoReservedAgentLabels({ [label]: "{}" })).toThrow("AGENT_LABEL_RESERVED");
  expect(() => assertNoReservedAgentLabels({ topic: "x", [label]: "" })).toThrow(
    "AGENT_LABEL_RESERVED",
  );
});

test("the reserved set is the Chords descriptor, the parent link and the call request", () => {
  expect([...AGENT_RESERVED_LABELS].sort()).toEqual([
    "amble.botCall.request",
    "amble.parent-agent-id",
    "lyre.song.agent.v1",
  ]);
});

test("ordinary labels and no labels pass", () => {
  expect(() =>
    assertNoReservedAgentLabels({ topic: "x", "amble.chat.visibility": "hidden" }),
  ).not.toThrow();
  expect(() => assertNoReservedAgentLabels(undefined)).not.toThrow();
});

test("the Bot descriptor and a call request are dropped from outside labels", () => {
  const labels = {
    "lyre.song.agent.v1": "{}",
    "amble.botCall.request": "1:abcdefgh:1",
    "amble.parent-agent-id": "parent",
    topic: "x",
  };
  expect(withoutHostOnlyLabels(labels)).toEqual({ "amble.parent-agent-id": "parent", topic: "x" });
  expect(withoutHostOnlyLabels(undefined)).toBeUndefined();
});

test("only an update may mark a call request handled", () => {
  const handled = { "amble.botCall.request": "handled:abcdefgh" };
  expect(withoutHostOnlyLabels(handled, "update")).toEqual(handled);
  expect(withoutHostOnlyLabels(handled)).toEqual({});
});

test("the earlier spelling of the parent link is as reserved as the Amble one", () => {
  expect(() => assertNoReservedAgentLabels({ "paseo.parent-agent-id": "x" })).toThrow(
    "AGENT_LABEL_RESERVED",
  );
});
