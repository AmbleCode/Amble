import { afterEach, describe, expect, test, vi } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import * as fsPromises from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  assertParakeetEncoderComplete,
  assertParakeetModelAdmission,
  parakeetFiles,
  verifyParakeetModelAdmission,
  verifyParakeetV2ArchiveIdentity,
} from "./parakeet-model-admission.js";

vi.mock("node:fs/promises", async (original) => {
  const actual = await original<typeof import("node:fs/promises")>();
  return { ...actual, lstat: vi.fn(actual.lstat), open: vi.fn(actual.open) };
});
const roots: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(fsPromises.open).mockClear();
  vi.mocked(fsPromises.lstat).mockClear();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), "amble-parakeet-admission-"));
  roots.push(root);
  const files = parakeetFiles(root);
  for (const file of [files.encoder, files.decoder, files.joiner])
    writeFileSync(file, Buffer.from([0x3a, 1, 0]));
  writeFileSync(files.tokens, "token 0\n<blk> 1\n");
  return { root, files };
}
describe("Parakeet model admission before native execution", () => {
  test.each([
    ["truncated length-delimited graph", [0x3a, 10, 0]],
    ["truncated fixed64", [0x09, 0]],
    ["truncated fixed32", [0x0d, 0]],
    ["invalid field zero", [0, 0]],
    ["overflowing varint", [0x08, 255, 255, 255, 255, 255, 255, 255, 255, 255, 2]],
    ["unterminated varint", [0x3a, 128]],
    ["missing graph", [0x08, 8]],
    ["duplicate graph", [0x3a, 1, 0, 0x3a, 1, 0]],
    ["empty graph", [0x3a, 0]],
  ])("denies %s and preserves bytes", (_label, bytes) => {
    const { files } = fixture();
    const input = Buffer.from(bytes as number[]);
    writeFileSync(files.encoder, input);
    expect(() => assertParakeetEncoderComplete(files.encoder, "parakeet-tdt-0.6b-v2-int8")).toThrow(
      "LOCAL_STT_MODEL_INVALID: parakeet-tdt-0.6b-v2-int8",
    );
    expect(readFileSync(files.encoder)).toEqual(input);
  });
  test("valid legacy/custom and v3 structural records remain admitted", async () => {
    const { files } = fixture();
    expect(() => assertParakeetModelAdmission(files)).not.toThrow();
    await expect(
      verifyParakeetModelAdmission(files, "parakeet-tdt-0.6b-v3-int8"),
    ).resolves.toBeUndefined();
  });
  test("directory selected member is denied", () => {
    const { files } = fixture();
    rmSync(files.decoder);
    mkdirSync(files.decoder);
    expect(() => assertParakeetModelAdmission(files)).toThrow("LOCAL_STT_MODEL_INVALID");
  });
  test("empty selected member is denied", () => {
    const { files } = fixture();
    writeFileSync(files.joiner, "");
    expect(() => assertParakeetModelAdmission(files)).toThrow("LOCAL_STT_MODEL_INVALID");
  });
  test("complete tiny model cannot impersonate canonical v2 identity", async () => {
    const { files } = fixture();
    await expect(verifyParakeetModelAdmission(files, "parakeet-tdt-0.6b-v2-int8")).rejects.toThrow(
      "canonical identity mismatch",
    );
  });
  test("corrupt retained archive is denied without deletion", async () => {
    const { root } = fixture();
    const archive = path.join(root, "cached.tar.bz2");
    writeFileSync(archive, "corrupt");
    await expect(verifyParakeetV2ArchiveIdentity(archive)).rejects.toThrow(
      "LOCAL_STT_MODEL_INVALID",
    );
    expect(readFileSync(archive, "utf8")).toBe("corrupt");
  });
  test("public error has model ID/reason and no private absolute path", async () => {
    const { files, root } = fixture();
    writeFileSync(files.encoder, "x");
    let message = "";
    try {
      await verifyParakeetModelAdmission(files, "parakeet-tdt-0.6b-v2-int8");
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("LOCAL_STT_MODEL_INVALID: parakeet-tdt-0.6b-v2-int8");
    expect(message).not.toContain(root);
  });
  test("cancellation during integrity read closes the actually opened fake handle once", async () => {
    const { files } = fixture();
    const abort = new AbortController();
    let reads = 0;
    const info = {
      isFile: () => true,
      isSymbolicLink: () => false,
      size: 652282309,
      dev: 1,
      ino: 2,
      mtimeMs: 1,
      ctimeMs: 1,
    };
    const close = vi.fn(async () => undefined);
    const read = vi.fn(async () => {
      reads++;
      abort.abort();
      return { bytesRead: 1 };
    });
    vi.mocked(fsPromises.lstat).mockResolvedValueOnce(
      info as unknown as Awaited<ReturnType<typeof fsPromises.lstat>>,
    );
    vi.mocked(fsPromises.open).mockResolvedValueOnce({
      stat: async () => info,
      read,
      close,
    } as unknown as Awaited<ReturnType<typeof fsPromises.open>>);
    await expect(
      verifyParakeetModelAdmission(files, "parakeet-tdt-0.6b-v2-int8", abort.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(reads).toBe(1);
    expect(close).toHaveBeenCalledTimes(1);
  });
  test("pre-aborted integrity never opens a handle", async () => {
    const { files } = fixture();
    const abort = new AbortController();
    abort.abort();
    const open = vi.mocked(fsPromises.open);
    open.mockClear();
    await expect(
      verifyParakeetModelAdmission(files, "parakeet-tdt-0.6b-v2-int8", abort.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(open).not.toHaveBeenCalled();
  });
  test("read failure still closes the allocated integrity handle", async () => {
    const { files } = fixture();
    const info = {
      isFile: () => true,
      isSymbolicLink: () => false,
      size: 652282309,
      dev: 1,
      ino: 2,
      mtimeMs: 1,
      ctimeMs: 1,
    };
    const close = vi.fn(async () => undefined);
    const read = vi.fn(async () => {
      throw new Error("private internal read failure");
    });
    vi.mocked(fsPromises.lstat).mockResolvedValueOnce(
      info as unknown as Awaited<ReturnType<typeof fsPromises.lstat>>,
    );
    vi.mocked(fsPromises.open).mockResolvedValueOnce({
      stat: async () => info,
      read,
      close,
    } as unknown as Awaited<ReturnType<typeof fsPromises.open>>);
    await expect(verifyParakeetModelAdmission(files, "parakeet-tdt-0.6b-v2-int8")).rejects.toThrow(
      "LOCAL_STT_MODEL_INVALID",
    );
    expect(read).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });
  test("abort remains primary while close failure is observable", async () => {
    const { files } = fixture();
    const abort = new AbortController();
    const info = {
      isFile: () => true,
      isSymbolicLink: () => false,
      size: 652282309,
      dev: 1,
      ino: 2,
      mtimeMs: 1,
      ctimeMs: 1,
    };
    const close = vi.fn(async () => {
      throw new Error("private close failure");
    });
    vi.mocked(fsPromises.lstat).mockResolvedValueOnce(
      info as unknown as Awaited<ReturnType<typeof fsPromises.lstat>>,
    );
    vi.mocked(fsPromises.open).mockResolvedValueOnce({
      stat: async () => info,
      read: async () => {
        abort.abort();
        return { bytesRead: 1 };
      },
      close,
    } as unknown as Awaited<ReturnType<typeof fsPromises.open>>);
    await expect(
      verifyParakeetModelAdmission(files, "parakeet-tdt-0.6b-v2-int8", abort.signal),
    ).rejects.toMatchObject({ name: "AbortError", integrityCleanupFailed: true });
    expect(close).toHaveBeenCalledTimes(1);
  });
});

test.each(["model", "archive"] as const)(
  "abort racing lstat/open/read stays private (%s)",
  async (kind) => {
    for (const phase of ["lstat", "open", "read"] as const) {
      const { files, root } = fixture();
      const abort = new AbortController(),
        privatePath = "C:\\private\\credentials\\retained-model.onnx";
      const info = {
        isFile: () => true,
        isSymbolicLink: () => false,
        size: kind === "model" ? 652282309 : 482440461,
        dev: 1,
        ino: 2,
        mtimeMs: 1,
        ctimeMs: 1,
      };
      const fail = async (): Promise<never> => {
        abort.abort(new Error(privatePath));
        throw new Error("EIO: read " + privatePath);
      };
      const close = vi.fn(async () => undefined);
      vi.mocked(fsPromises.open).mockClear();
      if (phase === "lstat") vi.mocked(fsPromises.lstat).mockImplementationOnce(fail);
      else {
        vi.mocked(fsPromises.lstat).mockResolvedValueOnce(
          info as unknown as Awaited<ReturnType<typeof fsPromises.lstat>>,
        );
        if (phase === "open") vi.mocked(fsPromises.open).mockImplementationOnce(fail);
        else
          vi.mocked(fsPromises.open).mockResolvedValueOnce({
            stat: async () => info,
            read: fail,
            close,
          } as unknown as Awaited<ReturnType<typeof fsPromises.open>>);
      }
      const work =
        kind === "model"
          ? verifyParakeetModelAdmission(files, "parakeet-tdt-0.6b-v2-int8", abort.signal)
          : verifyParakeetV2ArchiveIdentity(path.join(root, "archive"), abort.signal);
      const error = await work.catch((caught: unknown) => caught);
      expect(error).toMatchObject({
        name: "AbortError",
        message: "Local speech model admission cancelled.",
      });
      expect((error as Error).message).not.toContain(privatePath);
      expect(close).toHaveBeenCalledTimes(phase === "read" ? 1 : 0);
      expect(fsPromises.open).toHaveBeenCalledTimes(phase === "lstat" ? 0 : 1);
    }
  },
);

test("cancellation after structural fulfillment is still cancellation", async () => {
  const { files } = fixture(),
    abort = new AbortController();
  const work = verifyParakeetModelAdmission(files, "parakeet-tdt-0.6b-v3-int8", abort.signal);
  abort.abort(new Error("C:\\private\\late-abort"));
  await expect(work).rejects.toMatchObject({
    name: "AbortError",
    message: "Local speech model admission cancelled.",
  });
});

test("read and close failures preserve primary safe denial plus cleanup accounting", async () => {
  const { files } = fixture();
  const info = {
    isFile: () => true,
    isSymbolicLink: () => false,
    size: 652282309,
    dev: 1,
    ino: 2,
    mtimeMs: 1,
    ctimeMs: 1,
  };
  const close = vi.fn(async () => {
    throw new Error("C:\\private\\close");
  });
  vi.mocked(fsPromises.lstat).mockResolvedValueOnce(
    info as unknown as Awaited<ReturnType<typeof fsPromises.lstat>>,
  );
  vi.mocked(fsPromises.open).mockResolvedValueOnce({
    stat: async () => info,
    read: async () => {
      throw new Error("C:\\private\\read");
    },
    close,
  } as unknown as Awaited<ReturnType<typeof fsPromises.open>>);
  const error = await verifyParakeetModelAdmission(files, "parakeet-tdt-0.6b-v2-int8").catch(
    (caught: unknown) => caught,
  );
  expect(error).toMatchObject({ code: "LOCAL_STT_MODEL_INVALID", integrityCleanupFailed: true });
  expect((error as Error).message).not.toContain("C:\\private");
  expect(close).toHaveBeenCalledTimes(1);
});

test("primitive cancellation reason retains failed-close accounting without private text", async () => {
  const { files } = fixture(),
    abort = new AbortController();
  const info = {
    isFile: () => true,
    isSymbolicLink: () => false,
    size: 652282309,
    dev: 1,
    ino: 2,
    mtimeMs: 1,
    ctimeMs: 1,
  };
  const close = vi.fn(async () => {
    throw new Error("C:\\private\\close");
  });
  vi.mocked(fsPromises.lstat).mockResolvedValueOnce(
    info as unknown as Awaited<ReturnType<typeof fsPromises.lstat>>,
  );
  vi.mocked(fsPromises.open).mockResolvedValueOnce({
    stat: async () => info,
    read: async () => {
      abort.abort("C:\\private\\abort");
      return { bytesRead: 1 };
    },
    close,
  } as unknown as Awaited<ReturnType<typeof fsPromises.open>>);
  const error = await verifyParakeetModelAdmission(
    files,
    "parakeet-tdt-0.6b-v2-int8",
    abort.signal,
  ).catch((caught: unknown) => caught);
  expect(error).toMatchObject({ name: "AbortError", integrityCleanupFailed: true });
  expect((error as Error).message).not.toContain("C:\\private");
  expect(close).toHaveBeenCalledTimes(1);
});
