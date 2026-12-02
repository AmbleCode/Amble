import { expect, it } from "vitest";
import { serializeSessionBundle, type SessionBundle } from "./format";
import { describeBundleError, reviewSessionBundle, reviewTranscript } from "./review";

const bundle: SessionBundle = {
  format: "amble-session-reference",
  version: 1,
  purpose: "human-review-only",
  exportedAt: "2026-10-03T12:00:00.000Z",
  title: "Handoff",
  provider: "claude",
  model: "model",
  transcript: [
    { kind: "user_message", timestamp: "2026-10-03T12:00:00Z", text: "Review\n\nthe   changes" },
    {
      kind: "tool_call",
      timestamp: "not a time",
      text: JSON.stringify({
        type: "tool_call",
        name: "Bash",
        status: "completed",
        detail: { type: "shell", command: "npm test" },
      }),
    },
  ],
  selection: { partial: true, description: "selected" },
  workingTreeDiff: JSON.stringify([{ path: "src/a.ts" }, { path: "README.md" }]),
  verification: [
    JSON.stringify({ transcriptIndex: 1, command: "npm test", status: "completed", exitCode: 0 }),
  ],
  redactions: 0,
};

it("summarizes the exact serialized preview a reviewer will copy", () => {
  const review = reviewSessionBundle(serializeSessionBundle(bundle))!;
  expect(review.source).toBe("claude · model");
  expect(review.partial).toBe(true);
  expect(review.changedFiles).toEqual(["src/a.ts", "README.md"]);
  expect(review.evidence).toEqual([{ command: "npm test", status: "completed", exitCode: 0 }]);
  expect(review.entries[0]).toMatchObject({ label: "User", snippet: "Review the changes" });
  expect(review.entries[0].text).toBe("Review\n\nthe   changes");
  expect(review.entries[1]).toMatchObject({
    label: "Tool · Bash",
    snippet: "npm test — completed",
    time: "not a time",
  });
  expect(JSON.parse(review.entries[1].structured!)).toMatchObject({ name: "Bash" });
  expect(review.entries[0].structured).toBeNull();
});

it("labels unusual imported kinds as readable text, never inherited object members", () => {
  const entries = reviewTranscript(
    ["constructor", "__proto__", "toString", "file_change", "", "-"].map((kind) => ({
      kind,
      timestamp: "t",
      text: "x",
    })),
  );
  expect(entries.map((entry) => entry.label)).toEqual([
    "Constructor",
    "Proto",
    "ToString",
    "File change",
    "Entry",
    "Entry",
  ]);
  for (const entry of entries) expect(typeof entry.label).toBe("string");
});

it("keeps tool text inert and tolerates a non-structured diff or malformed evidence", () => {
  const review = reviewSessionBundle(
    serializeSessionBundle({
      ...bundle,
      transcript: [{ kind: "tool_call", timestamp: "t", text: "{not json" }],
      workingTreeDiff: "+raw diff",
      verification: ["{", JSON.stringify({ status: "x" })],
    }),
  )!;
  expect(review.entries[0]).toMatchObject({ label: "Tool", snippet: "{not json" });
  expect(review.changedFiles).toBeNull();
  expect(review.diffIncluded).toBe(true);
  expect(review.evidence).toEqual([]);
  expect(reviewSessionBundle(null)).toBeNull();
  expect(reviewSessionBundle("[]")).toBeNull();
});

it("keeps the diagnostic code and gives recovery copy for each failure", () => {
  expect(describeBundleError("SESSION_BUNDLE_INVALID: Invalid")).toMatchObject({
    code: "SESSION_BUNDLE_INVALID",
    title: "Not a supported session handoff",
  });
  expect(describeBundleError("SESSION_BUNDLE_READ_FAILED: Check access.")).toEqual({
    code: "SESSION_BUNDLE_READ_FAILED",
    title: "Couldn't read this conversation",
    description: "Check access.",
  });
  expect(describeBundleError("SESSION_BUNDLE_READ_FAILED: x", "directory").title).toBe(
    "Couldn't load conversations",
  );
  expect(describeBundleError("constructor: x").title).toBe("Couldn't read this conversation");
});

it("gives export recovery instead of paste instructions when reading fails validation", () => {
  expect(describeBundleError("SESSION_BUNDLE_INVALID: Invalid", "read")).toEqual({
    code: "SESSION_BUNDLE_INVALID",
    title: "Couldn't prepare this export",
    description: "Try again or choose another conversation. Nothing was copied.",
  });
  expect(describeBundleError("SESSION_BUNDLE_TOO_LARGE: Large", "read").title).toBe(
    "Too large to export",
  );
});
