import type { PluginServerContext } from "@amble/plugin/server";
import { createDictationController, registerDictation } from "./server/controller";
import { createModelStore } from "./server/storage";
import { createWhisperRuntime, validateExecutable } from "./server/whisper-cli";

export default function contribute(server: PluginServerContext) {
  const directory = server.host?.dataDirectory;
  if (!directory) throw new Error("WHISPER_STORAGE_UNAVAILABLE");
  return registerDictation(
    server,
    createDictationController(
      createModelStore(directory),
      createWhisperRuntime(directory),
      validateExecutable,
    ),
  );
}
