import { expect, it, vi } from "vitest";
import { createAgentDownloadReceipts, type AgentDownloadReceiptStorage } from "./receipts";
import { createAgentDownloadOwner } from "./download";

function backing() {
  let raw: string | null = null;
  let pending: Promise<unknown> = Promise.resolve();
  const storage: AgentDownloadReceiptStorage = {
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
  };
  return {
    storage,
    setRaw: (value: string | null) => {
      raw = value;
    },
  };
}

it("does not replay a completed save whose response was lost across owner replacement", async () => {
  const { storage } = backing();
  const start = vi.fn(() => "original-download");
  const first = createAgentDownloadOwner({
    current: () => true,
    start,
    read: () => ({ id: "original-download", status: "complete", savedOnReceivingDevice: true }),
    receipts: createAgentDownloadReceipts(storage),
  });
  const request = { requestId: "stable-id", path: "results/report.pdf" };
  await first.request(request);
  expect((await first.request(request)).status).toBe("complete"); // Response is lost; owner/target is then replaced.
  first.dispose();
  const replacementStart = vi.fn(() => "duplicate-download");
  const second = createAgentDownloadOwner({
    current: () => true,
    start: replacementStart,
    read: () => null,
    receipts: createAgentDownloadReceipts(storage),
  });
  expect(await second.request(request)).toEqual({
    requestId: "stable-id",
    status: "unknown",
    code: "workflow_download_unknown",
  });
  expect(start).toHaveBeenCalledTimes(1);
  expect(replacementStart).not.toHaveBeenCalled();
});

it("writes an unknown receipt before dispatch and serializes simultaneous owners", async () => {
  const { storage } = backing();
  const events: string[] = [];
  const write = storage.write;
  storage.write = async (value) => {
    events.push("persist");
    await write(value);
  };
  const start = vi.fn(() => {
    events.push("dispatch");
    return "download";
  });
  const owner = () =>
    createAgentDownloadOwner({
      current: () => true,
      start,
      read: () => null,
      receipts: createAgentDownloadReceipts(storage),
    });
  const request = { requestId: "stable-id", path: "report.pdf" };
  await Promise.all([owner().request(request), owner().request(request)]);
  expect(events[0]).toBe("persist");
  expect(events[1]).toBe("dispatch");
  expect(start).toHaveBeenCalledTimes(1);
});

it("refuses unavailable storage and malformed history without dispatch or clearing it", async () => {
  const source = backing();
  const write = vi.spyOn(source.storage, "write");
  const start = vi.fn(() => "download");
  const owner = () =>
    createAgentDownloadOwner({
      current: () => true,
      start,
      read: () => null,
      receipts: createAgentDownloadReceipts(source.storage),
    });
  source.setRaw("broken private data");
  expect(await owner().request({ requestId: "one", path: "report.pdf" })).toMatchObject({
    code: "workflow_download_unavailable",
  });
  source.setRaw(null);
  write.mockRejectedValue(new Error("storage unavailable"));
  expect(await owner().request({ requestId: "two", path: "report.pdf" })).toMatchObject({
    code: "workflow_download_unavailable",
  });
  expect(start).not.toHaveBeenCalled();
});
