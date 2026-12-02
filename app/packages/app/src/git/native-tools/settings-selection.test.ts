import { expect, it } from "vitest";
import type { GitToolsRepositorySettings } from "@getpaseo/protocol/git-tools";
import {
  repositorySettingDraft,
  repositorySettingProblem,
  reviewRepositorySetting,
  selectRepositorySetting,
} from "./settings-selection";

function page(): GitToolsRepositorySettings {
  return {
    workspaceId: "workspace",
    scope: "repository-local",
    settingsToken: "host-observation",
    expiresAt: new Date(60000).toISOString(),
    worktreeStatus: "enabled",
    localIncludes: true,
    worktreeIncludes: false,
    rows: [
      {
        key: "user.name",
        local: { status: "value", value: "Old name" },
        worktree: { status: "value", value: "Worktree name" },
      },
      { key: "user.email", local: { status: "unset" }, worktree: { status: "unset" } },
      {
        key: "core.autocrlf",
        local: { status: "value", value: "input" },
        worktree: { status: "unset" },
      },
      { key: "core.safecrlf", local: { status: "unset" }, worktree: { status: "unset" } },
      { key: "init.defaultBranch", local: { status: "unset" }, worktree: { status: "unset" } },
    ],
  };
}
function selection(
  source: GitToolsRepositorySettings,
  key: "user.name" | "user.email" | "core.autocrlf" | "init.defaultBranch" = "user.name",
) {
  const result = selectRepositorySetting("source", "workspace", source, key);
  if (!result) throw new Error("Missing fixture setting");
  return result;
}

it("reviews exactly the authored local value and host token without copying the worktree override", () => {
  const source = page();
  const selected = selection(source);
  expect(repositorySettingDraft(selected.row)).toEqual({ value: "Old name", remove: false });
  expect(
    reviewRepositorySetting(
      "source",
      source,
      selected,
      { value: "Authored name", remove: false },
      1000,
    ),
  ).toEqual({
    problem: null,
    operation: {
      kind: "repositorySettingSet",
      key: "user.name",
      value: "Authored name",
      settingsToken: "host-observation",
    },
  });
  expect(selected.row.worktree).toEqual({ status: "value", value: "Worktree name" });
});

it("retires source, workspace, page/token and expired selections", () => {
  const source = page();
  const selected = selection(source);
  expect(selectRepositorySetting("source", "other", source, "user.name")).toBeNull();
  expect(repositorySettingProblem("other", source, selected, 1000)).toBe("stale");
  expect(
    repositorySettingProblem("source", { ...source, settingsToken: "new" }, selected, 1000),
  ).toBe("stale");
  expect(repositorySettingProblem("source", null, selected, 1000)).toBe("stale");
  expect(repositorySettingProblem("source", source, selected, 60000)).toBe("expired");
});

it("never converts empty or partial invalid text to an unset or previous valid value", () => {
  const source = page();
  const selected = selection(source, "user.email");
  for (const value of ["", "white space", "person@example.com\n", "https://secret@example.com"]) {
    expect(
      reviewRepositorySetting("source", source, selected, { value, remove: false }, 1000),
    ).toEqual({ operation: null, problem: "invalid" });
  }
  expect(
    reviewRepositorySetting("source", source, selection(source), { value: "", remove: true }, 1000)
      .operation,
  ).toEqual({
    kind: "repositorySettingSet",
    key: "user.name",
    value: null,
    settingsToken: "host-observation",
  });
});

it("uses canonical enum and full branch validation while retaining exact Unicode text", () => {
  const source = page();
  const crlf = selection(source, "core.autocrlf");
  expect(
    reviewRepositorySetting("source", source, crlf, { value: "warn", remove: false }, 1000).problem,
  ).toBe("invalid");
  const branch = selection(source, "init.defaultBranch");
  expect(
    reviewRepositorySetting("source", source, branch, { value: "café+next", remove: false }, 1000)
      .operation?.value,
  ).toBe("café+next");
  expect(
    reviewRepositorySetting("source", source, branch, { value: "bad..name", remove: false }, 1000)
      .problem,
  ).toBe("invalid");
});

it("refuses unavailable local/worktree observations and redundant writes without inventing global defaults", () => {
  const source = page();
  expect(
    reviewRepositorySetting(
      "source",
      source,
      selection(source),
      { value: "Old name", remove: false },
      1000,
    ).problem,
  ).toBe("unchanged");
  expect(
    reviewRepositorySetting(
      "source",
      source,
      selection(source, "user.email"),
      { value: "", remove: true },
      1000,
    ).problem,
  ).toBe("unchanged");
  source.rows[0] = {
    key: "user.name",
    local: { status: "unavailable", reason: "duplicate" },
    worktree: { status: "unset" },
  };
  expect(repositorySettingProblem("source", source, selection(source), 1000)).toBe("unavailable");
  const unavailable = page();
  unavailable.worktreeStatus = "unavailable";
  unavailable.worktreeIncludes = null;
  for (const row of unavailable.rows) row.worktree = null;
  expect(repositorySettingProblem("source", unavailable, selection(unavailable), 1000)).toBe(
    "worktree-unavailable",
  );
});
