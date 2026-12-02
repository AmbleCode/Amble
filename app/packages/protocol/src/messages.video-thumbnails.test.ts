import { expect, test } from "vitest";
import { FileDownloadTokenRequestSchema, FileDownloadTokenResponseSchema } from "./messages.js";
const request = {
  type: "file_download_token_request",
  cwd: "/repo",
  path: "video.mp4",
  requestId: "r",
};
const response = {
  type: "file_download_token_response",
  payload: {
    cwd: "/repo",
    path: "video.mp4",
    requestId: "r",
    token: "legacy-token",
    fileName: "video.mp4",
    mimeType: "video/mp4",
    size: 100,
    error: null,
  },
};
test("ordinary old-peer download requests and responses retain their exact shape", () => {
  expect(FileDownloadTokenRequestSchema.parse(request)).toEqual(request);
  expect(FileDownloadTokenResponseSchema.parse(response)).toEqual(response);
});
test("thumbnail opt-in is additive and bounded", () => {
  expect(FileDownloadTokenRequestSchema.parse({ ...request, thumbnail: true }).thumbnail).toBe(
    true,
  );
  const current = {
    ...response,
    payload: { ...response.payload, token: null, thumbnail: "data:image/png;base64,AAAA" },
  };
  expect(FileDownloadTokenResponseSchema.parse(current)).toEqual(current);
  for (const thumbnail of [
    "file:///etc/passwd",
    "data:image/svg+xml;base64,AAAA",
    "data:image/png;base64," + "A".repeat(180_000),
  ])
    expect(
      FileDownloadTokenResponseSchema.safeParse({
        ...current,
        payload: { ...current.payload, thumbnail },
      }).success,
    ).toBe(false);
});
