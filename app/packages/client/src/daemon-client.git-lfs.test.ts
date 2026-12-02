import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";

const hash = "a".repeat(64);
const row = (path = "asset.bin") => ({
  path,
  attributes: {
    working: { attribute: "other", reported: "unset" },
    index: { attribute: "lfs", reported: "lfs" },
  },
  index: {
    kind: "blob",
    oid: "b".repeat(40),
    mode: "100644",
    byteLength: "126",
    pointer: { kind: "pointer", oid: hash, size: "4", canonical: false, extensions: [] },
  },
  working: {
    kind: "file",
    byteLength: "4",
    completeSha256: hash,
    hashStatus: "complete",
    pointer: { kind: "not-pointer" },
  },
  content: "hydrated",
});
const page = (rows = [row()]) => ({
  workspaceId: "w",
  rows,
  attributeScope: "repository-local",
  network: "not-contacted",
  tool: { status: "unprobed", version: null },
});
function fixture(features: Record<string, boolean> = { gitTools: true, gitToolsLfsDetails: true }) {
  const client = Object.create(DaemonClient.prototype) as DaemonClient;
  const send = vi.fn();
  Object.assign(client, {
    lastServerInfoMessage: { features },
    sendNamespacedCorrelatedSessionRequest: send,
  });
  return { client, send };
}

test("LFS read has its own optional capability and never inherits submodule or generic permission", async () => {
  const capabilities: Record<string, boolean>[] = [
    {},
    { gitTools: true },
    { gitToolsLfsDetails: true },
    { gitTools: true, gitToolsSubmodulesDetails: true },
  ];
  for (const features of capabilities) {
    const f = fixture(features);
    await expect(
      f.client.workspaceGitToolsLfsDetails("w", { paths: ["asset.bin"] }),
    ).rejects.toThrow("HOST_UPDATE_REQUIRED");
    expect(f.send).not.toHaveBeenCalled();
  }
});

test("canonical path validation precedes dispatch and exact selected order is retained", async () => {
  const f = fixture();
  for (const paths of [
    [],
    ["../private"],
    ["same", "same"],
    Array.from({ length: 101 }, (_, i) => String(i)),
  ]) {
    await expect(f.client.workspaceGitToolsLfsDetails("w", { paths })).rejects.toThrow(
      "INVALID_REQUEST",
    );
  }
  expect(f.send).not.toHaveBeenCalled();
  const paths = ["caf\u00e9", "Cafe\u0301"];
  const result = page(paths.map(row));
  f.send.mockResolvedValueOnce({ workspaceId: "w", result });
  expect(await f.client.workspaceGitToolsLfsDetails("w", { paths })).toEqual(result);
  expect(f.send).toHaveBeenCalledExactlyOnceWith({
    message: {
      type: "git.tools.read.request",
      workspaceId: "w",
      query: { kind: "lfsDetails", paths },
    },
  });
});

test("an in-flight caller draft mutation cannot change the submitted selection or reply comparison", async () => {
  const f = fixture();
  let reply: ((value: unknown) => void) | undefined;
  f.send.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        reply = resolve;
      }),
  );
  const query = { paths: ["asset.bin"] };
  const pending = f.client.workspaceGitToolsLfsDetails("w", query);
  query.paths[0] = "different";
  expect(f.send.mock.calls[0][0].message.query.paths).toEqual(["asset.bin"]);
  expect(reply).toBeDefined();
  reply?.({ workspaceId: "w", result: page() });
  expect(await pending).toEqual(page());
});

test("LFS read rejects wrong scope, missing, repeated, reordered or extra rows after exactly one send", async () => {
  const rows = [row("first"), row("second")];
  for (const response of [
    { workspaceId: "other", result: page(rows) },
    { workspaceId: "w", result: { ...page(rows), workspaceId: "other" } },
    ...[[], [rows[0]], [rows[0], rows[0]], rows.toReversed(), [...rows, row("extra")]].map(
      (selected) => ({ workspaceId: "w", result: page(selected) }),
    ),
  ]) {
    const f = fixture();
    f.send.mockResolvedValueOnce(response);
    await expect(
      f.client.workspaceGitToolsLfsDetails("w", { paths: ["first", "second"] }),
    ).rejects.toThrow("INVALID_RESPONSE");
    expect(f.send).toHaveBeenCalledOnce();
  }
});

test("the SDK refuses incoherent index hydration, partial hashes and tool or private projections", async () => {
  const original = row();
  for (const result of [
    { ...page(), tool: { status: "available", version: "3" } },
    { ...page(), network: "contacted" },
    { ...page(), rawConfig: "private" },
    ...[
      {
        ...original,
        attributes: { ...original.attributes, index: { attribute: "other", reported: "set" } },
      },
      {
        ...original,
        working: { ...original.working, hashStatus: "bounded", completeSha256: null },
      },
      { ...original, index: { kind: "conflicted" } },
      { ...original, working: { ...original.working, byteLength: "5" } },
      {
        ...original,
        index: {
          ...original.index,
          pointer: { ...original.index.pointer, extensions: [{ key: "ext-0-test", oid: hash }] },
        },
      },
    ].map((changed) => Object.assign(page(), { rows: [changed] })),
  ]) {
    const f = fixture();
    f.send.mockResolvedValueOnce({ workspaceId: "w", result });
    await expect(
      f.client.workspaceGitToolsLfsDetails("w", { paths: ["asset.bin"] }),
    ).rejects.toThrow("INVALID_RESPONSE");
    expect(f.send).toHaveBeenCalledOnce();
  }
});

test("reported bounded observations remain unverified and read failures do not trigger fallback or retry", async () => {
  const f = fixture();
  const bounded = {
    ...page(),
    rows: [
      {
        ...row(),
        content: "unverified",
        working: { ...row().working, hashStatus: "bounded", completeSha256: null },
      },
    ],
  };
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: bounded });
  expect(await f.client.workspaceGitToolsLfsDetails("w", { paths: ["asset.bin"] })).toEqual(
    bounded,
  );
  f.send.mockRejectedValueOnce(new Error("GIT_TOOLS_PATH_DENIED"));
  await expect(f.client.workspaceGitToolsLfsDetails("w", { paths: ["asset.bin"] })).rejects.toThrow(
    "PATH_DENIED",
  );
  expect(f.send).toHaveBeenCalledTimes(2);
});

test("a size-zero index pointer cannot validate an impossible complete empty-file digest", async () => {
  const emptyHash = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
  const zero = {
    ...row(),
    index: { ...row().index, pointer: { ...row().index.pointer, size: "0", oid: emptyHash } },
    working: {
      ...row().working,
      byteLength: "0",
      completeSha256: emptyHash,
      pointer: { kind: "empty" },
    },
  };
  const valid = fixture();
  valid.send.mockResolvedValueOnce({ workspaceId: "w", result: page([zero]) });
  expect(await valid.client.workspaceGitToolsLfsDetails("w", { paths: [zero.path] })).toEqual(
    page([zero]),
  );
  const invalid = fixture();
  const impossible = {
    ...zero,
    index: { ...zero.index, pointer: { ...zero.index.pointer, oid: hash } },
    working: { ...zero.working, completeSha256: hash },
  };
  invalid.send.mockResolvedValueOnce({ workspaceId: "w", result: page([impossible]) });
  await expect(
    invalid.client.workspaceGitToolsLfsDetails("w", { paths: [zero.path] }),
  ).rejects.toThrow("INVALID_RESPONSE");
  expect(valid.send).toHaveBeenCalledOnce();
  expect(invalid.send).toHaveBeenCalledOnce();
});
