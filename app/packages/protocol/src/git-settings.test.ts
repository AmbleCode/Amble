import { expect, test } from "vitest";
import {
  GitToolsRepositorySettingsSchema,
  GitToolsExecuteRequestSchema,
  GitToolsOperationSchema,
  GitToolsQuerySchema,
} from "./git-tools.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

const keys = ["user.name", "user.email", "core.autocrlf", "core.safecrlf", "init.defaultBranch"];
const page = () => ({
  workspaceId: "w",
  scope: "repository-local",
  settingsToken: "private-token",
  expiresAt: "2026-10-09T08:00:00.000Z",
  worktreeStatus: "disabled",
  localIncludes: false,
  worktreeIncludes: null,
  rows: keys.map((key) => ({ key, local: { status: "unset" }, worktree: null })),
});
const wire = (result: unknown) => ({
  type: "session",
  message: {
    type: "git.tools.read.response",
    payload: { requestId: "r", workspaceId: "w", result },
  },
});
const request = (operation: unknown) => ({
  type: "git.tools.execute.request",
  requestId: "r",
  workspaceId: "w",
  expectedHead: null,
  expectedState: "a".repeat(64),
  operation,
});
const patch = (key: string, value: unknown) => ({
  kind: "repositorySettingSet",
  settingsToken: "opaque",
  key,
  value,
});

test("repository settings preserve explicit local and worktree facts through the real outbound boundary", () => {
  const result = {
    ...page(),
    worktreeStatus: "enabled",
    localIncludes: true,
    worktreeIncludes: false,
    rows: page().rows.map((row) => ({
      key: row.key,
      local: row.local,
      worktree: { status: "unset" },
    })),
  };
  const selected = Object.assign({}, result, {
    rows: result.rows.map((row) =>
      row.key === "user.name"
        ? Object.assign({}, row, {
            local: { status: "value", value: "Local Author" },
            worktree: { status: "value", value: "Other Author" },
          })
        : row,
    ),
  });
  expect(GitToolsRepositorySettingsSchema.parse(selected)).toEqual(selected);
  expect(validateWSOutboundMessage(wire(selected)).success).toBe(true);
  const unavailable = Object.assign({}, page(), {
    worktreeStatus: "unavailable",
    rows: page().rows.map((row) =>
      Object.assign({}, row, { local: { status: "unavailable", reason: "duplicate" } }),
    ),
  });
  expect(validateWSOutboundMessage(wire(unavailable)).success).toBe(true);
  expect(GitToolsQuerySchema.parse({ kind: "repositorySettings" })).toEqual({
    kind: "repositorySettings",
  });
});

test("exact five keys and worktree extension facts cannot become contradictory or leak private fields", () => {
  const value = page();
  for (const change of [
    { rows: [] },
    { rows: value.rows.slice(1) },
    { rows: [value.rows[0], ...value.rows.slice(0, 4)] },
    {
      rows: [
        ...value.rows,
        { key: "credential.helper", local: { status: "unset" }, worktree: null },
      ],
    },
    { worktreeStatus: "enabled" },
    { worktreeIncludes: false },
    { scope: "effective" },
    { configPath: "private" },
    { effective: {} },
    { settingsToken: "x".repeat(161) },
    { expiresAt: "tomorrow" },
    {
      rows: value.rows.map((row) =>
        Object.assign({}, row, {
          local: { status: "unavailable", reason: "duplicate", value: "private" },
        }),
      ),
    },
  ]) {
    expect(
      GitToolsRepositorySettingsSchema.safeParse(Object.assign({}, value, change)).success,
    ).toBe(false);
    expect(validateWSOutboundMessage(wire(Object.assign({}, value, change))).success).toBe(false);
  }
  expect(
    GitToolsQuerySchema.safeParse({ kind: "repositorySettings", scope: "global" }).success,
  ).toBe(false);
});

test("setting key controls its value and preserves safe Unicode without legacy ASCII names", () => {
  for (const [key, value] of [
    ["user.name", "Zoë"],
    ["user.email", "author@example.invalid"],
    ["core.autocrlf", "input"],
    ["core.safecrlf", "warn"],
    ["init.defaultBranch", "café+topic"],
    ["init.defaultBranch", "-flag"],
  ]) {
    expect(GitToolsOperationSchema.parse(patch(key, value))).toEqual(patch(key, value));
    const result = Object.assign({}, page(), {
      rows: page().rows.map((row) =>
        row.key === key ? Object.assign({}, row, { local: { status: "value", value } }) : row,
      ),
    });
    expect(validateWSOutboundMessage(wire(result)).success).toBe(true);
  }
  const invalidValues: Array<[string, unknown]> = [
    ["user.name", " "],
    ["user.name", "https://private"],
    ["user.name", "a:secret@host"],
    ["user.name", "a\u0085b"],
    ["user.email", "a b@host"],
    ["user.email", "user:secret@host"],
    ["core.autocrlf", true],
    ["core.safecrlf", "input"],
    ["init.defaultBranch", "topic@{1}"],
    ["init.defaultBranch", "a.lock"],
  ];
  for (const [key, value] of invalidValues) {
    expect(GitToolsOperationSchema.safeParse(patch(key, value)).success).toBe(false);
    const result = Object.assign({}, page(), {
      rows: page().rows.map((row) =>
        row.key === key ? Object.assign({}, row, { local: { status: "value", value } }) : row,
      ),
    });
    expect(validateWSOutboundMessage(wire(result)).success).toBe(false);
  }
});

test("fixed-key local removal retains mandatory outer review guards and rejects arbitrary command scope", () => {
  for (const key of keys)
    expect(GitToolsExecuteRequestSchema.safeParse(request(patch(key, null))).success).toBe(true);
  for (const operation of [
    patch("include.path", "private"),
    Object.assign({}, patch("user.name", "Name"), { scope: "global" }),
    Object.assign({}, patch("user.name", "Name"), { settingsToken: "" }),
  ])
    expect(GitToolsExecuteRequestSchema.safeParse(request(operation)).success).toBe(false);
  expect(
    GitToolsExecuteRequestSchema.safeParse(
      Object.assign({}, request(patch("user.name", "Name")), { expectedHead: undefined }),
    ).success,
  ).toBe(false);
  expect(
    GitToolsExecuteRequestSchema.safeParse(
      Object.assign({}, request(patch("user.name", "Name")), { expectedState: undefined }),
    ).success,
  ).toBe(false);
});

test("unavailable fields retain an explicit reason and do not silently acquire defaults", () => {
  for (const reason of ["duplicate", "invalid"]) {
    const result = Object.assign({}, page(), {
      rows: page().rows.map((row) =>
        Object.assign({}, row, { local: { status: "unavailable", reason } }),
      ),
    });
    expect(validateWSOutboundMessage(wire(result)).success).toBe(true);
  }
  for (const local of [
    { status: "unavailable" },
    { status: "unavailable", reason: "empty" },
    { status: "unset", value: "guessed" },
    { status: "value" },
  ]) {
    expect(
      validateWSOutboundMessage(
        wire(
          Object.assign({}, page(), {
            rows: page().rows.map((row) => Object.assign({}, row, { local })),
          }),
        ),
      ).success,
    ).toBe(false);
  }
});
