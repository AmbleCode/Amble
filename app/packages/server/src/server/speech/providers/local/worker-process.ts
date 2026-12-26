// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Modified by Amble: use Amble in product-facing text; retain compatibility identifiers.
import { readAmbleEnv } from "../../../../utils/amble-env.js";
import pino from "pino";

import type {
  LocalSpeechWorkerRequest,
  LocalSpeechWorkerToParentMessage,
} from "./worker-protocol.js";
import { LocalSpeechWorkerRuntime } from "./worker-runtime.js";

process.title = "Amble Voice";

const logger = pino({
  level: readAmbleEnv(process.env, "LOG_LEVEL") ?? "info",
}).child({ module: "speech", component: "local-worker" });

let ipcClosing = false;

function sendToParent(message: LocalSpeechWorkerToParentMessage): void {
  if (ipcClosing || !process.connected || !process.send) {
    return;
  }
  try {
    process.send(message, (error) => {
      if (error) {
        ipcClosing = true;
      }
    });
  } catch {
    ipcClosing = true;
  }
}

const runtime = new LocalSpeechWorkerRuntime({
  logger,
  sendToParent,
});

process.on("message", (message: LocalSpeechWorkerRequest) => {
  void runtime.handleMessage(message);
});

process.once("disconnect", () => {
  ipcClosing = true;
  runtime.dispose();
});
