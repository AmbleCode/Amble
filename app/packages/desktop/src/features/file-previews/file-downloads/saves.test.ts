import { afterEach, expect, test, vi } from "vitest";
import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
  unlink,
  mkdir,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DownloadSaves, classifySaveError } from "./saves.js";
import { createHash } from "node:crypto";

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});
async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), "amble-save-test-"));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  const destination = path.join(root, "existing.zip");
  await writeFile(destination, "keep existing");
  const choose = vi.fn(async () => destination as string | null);
  const saves = new DownloadSaves(choose);
  cleanups.push(() => saves.close());
  const id = (await saves.prepare(1, "../../../archive.zip"))!;
  expect(choose).toHaveBeenCalledWith(1, "archive.zip");
  return { root, destination, choose, saves, id };
}
test.each(["cancel", "digest", "size", "close"])(
  "%s preserves the existing destination and removes partial files",
  async (failure) => {
    const f = await fixture();
    await f.saves.write(1, f.id, 0, new Uint8Array([1, 2, 3]));
    if (failure === "cancel") await f.saves.cancel(1, f.id);
    else if (failure === "close") await f.saves.forget(1);
    else
      await expect(
        f.saves.finish(1, f.id, failure === "size" ? 4 : 3, "0".repeat(64)),
      ).rejects.toThrow();
    expect(await readFile(f.destination, "utf8")).toBe("keep existing");
    expect(await readdir(f.root)).toEqual(["existing.zip"]);
  },
);
test("another renderer and invalid offsets cannot write or cancel a save", async () => {
  const f = await fixture();
  await expect(f.saves.cancel(2, f.id)).rejects.toThrow("DOWNLOAD_DENIED");
  await expect(f.saves.write(2, f.id, 0, new Uint8Array([1]))).rejects.toThrow("DOWNLOAD_DENIED");
  await expect(f.saves.write(1, f.id, 1, new Uint8Array([1]))).rejects.toThrow("DOWNLOAD_DENIED");
  expect(await readFile(f.destination, "utf8")).toBe("keep existing");
});
test("cancelling the native dialog creates no file or save", async () => {
  const saves = new DownloadSaves(async () => null);
  expect(await saves.prepare(1, "file.zip")).toBeNull();
  await saves.close();
});
test("a destroyed renderer cannot retain a late dialog result", async () => {
  let resolve!: (path: string) => void;
  const saves = new DownloadSaves(
    () =>
      new Promise<string>((r) => {
        resolve = r;
      }),
  );
  const result = saves.prepare(1, "file.zip");
  await saves.forget(1);
  resolve("unselected-late-path");
  expect(await result).toBeNull();
});

async function completeFixture() {
  const f = await fixture();
  const bytes = new TextEncoder().encode("saved download");
  await f.saves.write(1, f.id, 0, bytes);
  await f.saves.finish(1, f.id, bytes.length, createHash("sha256").update(bytes).digest("hex"));
  return f;
}

test("file actions require a completed local save owned by this renderer", async () => {
  const f = await fixture();
  const action = vi.fn(async () => {});
  await expect(f.saves.perform(1, f.id, action)).rejects.toThrow("DOWNLOAD_DENIED");
  const completed = await completeFixture();
  await expect(completed.saves.perform(2, completed.id, action)).rejects.toThrow("DOWNLOAD_DENIED");
  expect(action).not.toHaveBeenCalled();
  await completed.saves.perform(1, completed.id, action);
  expect(action).toHaveBeenCalledWith(completed.destination);
});

test("missing, directory and replaced targets cannot be opened by a retained save id", async () => {
  for (const replacement of ["missing", "directory", "file"]) {
    const f = await completeFixture();
    await unlink(f.destination);
    if (replacement === "directory") await mkdir(f.destination);
    if (replacement === "file") await writeFile(f.destination, "unrelated replacement");
    const action = vi.fn(async () => {});
    await expect(f.saves.perform(1, f.id, action)).rejects.toThrow("DOWNLOAD_DENIED");
    expect(action).not.toHaveBeenCalled();
  }
});

test("renderer retirement revokes completed actions without deleting the saved file", async () => {
  const f = await completeFixture();
  await f.saves.forget(1);
  const action = vi.fn(async () => {});
  await expect(f.saves.perform(1, f.id, action)).rejects.toThrow("DOWNLOAD_DENIED");
  expect(action).not.toHaveBeenCalled();
  expect(await readFile(f.destination, "utf8")).toBe("saved download");
});

