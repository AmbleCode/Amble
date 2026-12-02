import { afterEach, expect, test, vi } from "vitest";
import {
  decodeFileTransferFrame,
  FileTransferOpcode,
} from "@getpaseo/protocol/binary-frames/index";
import { FILE_UPLOAD_CHUNK_BYTES, MAX_FILE_UPLOAD_BYTES } from "@getpaseo/protocol/file-upload";
import { sendFileUpload, validateUploadSize } from "./index.js";
afterEach(() => vi.useRealTimers());

test("streams a file larger than the former 50 MiB cap with bounded reads and awaited sends", async () => {
  vi.useFakeTimers();
  const size = 51 * 1024 * 1024 + 3;
  let offset = 0;
  let sending = false;
  let finish!: (value: { requestId: string; file: null; error: null }) => void;
  const response = new Promise<{ requestId: string; file: null; error: null }>((resolve) => {
    finish = resolve;
  });
  const upload = sendFileUpload({
    source: {
      size,
      read: async (position, length) => {
        expect(sending).toBe(false);
        expect(position).toBe(offset);
        expect(length).toBeLessThanOrEqual(FILE_UPLOAD_CHUNK_BYTES);
        offset += length;
        return new Uint8Array(length);
      },
    },
    fileName: "video.mov",
    mimeType: "video/quicktime",
    requestId: "upload",
    modifiedAt: "now",
    response,
    assertCurrent() {},
    send: async (bytes) => {
      const frame = decodeFileTransferFrame(bytes)!;
      sending = true;
      await Promise.resolve();
      sending = false;
      if (frame.opcode === FileTransferOpcode.FileBegin) expect(frame.metadata.size).toBe(size);
      if (frame.opcode === FileTransferOpcode.FileEnd)
        finish({ requestId: "upload", file: null, error: null });
    },
  });
  await vi.runAllTimersAsync();
  const result = await upload;
  expect(offset).toBe(size);
  expect(result.error).toBeNull();
});

test("accepts exactly 1 GiB and rejects larger/invalid declared sizes without allocating them", () => {
  expect(() => validateUploadSize(MAX_FILE_UPLOAD_BYTES)).not.toThrow();
  for (const size of [MAX_FILE_UPLOAD_BYTES + 1, -1, Infinity, NaN, 0.5])
    expect(() => validateUploadSize(size)).toThrow("FILE_UPLOAD_TOO_LARGE");
});

test("early host quota denial stops reads and sends", async () => {
  let reads = 0;
  const frames: number[] = [];
  const response = Promise.resolve({
    requestId: "upload",
    file: null,
    error: "Relay allowance exhausted",
  });
  const result = await sendFileUpload({
    source: {
      size: MAX_FILE_UPLOAD_BYTES,
      read: async () => {
        reads++;
        return new Uint8Array();
      },
    },
    fileName: "big.mp4",
    mimeType: "video/mp4",
    requestId: "upload",
    modifiedAt: "now",
    response,
    assertCurrent() {},
    send: async (bytes) => {
      frames.push(bytes[0]);
    },
  });
  expect(result.error).toContain("allowance");
  expect(reads).toBe(0);
  expect(frames).toEqual([FileTransferOpcode.FileBegin]);
});

test("a changed source never emits an end frame", async () => {
  const frames: number[] = [];
  await expect(
    sendFileUpload({
      source: { size: 3, read: async () => new Uint8Array(2) },
      fileName: "file",
      mimeType: "video/mp4",
      requestId: "upload",
      modifiedAt: "now",
      response: new Promise(() => {}),
      assertCurrent() {},
      send: async (bytes) => {
        frames.push(bytes[0]);
      },
    }),
  ).rejects.toThrow("FILE_UPLOAD_CHANGED");
  expect(frames).toEqual([FileTransferOpcode.FileBegin]);
});
