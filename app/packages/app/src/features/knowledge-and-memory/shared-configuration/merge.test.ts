import { expect, test } from "vitest";
import { reviewMerge } from "./merge";
import {
  exportDocument,
  parseDocument,
  type PortableProfile,
  type ProfileDocument,
} from "./document";
const a = { id: "a", name: "A", provider: "claude", notes: "base", model: "base" };
const b = { id: "b", name: "B", provider: "codex" };
const c = { id: "c", name: "C", provider: "claude" };
function document(base: PortableProfile[], profiles: PortableProfile[]): ProfileDocument {
  return { format: "amble-agent-profiles", version: 1, base, profiles };
}
test("merges disjoint edits, preserves local addition and deletion", () => {
  const result = reviewMerge(
    document([a, b], [{ ...a, notes: "incoming" }, b]),
    [{ ...a, model: "local" }, c],
    { "b:profile": "local" },
  );
  expect(result.unresolved).toBe(0);
  expect(result.profiles).toEqual([{ ...a, model: "local", notes: "incoming" }, c]);
});
test("unchanged export into an empty host requires explicit add or retain-absence choice", () => {
  const doc = parseDocument(exportDocument([a]));
  const review = reviewMerge(doc, []);
  expect(review.unresolved).toBe(1);
  expect(review.conflicts[0].label).toContain("missing locally or locally deleted");
  expect(review.profiles).toEqual([]);
  expect(reviewMerge(doc, [], { "a:profile": "incoming" })).toMatchObject({
    profiles: [a],
    unresolved: 0,
  });
  expect(reviewMerge(doc, [], { "a:profile": "local" })).toMatchObject({
    profiles: [],
    unresolved: 0,
  });
});
test("incoming deletion retains a competing local edit until explicit choice", () => {
  const doc = document([a], []);
  expect(reviewMerge(doc, [{ ...a, name: "local" }]).unresolved).toBe(1);
  expect(reviewMerge(doc, [{ ...a, name: "local" }], { "a:profile": "incoming" }).profiles).toEqual(
    [],
  );
  expect(
    reviewMerge(doc, [{ ...a, name: "local" }], { "a:profile": "local" }).profiles[0].name,
  ).toBe("local");
});
test("cleared optional field is not silently restored", () => {
  const { notes: _notes, ...withoutNotes } = a;
  expect(reviewMerge(document([a], [{ ...a, name: "incoming" }]), [withoutNotes]).profiles).toEqual(
    [{ ...withoutNotes, name: "incoming" }],
  );
});
test("each conflicting field needs an explicit choice", () => {
  const doc = document([a], [{ ...a, notes: "theirs", model: "theirs" }]);
  const local = [{ ...a, notes: "ours", model: "ours" }];
  expect(reviewMerge(doc, local, { "a:notes": "incoming" }).unresolved).toBe(1);
  expect(reviewMerge(doc, local, { "a:notes": "incoming", "a:model": "local" }).profiles).toEqual([
    { ...a, notes: "theirs", model: "ours" },
  ]);
});
test("independent same-id additions conflict rather than silently blending", () => {
  expect(reviewMerge(document([], [a]), [{ ...a, notes: "local" }]).conflicts[0].id).toBe(
    "a:profile",
  );
});
test("incoming reorder applies when local unchanged; divergent orders need choice", () => {
  const doc = document([a, b, c], [c, a, b]);
  expect(reviewMerge(doc, [a, b, c]).profiles.map((p) => p.id)).toEqual(["c", "a", "b"]);
  expect(reviewMerge(doc, [b, a, c]).unresolved).toBe(1);
  expect(reviewMerge(doc, [b, a, c], { order: "local" }).profiles.map((p) => p.id)).toEqual([
    "b",
    "a",
    "c",
  ]);
  expect(reviewMerge(doc, [b, a, c], { order: "incoming" }).profiles.map((p) => p.id)).toEqual([
    "c",
    "a",
    "b",
  ]);
});
