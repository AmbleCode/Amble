import { describe, expect, it, vi } from "vitest";
import type { ArtifactsPorts } from "./client";
import { keepPicture, KEPT_PICTURE_MAX_BYTES, parsePictureDataUrl } from "./kept-picture";

function ports(request: ArtifactsPorts["request"]): ArtifactsPorts {
  return { supports: () => true, request, newRequestId: () => "artifacts_1" };
}

describe("keeping a picture", () => {
  it("publishes a shrunk copy with the trimmed note", async () => {
    const request = vi.fn().mockResolvedValue({ kind: "published" });
    const shrink = vi.fn().mockResolvedValue({ mimeType: "image/png", data: "AAAA" });

    const outcome = await keepPicture({
      ports: ports(request),
      read: async () => ({ mimeType: "image/jpeg", data: "BBBB" }),
      shrink,
      title: "chart.jpg",
      note: "  the good one  ",
    });

    expect(outcome).toEqual({ ok: true });
    expect(shrink).toHaveBeenCalledWith(
      { mimeType: "image/jpeg", data: "BBBB" },
      KEPT_PICTURE_MAX_BYTES,
    );
    expect(request.mock.calls[0]![0].action).toEqual({
      op: "publish",
      kind: "image",
      title: "chart.jpg",
      content: "data:image/png;base64,AAAA",
      note: "the good one",
    });
  });

  it("says why nothing was kept", async () => {
    const full = { kind: "error", code: "ARTIFACTS_LIMIT", message: "Full." };
    const picture = { mimeType: "image/png", data: "AAAA" };
    const base = { read: async () => picture, shrink: async () => picture, title: "a", note: "" };

    await expect(
      keepPicture({ ...base, ports: ports(vi.fn().mockResolvedValue(full)) }),
    ).resolves.toEqual({ ok: false, code: "ARTIFACTS_LIMIT", message: "Full." });
    await expect(
      keepPicture({
        ...base,
        ports: ports(vi.fn()),
        read: async () => {
          throw new Error("gone");
        },
      }),
    ).resolves.toEqual({ ok: false, code: "ARTIFACT_KEEP_UNREADABLE" });
  });

  it("reads only picture data addresses", () => {
    expect(parsePictureDataUrl("data:image/webp;base64,AAAA")).toEqual({
      mimeType: "image/webp",
      data: "AAAA",
    });
    expect(parsePictureDataUrl("data:text/html;base64,AAAA")).toBeNull();
    expect(parsePictureDataUrl("data:image/svg+xml;base64,AAAA")).toBeNull();
  });
});
