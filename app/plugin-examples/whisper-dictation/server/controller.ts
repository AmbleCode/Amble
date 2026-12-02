import type { PluginServerContext } from "@amble/plugin/server";
import { MAX_PCM_BYTES, MODELS, type Language, type ModelId } from "../shared/catalog";
import { dictationAction, type Action, type Snapshot } from "../shared/contracts";
import type { Configuration, ModelStore } from "./storage";
import type { WhisperRuntime } from "./whisper-cli";
import { publicWhisperError, whisperDiagnostic } from "./errors";

interface AudioUpload {
  id: string;
  model: ModelId;
  language: Language;
  chunks: Buffer[];
  bytes: number;
  timer: ReturnType<typeof setTimeout>;
}
type ConfigurationAction = Extract<Action, { kind: "enable" | "configure" }>;
type RunningAction = Extract<Action, { kind: "download" | "transcribe" }>;

function isConfigurationAction(action: Action): action is ConfigurationAction {
  return action.kind === "enable" || action.kind === "configure";
}

export function createDictationController(
  store: ModelStore,
  runtime: WhisperRuntime,
  checkExecutable: (value: string) => Promise<void>,
) {
  let operation: { id: string; controller: AbortController; done: Promise<unknown> } | null = null;
  let upload: AudioUpload | null = null;
  let current: Snapshot["operation"] = null;
  let code: string | null = null;
  let stopped = false;
  let config: Configuration | null = null;
  let loadingConfig: Promise<Configuration> | null = null;
  let mutation = false;
  const configuration = () =>
    config
      ? Promise.resolve(config)
      : (loadingConfig ??= store
          .readConfig()
          .then((value) => {
            config ??= value;
            return config;
          })
          .catch((error) => {
            loadingConfig = null;
            throw error;
          }));
  const snapshot = async (): Promise<Snapshot> => ({
    enabled: (await configuration()).enabled,
    runtimeConfigured: !!(await configuration()).executable,
    installed: await store.installed(),
    operation: current ? { ...current } : null,
    code,
  });
  const clearUpload = () => {
    if (upload) clearTimeout(upload.timer);
    upload = null;
    if (current?.kind === "upload") current = null;
  };
  const cancel = async () => {
    clearUpload();
    const prior = operation;
    prior?.controller.abort();
    await prior?.done.catch(() => undefined);
  };
  const settle = (id: string) => {
    if (operation?.id === id) {
      operation = null;
      current = null;
    }
  };
  const updateConfiguration = async (action: ConfigurationAction) => {
    if (action.kind === "configure") await checkExecutable(action.executable);
    await cancel();
    if (stopped) throw new Error("WHISPER_STOPPED");
    const next =
      action.kind === "enable"
        ? { ...config!, enabled: action.enabled }
        : { ...config!, executable: action.executable };
    await store.saveConfig(next);
    config = next;
    code = null;
  };
  const appendChunk = (action: Extract<Action, { kind: "chunk" }>) => {
    if (upload?.id !== action.operationId) throw new Error("WHISPER_UPLOAD_EXPIRED");
    const pcm = Buffer.from(action.pcm, "base64");
    if (
      pcm.length < 2 ||
      pcm.length % 2 ||
      pcm.toString("base64") !== action.pcm ||
      upload.bytes + pcm.length > MAX_PCM_BYTES
    ) {
      clearUpload();
      throw new Error("WHISPER_AUDIO_INVALID");
    }
    upload.chunks.push(pcm);
    upload.bytes += pcm.length;
    if (current) current.received = upload.bytes;
  };
  const beginUpload = (action: Extract<Action, { kind: "begin" }>) => {
    if (!config!.enabled || !config!.executable) throw new Error("WHISPER_NOT_READY");
    if (upload) throw new Error("WHISPER_BUSY");
    const timer = setTimeout(() => {
      clearUpload();
      code = "WHISPER_UPLOAD_EXPIRED";
    }, 60_000);
    timer.unref();
    upload = {
      id: action.operationId,
      model: action.model,
      language: action.language,
      chunks: [],
      bytes: 0,
      timer,
    };
    current = {
      id: action.operationId,
      kind: "upload",
      model: action.model,
      received: 0,
      total: MAX_PCM_BYTES,
    };
    code = null;
  };
  const selectAudio = (action: RunningAction): AudioUpload | null => {
    if (action.kind === "download") return null;
    const audio = upload?.id === action.operationId ? upload : null;
    if (!audio || !audio.bytes || !config!.enabled || !config!.executable)
      throw new Error("WHISPER_NOT_READY");
    return audio;
  };
  const startOperation = (action: RunningAction, audio: AudioUpload | null) => {
    const model = action.kind === "download" ? action.model : audio!.model;
    const controller = new AbortController();
    clearUpload();
    current = {
      id: action.operationId,
      kind: action.kind,
      model,
      received: 0,
      total: action.kind === "download" ? MODELS[model].bytes : 0,
    };
    code = null;
    const executable = config!.executable;
    const task = Promise.resolve().then(async () => {
      if (action.kind === "download") {
        await store.download(model, controller.signal, (received) => {
          if (current?.id === action.operationId && !controller.signal.aborted)
            current.received = received;
        });
        return undefined;
      }
      const modelPath = await store.modelPath(model);
      if (controller.signal.aborted) throw new Error("WHISPER_CANCELLED");
      return runtime.transcribe({
        executable,
        modelPath,
        pcm: Buffer.concat(audio!.chunks).toString("base64"),
        language: audio!.language,
        signal: controller.signal,
      });
    });
    operation = { id: action.operationId, controller, done: task };
    const result = task
      .then((text) => {
        if (controller.signal.aborted || stopped) throw new Error("WHISPER_CANCELLED");
        return text;
      })
      .catch(() => {
        if (controller.signal.aborted) code = "WHISPER_CANCELLED";
        else if (action.kind === "download") code = "WHISPER_DOWNLOAD_FAILED";
        else code = "WHISPER_TRANSCRIPTION_FAILED";
        return undefined;
      })
      .finally(() => settle(action.operationId));
    operation.done = result;
    return result;
  };
  const perform = async (action: Action): Promise<Snapshot> => {
    if (stopped) throw new Error("WHISPER_STOPPED");
    await configuration();
    if (stopped) throw new Error("WHISPER_STOPPED");
    if (action.kind === "status") return snapshot();
    if (action.kind === "cancel") {
      if (current?.id === action.operationId) {
        await cancel();
        code = "WHISPER_CANCELLED";
      }
      return snapshot();
    }
    if (mutation) throw new Error("WHISPER_BUSY");
    mutation = true;
    let ownsMutation = true;
    try {
      if (isConfigurationAction(action)) {
        await updateConfiguration(action);
        return snapshot();
      }
      if (operation) throw new Error("WHISPER_BUSY");
      if (action.kind === "remove") {
        if (upload) throw new Error("WHISPER_BUSY");
        await store.remove(action.model);
        code = null;
        return snapshot();
      }
      if (action.kind === "chunk") {
        appendChunk(action);
        return snapshot();
      }
      if (action.kind === "begin") {
        beginUpload(action);
        return snapshot();
      }
      if (action.kind === "download" && upload) throw new Error("WHISPER_BUSY");
      const audio = selectAudio(action);
      const result = startOperation(action, audio);
      if (action.kind === "download") return snapshot();
      // Disable/Cancel may interrupt inference. Only this invocation releases its guard.
      mutation = false;
      ownsMutation = false;
      const transcript = await result;
      return { ...(await snapshot()), ...(transcript === undefined ? {} : { transcript }) };
    } finally {
      if (ownsMutation) mutation = false;
    }
  };
  return {
    perform,
    async dispose() {
      stopped = true;
      await cancel();
    },
  };
}
export function registerDictation(
  server: PluginServerContext,
  controller: ReturnType<typeof createDictationController>,
) {
  server.handle(dictationAction, async (action) => {
    try {
      return await controller.perform(action);
    } catch (error) {
      const diagnostic = whisperDiagnostic(error, "WHISPER_STORAGE_UNAVAILABLE");
      throw publicWhisperError(error, diagnostic);
    }
  });
  return () => controller.dispose();
}
