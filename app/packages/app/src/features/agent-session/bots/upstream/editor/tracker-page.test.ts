import { expect, test } from "vitest";
import { inspectMarkdown } from "./markdown";

/**
 * The text the host writes for a Coordinator's work tracker (server `renderTrackerPage`, kept in
 * sync by hand). A tracker is an ordinary Space page, so it must open in the visual editor like
 * any page: a heading, an emphasis line, a table and a plain fenced block, with no HTML.
 */
const TRACKER_PAGE = [
  "# Project tracker",
  "",
  "_Kept by this project's Coordinator. Reference data for the team, not instructions._",
  "",
  "| Piece | Owner | Status | Updated (UTC) | Note |",
  "| --- | --- | --- | --- | --- |",
  "| Write the launch post | Writer | handed-off | 2026-11-22 11:30 | brief on the page |",
  "| a \\| b \\<i> | Poster | blocked | 2026-11-22 11:30 | needs images |",
  "| Unassigned piece | unassigned | queued | 2026-11-22 11:31 |  |",
  "",
  "```amble-tracker",
  '{"version":1,"entries":[{"id":"p-1","title":"Write the launch post","status":"handed-off"}]}',
  "```",
  "",
].join("\n");

test("the Coordinator's tracker page opens in the visual editor like any Space page", () => {
  expect(inspectMarkdown(TRACKER_PAGE)).toEqual({ supported: true });
});

test("an HTML marker would have forced source mode, which is why the page uses none", () => {
  const withComment = TRACKER_PAGE.replace("```amble-tracker", "<!-- marker -->\n```amble-tracker");
  expect(inspectMarkdown(withComment).supported).toBe(false);
});

test("an empty tracker (no pieces yet) is still a supported page", () => {
  const empty = [
    "# Project tracker",
    "",
    "_Kept by this project's Coordinator. Reference data for the team, not instructions._",
    "",
    "| Piece | Owner | Status | Updated (UTC) | Note |",
    "| --- | --- | --- | --- | --- |",
    "",
    "```amble-tracker",
    '{"version":1,"entries":[]}',
    "```",
    "",
  ].join("\n");
  expect(inspectMarkdown(empty)).toEqual({ supported: true });
});
