import { expect, test } from "vitest";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";
import {
  GitToolsFullRefSchema,
  GitToolsRefDetailsSchema,
  GitToolsRefsDetailsSchema,
  GitToolsReflogDetailsSchema,
  GitToolsOperationSchema,
  GitToolsQuerySchema,
} from "./git-tools.js";
const oid = "a".repeat(40),
  other = "b".repeat(40),
  token = "c".repeat(64);
const row = () => ({
  ref: "refs/heads/main",
  kind: "local",
  oid,
  objectType: "commit",
  commitOid: oid,
  symbolicTarget: null,
  upstream: null,
  comparison: { ahead: 0, behind: 0, mergeBaseOid: oid },
  occupancy: { current: true, elsewhere: false },
  protection: { status: "unknown", source: null, revision: null },
});
const page = () => ({
  workspaceId: "w",
  base: { ref: "HEAD", oid },
  coverage: "heads-remotes-tags",
  totalCount: 1,
  rows: [row()],
  refsToken: token,
});
test("full refs reject revision syntax and tracking carries reviewed objects/config token", () => {
  expect(GitToolsFullRefSchema.parse("refs/remotes/origin/main")).toBe("refs/remotes/origin/main");
  expect(GitToolsFullRefSchema.parse("refs/heads/-flag")).toBe("refs/heads/-flag");
  for (const ref of [
    "refs/heads/café",
    "refs/heads/feature+one",
    "refs/tags/版本",
    "refs/remotes/origin/naïve",
  ])
    expect(GitToolsFullRefSchema.parse(ref)).toBe(ref);
  for (const ref of [
    "main",
    "HEAD@{0}",
    "refs/heads/../outside",
    "refs/heads/a.lock",
    "refs/heads/a b",
    "refs/heads/a@{0}",
    "refs/heads/a~1",
    "refs/heads/a^",
    "refs/heads/a:b",
    "refs/heads/a?b",
    "refs/heads/a*b",
    "refs/heads/a[b",
    "refs/heads/a\\b",
    "refs/heads/a\u007fb",
    "refs/heads/a\u0001b",
    "refs/heads/.hidden",
    "refs/heads/a.lock/child",
    "refs/heads/a//b",
    "refs/heads/a.",
    "refs/heads/",
  ])
    expect(GitToolsFullRefSchema.safeParse(ref).success).toBe(false);
  const set = {
    kind: "branchTrackingSet",
    branch: "refs/heads/main",
    branchOid: oid,
    upstream: "refs/remotes/origin/main",
    upstreamOid: other,
    refsToken: token,
  };
  expect(GitToolsOperationSchema.parse(set)).toEqual(set);
  for (const operation of [
    { ...set, refsToken: undefined },
    { ...set, upstreamOid: undefined },
    { ...set, upstream: "refs/tags/v1" },
    { ...set, branch: "refs/remotes/origin/main" },
    { ...set, configKey: "arbitrary" },
  ])
    expect(GitToolsOperationSchema.safeParse(operation).success).toBe(false);
  expect(
    GitToolsOperationSchema.safeParse({
      kind: "branchTrackingClear",
      branch: "refs/heads/main",
      branchOid: oid,
      refsToken: token,
    }).success,
  ).toBe(false);
});
test("annotated/noncommit refs preserve object identity without inventing commit facts", () => {
  const tag = { ...row(), ref: "refs/tags/v1", kind: "tag", objectType: "tag", oid: other };
  expect(GitToolsRefDetailsSchema.parse(tag).commitOid).toBe(oid);
  const tree = { ...tag, objectType: "tree", commitOid: null, comparison: null };
  expect(GitToolsRefDetailsSchema.parse(tree).commitOid).toBeNull();
  expect(
    GitToolsRefDetailsSchema.safeParse({ ...tree, comparison: row().comparison }).success,
  ).toBe(false);
  expect(GitToolsRefDetailsSchema.safeParse({ ...row(), commitOid: other }).success).toBe(false);
  expect(GitToolsRefDetailsSchema.safeParse({ ...tag, kind: "local" }).success).toBe(false);
});
test("missing upstream and unknown protection are explicit, while known facts need provenance", () => {
  const missing = {
    ref: "refs/remotes/origin/deleted",
    status: "missing",
    oid: null,
    ahead: null,
    behind: null,
  };
  expect(GitToolsRefDetailsSchema.parse({ ...row(), upstream: missing }).upstream?.status).toBe(
    "missing",
  );
  expect(
    GitToolsRefDetailsSchema.safeParse({ ...row(), upstream: { ...missing, ahead: 0 } }).success,
  ).toBe(false);
  expect(
    GitToolsRefDetailsSchema.safeParse({ ...row(), upstream: { ...missing, status: "resolved" } })
      .success,
  ).toBe(false);
  expect(
    GitToolsRefDetailsSchema.safeParse({
      ...row(),
      protection: { status: "unprotected", source: null, revision: null },
    }).success,
  ).toBe(false);
  expect(
    GitToolsRefDetailsSchema.parse({
      ...row(),
      protection: { status: "protected", source: "project-policy", revision: token },
    }).protection.status,
  ).toBe("protected");
});
test("unrelated bases, path-free multiple occupancy and bounded ref counts remain truthful", () => {
  expect(
    GitToolsRefsDetailsSchema.parse({
      ...page(),
      rows: [
        {
          ...row(),
          comparison: { ahead: 2, behind: 3, mergeBaseOid: null },
          occupancy: { current: true, elsewhere: true },
        },
      ],
    }).rows[0].comparison?.mergeBaseOid,
  ).toBeNull();
  expect(
    GitToolsRefsDetailsSchema.safeParse({ ...page(), rows: [row(), row()], totalCount: 2 }).success,
  ).toBe(false);
  expect(GitToolsRefsDetailsSchema.safeParse({ ...page(), totalCount: 0 }).success).toBe(false);
  expect(
    GitToolsRefsDetailsSchema.safeParse({
      ...page(),
      rows: [{ ...row(), occupancy: { current: false, elsewhere: true, path: "/unapproved" } }],
    }).success,
  ).toBe(false);
  expect(
    GitToolsRefsDetailsSchema.parse({
      ...page(),
      base: { ref: null, oid: null },
      rows: [{ ...row(), comparison: null }],
    }).base.oid,
  ).toBeNull();
});
test("reflog selectors are display-only and actual bounded coverage includes source identity", () => {
  const entry = { entryId: "entry", oid, selector: "HEAD@{0}", subject: null, createdAt: null };
  const log = {
    workspaceId: "w",
    ref: "HEAD",
    resolvedOid: oid,
    entries: [entry],
    coverage: "complete",
    totalObserved: 1,
    reflogToken: token,
  };
  expect(GitToolsReflogDetailsSchema.parse(log).entries[0].selector).toBe("HEAD@{0}");
  expect(
    GitToolsReflogDetailsSchema.parse({ ...log, resolvedOid: null, entries: [], totalObserved: 0 })
      .entries,
  ).toEqual([]);
  for (const selector of ["OTHER@{0}", "HEAD@{bad@{0}", "HEAD@{0};command"])
    expect(
      GitToolsReflogDetailsSchema.safeParse({ ...log, entries: [{ ...entry, selector }] }).success,
    ).toBe(false);
  expect(GitToolsQuerySchema.safeParse({ kind: "reflogDetails", ref: "HEAD@{0}" }).success).toBe(
    false,
  );
  expect(GitToolsQuerySchema.safeParse({ kind: "reflogDetails", ref: "HEAD" }).success).toBe(true);
  expect(
    GitToolsReflogDetailsSchema.safeParse({
      ...log,
      entries: [{ ...entry, subject: "https://example.invalid?token=synthetic" }],
    }).success,
  ).toBe(false);
});

