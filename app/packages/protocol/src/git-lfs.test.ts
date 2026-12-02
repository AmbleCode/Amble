import { expect, test } from "vitest";
import {
  GitToolsLfsDetailsSchema,
  GitToolsLfsPointerSchema,
  GitToolsQuerySchema,
} from "./git-tools.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

const hash = "a".repeat(64),
  object = "b".repeat(40);
const lfs = { attribute: "lfs", reported: "lfs" };
const other = { attribute: "other", reported: "unspecified" };
const pointer = () => ({ kind: "pointer", oid: hash, size: "4", canonical: true, extensions: [] });
const row = () => ({
  path: "assets/caf\u00e9.bin",
  attributes: { working: other, index: lfs },
  index: { kind: "blob", oid: object, mode: "100644", byteLength: "126", pointer: pointer() },
  working: {
    kind: "file",
    byteLength: "4",
    completeSha256: hash,
    pointer: { kind: "not-pointer" },
    hashStatus: "complete",
  },
  content: "hydrated",
});
const page = (rows: unknown[] = [row()]) => ({
  workspaceId: "w",
  rows,
  attributeScope: "repository-local",
  network: "not-contacted",
  tool: { status: "unprobed", version: null },
});
const wire = (result: unknown) => ({
  type: "session",
  message: {
    type: "git.tools.read.response",
    payload: { requestId: "r", workspaceId: "w", result },
  },
});

test("LFS facts retain index provenance, exact hashes and unprobed tool status through the actual outbound boundary", () => {
  expect(GitToolsLfsDetailsSchema.parse(page())).toEqual(page());
  expect(validateWSOutboundMessage(wire(page())).success).toBe(true);
  const noncanonical = {
    ...row(),
    index: { ...row().index, pointer: { ...pointer(), canonical: false } },
  };
  expect(GitToolsLfsDetailsSchema.parse(page([noncanonical])).rows[0].content).toBe("hydrated");
  for (const change of [
    { tool: { status: "available", version: "3.6" } },
    { tool: { status: "unprobed", version: "3.6" } },
    { network: "available" },
    { attributeScope: "global" },
    { endpoint: "private" },
  ])
    expect(validateWSOutboundMessage(wire({ ...page(), ...change })).success).toBe(false);
});

test("hydration refuses missing index provenance, partial hashes, mismatched bytes and unsupported extensions", () => {
  const valid = row();
  const changes = [
    { attributes: { working: lfs, index: other } },
    ...["absent", "conflicted"].map((kind) => ({ index: { kind } })),
    { index: { kind: "non-regular", oid: object, mode: "160000" } },
    { index: { ...valid.index, pointer: { kind: "not-pointer" } } },
    {
      index: {
        ...valid.index,
        pointer: { ...pointer(), extensions: [{ key: "ext-0-test", oid: hash }] },
      },
    },
    { working: { ...valid.working, byteLength: "5" } },
    { working: { ...valid.working, completeSha256: "c".repeat(64) } },
    { working: { ...valid.working, hashStatus: "bounded", completeSha256: null } },
    { working: { kind: "non-regular" } },
  ];
  for (const change of changes) {
    const value = page([{ ...valid, ...change }]);
    expect(GitToolsLfsDetailsSchema.safeParse(value).success).toBe(false);
    expect(validateWSOutboundMessage(wire(value)).success).toBe(false);
  }
});

test("empty hydration requires actual empty index and complete empty working hash", () => {
  const empty = {
    ...row(),
    index: { ...row().index, byteLength: "0", pointer: { kind: "empty" } },
    working: {
      ...row().working,
      byteLength: "0",
      pointer: { kind: "empty" },
      completeSha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    },
  };
  expect(GitToolsLfsDetailsSchema.parse(page([empty])).rows[0].content).toBe("hydrated");
  for (const working of [
    { ...empty.working, completeSha256: hash },
    { ...empty.working, hashStatus: "bounded", completeSha256: null },
    { ...empty.working, byteLength: "1" },
  ])
    expect(GitToolsLfsDetailsSchema.safeParse(page([{ ...empty, working }])).success).toBe(false);
});

test("pointer, pointer-like, missing and modified states require their reported facts", () => {
  const stored = {
    ...row(),
    working: { ...row().working, byteLength: "126", pointer: pointer() },
    content: "pointer",
  };
  const missing = { ...row(), working: { kind: "absent" }, content: "missing" };
  const modified = {
    ...row(),
    working: { ...row().working, completeSha256: "d".repeat(64) },
    content: "modified",
  };
  const like = { ...stored, attributes: { working: lfs, index: other }, content: "pointer-like" };
  for (const value of [stored, missing, modified, like])
    expect(GitToolsLfsDetailsSchema.parse(page([value])).rows[0].content).toBe(value.content);
  for (const value of [
    { ...stored, working: { ...stored.working, pointer: { ...pointer(), oid: "d".repeat(64) } } },
    { ...missing, working: row().working },
    { ...row(), content: "modified" },
    { ...like, content: "ordinary" },
    { ...row(), content: "pointer-like" },
  ])
    expect(GitToolsLfsDetailsSchema.safeParse(page([value])).success).toBe(false);
});

