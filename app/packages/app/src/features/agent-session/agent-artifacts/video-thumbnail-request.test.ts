import { expect, test, vi } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { requestVideoThumbnail } from "./video-thumbnail-request";
import type { DownloadableArtifact } from "./download";

const artifact: DownloadableArtifact = {
  kind: "generated",
  id: "clip",
  label: "clip.mp4",
  path: "clip.mp4",
  cwd: "/repo",
  tier: "deliverable",
  mimeType: "video/mp4",
};
const payload = {
  cwd: "/repo",
  path: "clip.mp4",
  requestId: "r",
  token: null,
  fileName: "clip.mp4",
  mimeType: "video/mp4",
  size: 100,
  error: null,
  thumbnail: "data:image/png;base64,AAAA",
};
function client() {
  return {
    requestVideoThumbnail: vi
      .fn<DaemonClient["requestVideoThumbnail"]>()
      .mockResolvedValue(payload),
  };
}

test("workspace and upload thumbnails keep their original authority, including on relay", async () => {
  const c = client();
  await expect(requestVideoThumbnail(c, artifact, new AbortController().signal)).resolves.toBe(
    payload.thumbnail,
  );
  expect(c.requestVideoThumbnail).toHaveBeenLastCalledWith({ cwd: "/repo", path: "clip.mp4" });
  await requestVideoThumbnail(
    c,
    { ...artifact, kind: "file", path: "/home/uploads/clip.mp4" },
    new AbortController().signal,
  );
  expect(c.requestVideoThumbnail).toHaveBeenLastCalledWith({
    cwd: "",
    path: "",
    uploadPath: "/home/uploads/clip.mp4",
  });
});

test("retired queued cards never request bytes and a refusal never falls back between authorities", async () => {
  const c = client();
  let release!: (value: typeof payload) => void;
  c.requestVideoThumbnail.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const first = requestVideoThumbnail(c, artifact, new AbortController().signal);
  await vi.waitFor(() => expect(c.requestVideoThumbnail).toHaveBeenCalledTimes(1));
  const controller = new AbortController();
  const queued = requestVideoThumbnail(c, artifact, controller.signal);
  const denial = expect(queued).rejects.toThrow();
  controller.abort();
  release(payload);
  await Promise.all([first, denial]);
  expect(c.requestVideoThumbnail).toHaveBeenCalledTimes(1);
  c.requestVideoThumbnail.mockResolvedValueOnce({
    ...payload,
    error: "DOWNLOAD_DENIED",
    thumbnail: null,
  });
  await expect(requestVideoThumbnail(c, artifact, new AbortController().signal)).rejects.toThrow(
    "DOWNLOAD_DENIED",
  );
  expect(c.requestVideoThumbnail).toHaveBeenCalledTimes(2);
});