test("real outbound boundary accepts full-ref pages and rejects contradictory or injected facts", () => {
  const result = {
    ...page(),
    base: { ref: "refs/heads/café+one", oid },
    rows: [{ ...row(), ref: "refs/heads/café+one" }],
  };
  expect(GitToolsQuerySchema.parse({ kind: "refsDetails", base: result.base.ref })).toMatchObject({
    base: result.base.ref,
  });
  const wire = (value: unknown) => ({
    type: "session",
    message: {
      type: "git.tools.read.response",
      payload: { requestId: "refs-read", workspaceId: "w", result: value },
    },
  });
  expect(validateWSOutboundMessage(wire(result)).success).toBe(true);
  for (const changed of [
    { ...result, rows: [{ ...row(), ref: "refs/heads/a@{0}" }] },
    { ...result, rows: [{ ...row(), objectType: "blob", commitOid: null }] },
    { ...result, rows: [{ ...row(), kind: "tag" }] },
    { ...result, privilegedPaths: ["/synthetic-unapproved"] },
  ])
    expect(validateWSOutboundMessage(wire(changed)).success).toBe(false);
  expect(validateWSOutboundMessage({ ...wire(result), type: "other-envelope" }).success).toBe(
    false,
  );
  expect(
    validateWSOutboundMessage(
      wire({
        workspaceId: "w",
        ref: "refs/heads/café+one",
        resolvedOid: oid,
        entries: [
          {
            entryId: "entry",
            oid,
            selector: "refs/heads/café+one@{0}",
            subject: null,
            createdAt: null,
          },
        ],
        coverage: "complete",
        totalObserved: 1,
        reflogToken: token,
      }),
    ).success,
  ).toBe(true);
});
