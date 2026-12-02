import { afterEach, expect, test, vi } from "vitest";
import { createDictationController } from "./server/controller";
import { actionSchema } from "./shared/contracts";
import { MAX_PCM_BYTES } from "./shared/catalog";
import type { ModelStore } from "./server/storage";
import type { WhisperRuntime } from "./server/whisper-cli";

afterEach(() => vi.useRealTimers());
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
function fixture() {
  const store: ModelStore = {
    readConfig: vi.fn(async () => ({ enabled: false, executable: "" })),
    saveConfig: vi.fn(async () => {}),
    installed: vi.fn(async () => ["tiny"] as Array<"tiny" | "base">),
    modelPath: vi.fn(async () => "fixed-model"),
    download: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
  };
  const runtime: WhisperRuntime = { transcribe: vi.fn(async () => "Привіт, світе!") };
  const check = vi.fn(async () => {});
  const controller = createDictationController(store, runtime, check);
  const call = (input: unknown) => controller.perform(actionSchema.parse(input));
  const ready = async () => {
    await call({ kind: "configure", executable: "fixed-runtime" });
    await call({ kind: "enable", enabled: true });
  };
  const upload = async (id = "test") => {
    await call({ kind: "begin", operationId: id, model: "tiny", language: "uk" });
    await call({ kind: "chunk", operationId: id, pcm: "AAAAAA==" });
  };
  return { controller, store, runtime, check, call, ready, upload };
}
test("loading/status never downloads, enables, executes or reads a model", async () => {
  const f = fixture();
  expect(await f.call({ kind: "status" })).toMatchObject({
    enabled: false,
    runtimeConfigured: false,
  });
  expect(f.store.download).not.toHaveBeenCalled();
  expect(f.runtime.transcribe).not.toHaveBeenCalled();
  expect(f.check).not.toHaveBeenCalled();
  await expect(
    f.call({ kind: "begin", model: "tiny", language: "auto", operationId: "a" }),
  ).rejects.toThrow("WHISPER_NOT_READY");
});
test("concurrent initial status and enable share one read and cannot overwrite the saved config", async () => {
  const f = fixture();
  const initial = deferred<{ enabled: boolean; executable: string }>();
  vi.mocked(f.store.readConfig).mockImplementationOnce(() => initial.promise);
  const status = f.call({ kind: "status" });
  const enabling = f.call({ kind: "enable", enabled: true });
  expect(f.store.readConfig).toHaveBeenCalledTimes(1);
  initial.resolve({ enabled: false, executable: "fixed-runtime" });
  await Promise.all([status, enabling]);
  expect((await f.call({ kind: "status" })).enabled).toBe(true);
});
test("explicit configure/enable and bounded upload preserve language and exact PCM", async () => {
  const f = fixture();
  await f.ready();
  await f.upload();
  expect((await f.call({ kind: "transcribe", operationId: "test" })).transcript).toBe(
    "Привіт, світе!",
  );
  expect(f.runtime.transcribe).toHaveBeenCalledWith(
    expect.objectContaining({
      executable: "fixed-runtime",
      modelPath: "fixed-model",
      language: "uk",
      pcm: "AAAAAA==",
    }),
  );
  await f.controller.dispose();
});
test("download starts only explicitly, exposes progress, rejects concurrency and cancels", async () => {
  const f = fixture();
  const held = deferred<void>();
  vi.mocked(f.store.download).mockImplementation(async (_id, signal, progress) => {
    progress(1234);
    signal.addEventListener("abort", () => held.resolve());
    await held.promise;
    if (signal.aborted) throw new Error("WHISPER_CANCELLED");
  });
  expect(
    (await f.call({ kind: "download", model: "base", operationId: "dl" })).operation?.kind,
  ).toBe("download");
  expect((await f.call({ kind: "status" })).operation?.received).toBe(1234);
  await expect(f.call({ kind: "remove", model: "base" })).rejects.toThrow("WHISPER_BUSY");
  expect((await f.call({ kind: "cancel", operationId: "different" })).operation?.id).toBe("dl");
  expect((await f.call({ kind: "cancel", operationId: "dl" })).code).toBe("WHISPER_CANCELLED");
  expect((await f.call({ kind: "status" })).operation).toBeNull();
});
test("disable cancels in-flight inference and suppresses a late native result", async () => {
  const f = fixture();
  await f.ready();
  await f.upload();
  const held = deferred<string>();
  vi.mocked(f.runtime.transcribe).mockImplementation(async ({ signal }) => {
    signal.addEventListener("abort", () => held.resolve("late private text"));
    return held.promise;
  });
  const transcribing = f.call({ kind: "transcribe", operationId: "test" });
  await vi.waitFor(() => expect(f.runtime.transcribe).toHaveBeenCalled());
  const disabled = await f.call({ kind: "enable", enabled: false });
  expect(disabled.enabled).toBe(false);
  expect((await transcribing).transcript).toBeUndefined();
});
test("older inference cannot unlock a later deferred configuration write", async () => {
  const f = fixture();
  await f.ready();
  await f.upload();
  const inference = deferred<string>();
  const save = deferred<void>();
  vi.mocked(f.runtime.transcribe).mockImplementation(async ({ signal }) => {
    signal.addEventListener("abort", () => inference.resolve("late"));
    return inference.promise;
  });
  const older = f.call({ kind: "transcribe", operationId: "test" });
  await vi.waitFor(() => expect(f.runtime.transcribe).toHaveBeenCalled());
  vi.mocked(f.store.saveConfig).mockImplementationOnce(() => save.promise);
  const disabling = f.call({ kind: "enable", enabled: false });
  await older;
  await vi.waitFor(() => expect(f.store.saveConfig).toHaveBeenCalledTimes(3));
  await expect(f.call({ kind: "configure", executable: "third" })).rejects.toThrow("WHISPER_BUSY");
  save.resolve();
  await disabling;
});
test("wrong upload identity, expired uploads, oversized cumulative PCM and invalid base64 deny", async () => {
  vi.useFakeTimers();
  const f = fixture();
  await f.ready();
  await f.upload();
  await expect(f.call({ kind: "chunk", operationId: "other", pcm: "AAAAAA==" })).rejects.toThrow(
    "WHISPER_UPLOAD_EXPIRED",
  );
  await vi.advanceTimersByTimeAsync(60_000);
  expect((await f.call({ kind: "status" })).code).toBe("WHISPER_UPLOAD_EXPIRED");
  await f.upload("next");
  const chunk = Buffer.alloc(24_576).toString("base64");
  for (let i = 0; i < Math.floor(MAX_PCM_BYTES / 24_576); i++)
    await f.call({ kind: "chunk", operationId: "next", pcm: chunk });
  await expect(f.call({ kind: "chunk", operationId: "next", pcm: chunk })).rejects.toThrow(
    "WHISPER_AUDIO_INVALID",
  );
  expect(f.runtime.transcribe).not.toHaveBeenCalled();
  expect(() => actionSchema.parse({ kind: "chunk", operationId: "a", pcm: "!" })).toThrow();
  expect(() =>
    actionSchema.parse({ kind: "configure", executable: "fixed", command: "extra" }),
  ).toThrow();
  await f.controller.dispose();
});
test("model integrity rejection prevents execution; diagnostics contain no raw errors", async () => {
  const f = fixture();
  await f.ready();
  await f.upload();
  vi.mocked(f.store.modelPath).mockRejectedValue(new Error("C:/secret/private-model token=123"));
  const result = await f.call({ kind: "transcribe", operationId: "test" });
  expect(result.code).toBe("WHISPER_TRANSCRIPTION_FAILED");
  expect(JSON.stringify(result)).not.toContain("private-model");
  expect(f.runtime.transcribe).not.toHaveBeenCalled();
});
test("disposal cancels upload and rejects every later action", async () => {
  const f = fixture();
  await f.ready();
  await f.upload();
  await f.controller.dispose();
  await expect(f.call({ kind: "status" })).rejects.toThrow("WHISPER_STOPPED");
});
