import { expect, it, vi } from "vitest";
import { createAgentDownloadOwner, type AgentDownloadState } from "./download";
import { createAgentDownloadReceipts } from "./receipts";

function memoryReceipts() {
  let raw: string | null = null;
  let pending: Promise<unknown> = Promise.resolve();
  return createAgentDownloadReceipts({
    read: async () => raw,
    write: async (value) => {
      raw = value;
    },
    locked: (operation) => {
      const result = pending.then(operation, operation);
      pending = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    },
  });
}

function fixture() {
  let active = true;
  const states = new Map<string, AgentDownloadState>();
  const start = vi.fn(() => {
    const id = `download-${states.size}`;
    states.set(id, { id, status: "downloading", savedOnReceivingDevice: false });
    return id;
  });
  const owner = createAgentDownloadOwner({
    current: () => active,
    start,
    read: (id) => states.get(id) ?? null,
    receipts: memoryReceipts(),
  });
  return {
    owner,
    states,
    start,
    revoke: () => {
      active = false;
    },
  };
}

it("dispatches through the receiving owner once and reports its actual outcome", async () => {
  const { owner, start, states } = fixture();
  const request = { requestId: "one", path: "results\\report.pdf" };
  expect(await owner.request(request)).toEqual({
    requestId: "one",
    status: "requested",
    downloadId: "download-0",
  });
  expect(start).toHaveBeenCalledWith({ path: "results/report.pdf", fileName: "report.pdf" });
  expect(await owner.request({ ...request, path: "results/report.pdf" })).toEqual({
    requestId: "one",
    status: "in-progress",
    downloadId: "download-0",
  });
  states.set("download-0", { id: "download-0", status: "complete", savedOnReceivingDevice: false });
  expect((await owner.request(request)).status).toBe("handed-off");
  states.set("download-0", { id: "download-0", status: "complete", savedOnReceivingDevice: true });
  expect((await owner.request(request)).status).toBe("complete");
  expect(start).toHaveBeenCalledTimes(1);
});

it("rejects traversal, absolute paths, URLs, ADS, empty segments and control bytes before dispatch", async () => {
  const { owner, start } = fixture();
  for (const path of [
    "../../a",
    "x/../a",
    "/a",
    "\\a",
    "C:/a",
    "file:///a",
    "https://a/b",
    "a:stream",
    "a//b",
    "a/./b",
    "",
    "a\u0000b",
  ])
    expect(await owner.request({ requestId: "invalid", path })).toMatchObject({
      status: "failed",
      code: "workflow_download_invalid_path",
    });
  expect(start).not.toHaveBeenCalled();
});

it("binds a request id to its original exact path", async () => {
  const { owner, start } = fixture();
  await owner.request({ requestId: "one", path: "a.txt" });
  expect(await owner.request({ requestId: "one", path: "b.txt" })).toMatchObject({
    status: "failed",
    code: "workflow_download_invalid_path",
  });
  expect(start).toHaveBeenCalledTimes(1);
});

it("never replays a lost or thrown dispatch result", async () => {
  const start = vi.fn(() => {
    throw new Error("private host path and token");
  });
  const owner = createAgentDownloadOwner({
    current: () => true,
    start,
    read: () => null,
    receipts: memoryReceipts(),
  });
  const request = { requestId: "one", path: "report.txt" };
  for (let attempt = 0; attempt < 2; attempt++)
    expect(await owner.request(request)).toEqual({
      requestId: "one",
      status: "unknown",
      code: "workflow_download_unknown",
    });
  expect(start).toHaveBeenCalledTimes(1);
});

it("retains cancelled and failed results without requesting another transfer", async () => {
  for (const status of ["cancelled", "error"] as const) {
    const { owner, start, states } = fixture();
    const request = { requestId: "one", path: "report.txt" };
    await owner.request(request);
    states.set("download-0", { id: "download-0", status, savedOnReceivingDevice: false });
    expect((await owner.request(request)).status).toBe(status === "error" ? "failed" : "cancelled");
    expect(start).toHaveBeenCalledTimes(1);
  }
});

it("refuses revoked/disposed owners and marks a post-dispatch revocation unknown", async () => {
  const state = fixture();
  state.revoke();
  expect(await state.owner.request({ requestId: "one", path: "report.txt" })).toMatchObject({
    code: "workflow_download_unavailable",
  });
  expect(state.start).not.toHaveBeenCalled();
  const other = fixture();
  other.owner.dispose();
  expect(await other.owner.request({ requestId: "one", path: "report.txt" })).toMatchObject({
    code: "workflow_download_unavailable",
  });
  expect(other.start).not.toHaveBeenCalled();
  let active = true;
  const owner = createAgentDownloadOwner({
    current: () => active,
    start: () => {
      active = false;
      return "opaque";
    },
    read: () => null,
    receipts: memoryReceipts(),
  });
  expect(await owner.request({ requestId: "one", path: "report.txt" })).toEqual({
    requestId: "one",
    status: "unknown",
    code: "workflow_download_stale",
  });
});

it("keeps dismissed/lost receipts unknown and bounds admission without eviction", async () => {
  const { owner, start, states } = fixture();
  for (let id = 0; id < 64; id++) await owner.request({ requestId: String(id), path: `${id}.txt` });
  expect(await owner.request({ requestId: "overflow", path: "extra.txt" })).toMatchObject({
    code: "workflow_download_unavailable",
  });
  states.clear();
  expect(await owner.request({ requestId: "0", path: "0.txt" })).toMatchObject({
    status: "unknown",
    code: "workflow_download_unknown",
  });
  expect(start).toHaveBeenCalledTimes(64);
});
