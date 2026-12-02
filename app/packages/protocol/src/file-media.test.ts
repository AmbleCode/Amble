import { expect, test } from "vitest";
import { fileMediaResponse } from "./file-media.js";
import { FileDownloadCommandSchema, DOWNLOAD_CHUNK_BYTES } from "./file-download.js";

test("media range commands remain bounded and legacy download commands keep their shape", () => {
  expect(FileDownloadCommandSchema.parse({ action: "open", token: "token" })).toEqual({
    action: "open",
    token: "token",
  });
  expect(
    FileDownloadCommandSchema.parse({ action: "open", token: "token", media: true }).action,
  ).toBe("open");
  for (const length of [-1, 0.5, DOWNLOAD_CHUNK_BYTES + 1, Infinity])
    expect(
      FileDownloadCommandSchema.safeParse({ action: "read", transferId: "id", offset: 0, length })
        .success,
    ).toBe(false);
});
test.each([
  [null, 200, 0, 100, null],
  ["bytes=10-19", 206, 10, 10, "bytes 10-19/100"],
  ["bytes=90-", 206, 90, 10, "bytes 90-99/100"],
  ["bytes=90-200", 206, 90, 10, "bytes 90-99/100"],
  ["bytes=-10", 206, 90, 10, "bytes 90-99/100"],
  ["bytes=-200", 206, 0, 100, "bytes 0-99/100"],
] as const)("answers %s", (range, status, start, length, contentRange) => {
  expect(fileMediaResponse(100, range)).toEqual({ status, start, length, contentRange });
});
test.each([
  "bytes=-0",
  "bytes=100-",
  "bytes=5-3",
  "bytes=-",
  "bytes=0-1,4-5",
  "bytes=1.5-",
  "bytes=9007199254740992-",
  "bad",
])("rejects %s", (range) => {
  expect(fileMediaResponse(100, range)).toMatchObject({
    status: 416,
    length: 0,
    contentRange: "bytes */100",
  });
});
test("empty files answer no range and reject a requested range", () => {
  expect(fileMediaResponse(0, null)).toMatchObject({ status: 200, length: 0 });
  expect(fileMediaResponse(0, "bytes=0-").status).toBe(416);
});
