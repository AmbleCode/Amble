import { describe, expect, it, vi } from "vitest";
import type { ArtifactsPorts } from "./client";
import { keepFile } from "./kept-file";

function ports(request: ArtifactsPorts["request"]): ArtifactsPorts {
  return { supports: () => true, request, newRequestId: () => "artifacts_1" };
}

const base = { fileName: "notes.zip", mimeType: "application/zip" };

describe("keeping a file", () => {
  it("uploads bytes first, then keeps that upload with the trimmed note", async () => {
    const request = vi.fn().mockResolvedValue({ kind: "kept", files: [] });
    const upload = vi.fn().mockResolvedValue({ file: { path: "/up/notes.zip" }, error: null });

    await expect(
      keepFile({
        ...base,
        ports: ports(request),
        upload,
        load: async () => ({ bytes: new Uint8Array([1]) }),
        note: "  why  ",
      }),
    ).resolves.toEqual({ ok: true });
    expect(request.mock.calls[0]![0].action).toEqual({
      op: "kept.add",
      uploadPath: "/up/notes.zip",
      ...base,
      note: "why",
    });
  });

  it("uploads nothing for a file already there and says why keeping failed", async () => {
    const request = vi
      .fn()
      .mockResolvedValue({ kind: "error", code: "ARTIFACTS_NOT_FOUND", message: "Gone." });
    const upload = vi.fn();

    await expect(
      keepFile({
        ...base,
        ports: ports(request),
        upload,
        load: async () => ({ uploadPath: "/up/a" }),
        note: "",
      }),
    ).resolves.toEqual({ ok: false, code: "ARTIFACTS_NOT_FOUND", message: "Gone." });
    expect(upload).not.toHaveBeenCalled();
  });
});