test("complete zero-byte hashes remain empty SHA256 even when the index stores an ordinary size-zero pointer", () => {
  const emptyHash = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
  const zero = {
    ...row(),
    index: {
      ...row().index,
      pointer: { ...pointer(), size: "0", oid: emptyHash, canonical: false },
    },
    working: {
      ...row().working,
      byteLength: "0",
      completeSha256: emptyHash,
      pointer: { kind: "empty" },
    },
  };
  expect(GitToolsLfsDetailsSchema.parse(page([zero])).rows[0].content).toBe("hydrated");
  expect(validateWSOutboundMessage(wire(page([zero]))).success).toBe(true);
  const impossible = {
    ...zero,
    index: { ...zero.index, pointer: { ...zero.index.pointer, oid: hash } },
    working: { ...zero.working, completeSha256: hash },
  };
  for (const changed of [
    impossible,
    { ...zero, working: { ...zero.working, pointer: { kind: "not-pointer" } } },
  ]) {
    expect(GitToolsLfsDetailsSchema.safeParse(page([changed])).success).toBe(false);
    expect(validateWSOutboundMessage(wire(page([changed]))).success).toBe(false);
  }
});

test("pointer decimal sizes, extension priorities and exact object identities stay bounded without rounding", () => {
  expect(
    GitToolsLfsPointerSchema.parse({ ...pointer(), size: "9223372036854775807", canonical: false }),
  ).toMatchObject({ size: "9223372036854775807" });
  for (const change of [
    { size: "9223372036854775808" },
    { size: "01" },
    { size: "-1" },
    { size: 4 },
    { size: "1e2" },
    { oid: hash.toUpperCase() },
    { oid: object },
    {
      extensions: [
        { key: "ext-0-one", oid: hash },
        { key: "ext-0-two", oid: hash },
      ],
    },
    { extensions: [{ key: "ext-10-two", oid: hash }] },
  ])
    expect(GitToolsLfsPointerSchema.safeParse({ ...pointer(), ...change }).success).toBe(false);
  for (const index of [
    { ...row().index, oid: "b".repeat(41) },
    { ...row().index, mode: "120000" },
    { ...row().index, byteLength: "1024" },
    { ...row().index, byteLength: "0" },
  ])
    expect(GitToolsLfsDetailsSchema.safeParse(page([{ ...row(), index }])).success).toBe(false);
});

test("complete hashes enforce file and request limits while bounded observations remain unverified", () => {
  const large = {
    ...row(),
    content: "unverified",
    working: { ...row().working, byteLength: String(32 * 1024 * 1024) },
  };
  expect(
    GitToolsLfsDetailsSchema.parse(page([large, { ...large, path: "second" }])).rows,
  ).toHaveLength(2);
  expect(
    GitToolsLfsDetailsSchema.safeParse(
      page([large, { ...large, path: "second" }, { ...row(), path: "third" }]),
    ).success,
  ).toBe(false);
  expect(
    GitToolsLfsDetailsSchema.safeParse(
      page([{ ...large, working: { ...large.working, byteLength: String(32 * 1024 * 1024 + 1) } }]),
    ).success,
  ).toBe(false);
  const bounded = {
    ...large,
    working: {
      ...large.working,
      hashStatus: "bounded",
      completeSha256: null,
      pointer: { kind: "unverified-pointer", reason: "oversized" },
    },
  };
  expect(GitToolsLfsDetailsSchema.parse(page([bounded])).rows[0].content).toBe("unverified");
  expect(
    GitToolsLfsDetailsSchema.safeParse(
      page([{ ...bounded, working: { ...bounded.working, completeSha256: hash } }]),
    ).success,
  ).toBe(false);
});

test("discriminated unavailable facts, reported attribute tokens and private data cannot invent observations", () => {
  for (const kind of ["absent", "conflicted"])
    expect(
      GitToolsLfsDetailsSchema.parse(page([{ ...row(), index: { kind }, content: "unverified" }]))
        .rows,
    ).toHaveLength(1);
  for (const value of [
    { ...row(), attributes: { working: { attribute: "other", reported: "lfs" }, index: lfs } },
    { ...row(), attributes: { working: other, index: { attribute: "lfs", reported: "set" } } },
    { ...row(), working: { kind: "absent", completeSha256: hash }, content: "missing" },
    { ...row(), content: "unverified", index: { kind: "conflicted", oid: object } },
    { ...row(), raw: "private content" },
    { ...row(), path: "../outside" },
  ])
    expect(GitToolsLfsDetailsSchema.safeParse(page([value])).success).toBe(false);
});

test("LFS requests and pages retain exact unique bounded paths without caller refs or process options", () => {
  expect(
    GitToolsQuerySchema.parse({ kind: "lfsDetails", paths: ["caf\u00e9", "Cafe\u0301"] }),
  ).toEqual({ kind: "lfsDetails", paths: ["caf\u00e9", "Cafe\u0301"] });
  for (const paths of [[], ["a", "a"], ["../a"], Array.from({ length: 101 }, (_, i) => String(i))])
    expect(GitToolsQuerySchema.safeParse({ kind: "lfsDetails", paths }).success).toBe(false);
  expect(
    GitToolsQuerySchema.safeParse({ kind: "lfsDetails", paths: ["a"], ref: "HEAD" }).success,
  ).toBe(false);
  expect(GitToolsLfsDetailsSchema.safeParse(page([row(), row()])).success).toBe(false);
  expect(GitToolsLfsDetailsSchema.safeParse(page([])).success).toBe(false);
});