test("completed actions stay valid past a day and retire only when released", async () => {
  vi.useFakeTimers();
  try {
    const f = await completeFixture();
    await vi.advanceTimersByTimeAsync(86_400_000);
    const action = vi.fn(async () => {});
    await f.saves.perform(1, f.id, action);
    expect(action).toHaveBeenCalledWith(f.destination);
    await f.saves.release(1, f.id);
    await expect(f.saves.perform(1, f.id, action)).rejects.toThrow("DOWNLOAD_DENIED");
    expect(await readFile(f.destination, "utf8")).toBe("saved download");
  } finally {
    vi.useRealTimers();
  }
});

test("release only retires the owner's finished save and never an active transfer", async () => {
  const f = await completeFixture();
  const active = (await f.saves.prepare(1, "in-flight.zip"))!;
  await f.saves.release(1, active);
  expect(f.saves.status(1, active).status).toBe("saving");
  await f.saves.release(2, f.id);
  await f.saves.perform(
    1,
    f.id,
    vi.fn(async () => {}),
  );
  await f.saves.release(1, f.id);
  await expect(
    f.saves.perform(
      1,
      f.id,
      vi.fn(async () => {}),
    ),
  ).rejects.toThrow("DOWNLOAD_DENIED");
});

test("retained completed saves never block transfers while active transfers stay capped", async () => {
  const f = await completeFixture();
  const active: string[] = [];
  for (let i = 0; i < 15; i++) active.push((await f.saves.prepare(1, `item${i}`))!);
  expect(await f.saves.prepare(1, "sixteenth-active")).toBeTypeOf("string");
  await expect(f.saves.prepare(1, "seventeenth-active")).rejects.toThrow("DOWNLOAD_LIMIT");
  const action = vi.fn(async () => {});
  await f.saves.perform(1, f.id, action);
  expect(action).toHaveBeenCalledWith(f.destination);
  for (const id of active) expect(f.saves.status(1, id).status).toBe("saving");
});

test("actions reject symbolic links even when they point at a regular file", async (context) => {
  const f = await completeFixture();
  const other = path.join(f.root, "other.txt");
  await writeFile(other, "other");
  await unlink(f.destination);
  try {
    await symlink(other, f.destination, "file");
  } catch (error) {
    if (
      process.platform === "win32" &&
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "EPERM"
    ) {
      context.skip();
      return;
    }
    throw error;
  }
  const action = vi.fn(async () => {});
  await expect(f.saves.perform(1, f.id, action)).rejects.toThrow("DOWNLOAD_DENIED");
  expect(action).not.toHaveBeenCalled();
});

test.each([
  ["ENOSPC", "DOWNLOAD_DISK_FULL"],
  ["EDQUOT", "DOWNLOAD_DISK_FULL"],
  ["EACCES", "DOWNLOAD_DESTINATION_DENIED"],
  ["EPERM", "DOWNLOAD_DESTINATION_DENIED"],
  ["EROFS", "DOWNLOAD_DESTINATION_DENIED"],
  ["EBUSY", "DOWNLOAD_DESTINATION_BUSY"],
  ["ENAMETOOLONG", "DOWNLOAD_DESTINATION_INVALID"],
  ["ENOENT", "DOWNLOAD_DESTINATION_MISSING"],
  ["EIO", "DOWNLOAD_SAVE_FAILED"],
])("a %s write error is reported as %s without a path", (errno, code) => {
  const error = Object.assign(new Error(`${errno}: failure at C:/Users/user/x.zip`), {
    code: errno,
    syscall: "write",
  });
  const result = classifySaveError(error);
  expect(result.code).toBe(code);
  expect(result.detail).not.toContain("Jon");
});
test("a destination folder that vanished fails with its own code and is logged", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-save-test-"));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  const report = vi.fn();
  const saves = new DownloadSaves(async () => path.join(root, "gone", "file.zip"), report);
  cleanups.push(() => saves.close());
  const id = (await saves.prepare(1, "file.zip"))!;
  await expect(saves.write(1, id, 0, new Uint8Array([1]))).rejects.toThrow(
    "DOWNLOAD_DESTINATION_MISSING",
  );
  expect(saves.status(1, id)).toMatchObject({
    status: "error",
    code: "DOWNLOAD_DESTINATION_MISSING",
  });
  expect(report).toHaveBeenCalledWith(
    "DOWNLOAD_DESTINATION_MISSING",
    expect.stringContaining("ENOENT"),
  );
});
