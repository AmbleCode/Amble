import { expect, test } from "vitest";
import {
  DOWNLOAD_CHUNK_BYTES,
  FileDownloadRequestSchema,
  FileDownloadResultSchema,
} from "./file-download.js";

test("download RPC bounds identifiers, offsets and chunks", () => {
  for (const command of [
    { action: "open", token: "x".repeat(129) },
    { action: "read", transferId: "id", offset: -1 },
    { action: "read", transferId: "id", offset: Number.MAX_SAFE_INTEGER + 1 },
  ])
    expect(
      FileDownloadRequestSchema.safeParse({
        type: "file.download.request",
        requestId: "id",
        command,
      }).success,
    ).toBe(false);
  expect(
    FileDownloadResultSchema.safeParse({
      status: "chunk",
      transferId: "id",
      offset: 0,
      data: "x".repeat((DOWNLOAD_CHUNK_BYTES * 4) / 3 + 1),
    }).success,
  ).toBe(false);
});
