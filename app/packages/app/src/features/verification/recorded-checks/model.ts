import { Buffer } from "buffer";
import { sha256 } from "@noble/hashes/sha2.js";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  checkDestination,
  checkSource,
  parseRecordingStatus,
  recordingPaths,
  RECORDING_MAX_BYTES,
} from "./contracts";
import { RECORDING_SCRIPT } from "./recording-script";

export type RecordingClient = Pick<
  DaemonClient,
  | "createTerminal"
  | "killTerminal"
  | "sendTerminalInput"
  | "listTerminals"
  | "readFile"
  | "importFile"
>;
export interface RecordingDraft {
  id: string | null;
  terminalId: string | null;
  source: string;
  path: string;
  saved: { path: string; hash: string } | null;
}
export interface RecordingState extends RecordingDraft {
  sourceRevision: number;
  phase: "idle" | "starting" | "recording" | "stopped" | "review" | "saved";
  busy: boolean;
  error: string | null;
  feedback: string;
}
export interface RecordingOptions {
  client: RecordingClient;
  cwd: string;
  workspaceId: string;
  url: string;
  current(): boolean;
  createId(): string;
  retain(draft: RecordingDraft): void;
  draft?: RecordingDraft;
  run(path: string, hash: string, current: () => boolean): Promise<unknown>;
  terminalCreated(
    terminal: NonNullable<Awaited<ReturnType<RecordingClient["createTerminal"]>>["terminal"]>,
  ): void;
}
function retainedRecordingPhase(draft: RecordingDraft | undefined): RecordingState["phase"] {
  if (draft?.saved) return "saved";
  return draft?.source ? "review" : "idle";
}

export function openRecording(options: RecordingOptions) {
  let alive = true,
    generation = 0;
  let state: RecordingState = {
    id: null,
    terminalId: null,
    source: "",
    path: "tests/recorded-check.spec.ts",
    saved: null,
    ...options.draft,
    sourceRevision: 0,
    phase: retainedRecordingPhase(options.draft),
    busy: false,
    error: null,
    feedback: "",
  };
  const listeners = new Set<() => void>();
  const retain = () => {
    try {
      options.retain({
        id: state.id,
        terminalId: state.terminalId,
        source: state.source,
        path: state.path,
        saved: state.saved,
      });
    } catch {
      state = {
        ...state,
        error:
          "RECORDED_CHECKS_DRAFT_LIMIT · Keep this sheet open or save the source in Files before leaving.",
      };
    }
  };
  const publish = (patch: Partial<RecordingState>) => {
    if (!alive) return;
    state = { ...state, ...patch };
    retain();
    listeners.forEach((fn) => fn());
  };
  const current = (ticket: number) => alive && generation === ticket && options.current();
  const failure = (message: string) =>
    publish({
      busy: false,
      error: message,
      ...(state.phase === "starting" ? { phase: "idle" as const } : {}),
    });
  async function stop() {
    const ticket = ++generation;
    const terminalId = state.terminalId;
    const stopCurrent = () => current(ticket) && state.terminalId === terminalId;
    publish({
      busy: false,
      phase: state.source ? "review" : "stopped",
      feedback:
        "Stop requested. Wait for Playwright to close before reviewing; use the recorder terminal's Stop control if it remains open.",
    });
    if (terminalId) {
      // Let Playwright's SIGINT handler finalize its generated file before forced terminal cleanup.
      try {
        options.client.sendTerminalInput(terminalId, { type: "input", data: "\u0003" });
      } catch {
        if (stopCurrent())
          failure("RECORDED_CHECKS_STOP_UNCONFIRMED · Use the recorder terminal's Stop control.");
      }
    }
  }
  return {
    activate() {
      alive = true;
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    getSnapshot: () => state,
    setSource(value: string) {
      if (state.busy) return;
      publish({ source: value, saved: null, phase: "review", error: null, feedback: "" });
    },
    setPath(value: string) {
      if (state.busy) return;
      publish({ path: value, saved: null, error: null, feedback: "" });
    },
    newRecording() {
      if (!state.busy && state.saved)
        publish({
          id: null,
          terminalId: null,
          source: "",
          path: "tests/recorded-check.spec.ts",
          saved: null,
          phase: "idle",
          error: null,
          feedback: "",
        });
    },
    async start() {
      if (state.busy || state.id || !options.current()) return;
      const ticket = ++generation;
      publish({ busy: true, phase: "starting", error: null });
      try {
        const id = options.createId();
        recordingPaths(id);
        const created = await options.client.createTerminal(
          options.cwd,
          "Record app flow",
          undefined,
          {
            command: "node",
            args: ["-e", RECORDING_SCRIPT, id, options.url],
            workspaceId: options.workspaceId,
          },
        );
        if (!created.terminal) throw new Error("unavailable");
        if (!current(ticket)) {
          void options.client.killTerminal(created.terminal.id).catch(() => {});
          return;
        }
        publish({
          id,
          terminalId: created.terminal.id,
          phase: "recording",
          busy: false,
          path: `tests/recorded-${id.slice(0, 8)}.spec.ts`,
          feedback:
            "Recorder terminal started. Available Playwright tools open Chromium and Inspector; close those windows when finished, then review the generated test.",
        });
        try {
          options.terminalCreated(created.terminal);
        } catch {
          /* The authorized host terminal still exists if local cache registration failed. */
        }
      } catch {
        if (current(ticket))
          failure(
            "RECORDED_CHECKS_START_FAILED · Check the selected computer and recorder terminal. Nothing was installed.",
          );
      }
    },
    stop,
    async review() {
      if (state.busy || !state.id || !options.current()) return;
      const ticket = ++generation,
        paths = recordingPaths(state.id);
      publish({ busy: true, error: null });
      try {
        let status: ReturnType<typeof parseRecordingStatus> = null;
        try {
          const file = await options.client.readFile(options.cwd, paths.status, undefined, 2048);
          status = parseRecordingStatus(Buffer.from(file.bytes).toString("utf8"), state.id!);
        } catch {
          /* Interrupted recorder has no final acknowledgement. */
        }
        if (!current(ticket)) return;
        const terminals = await options.client.listTerminals(options.cwd, undefined, {
          workspaceId: options.workspaceId,
        });
        if (!current(ticket)) return;
        if (
          (!status || status.phase === "recording") &&
          terminals.terminals.some((t) => t.id === state.terminalId)
        ) {
          failure(
            "RECORDED_CHECKS_STILL_RUNNING · Close the recorder windows or Stop recording before reviewing.",
          );
          return;
        }
        const file = await options.client.readFile(
          options.cwd,
          paths.source,
          undefined,
          RECORDING_MAX_BYTES,
        );
        if (!current(ticket)) return;
        const source = new TextDecoder("utf-8", { fatal: true }).decode(file.bytes);
        if (!checkSource(source)) throw new Error("source");
        publish({
          source,
          sourceRevision: state.sourceRevision + 1,
          phase: "review",
          busy: false,
          terminalId: null,
          saved: null,
          feedback:
            status?.phase === "finished"
              ? "Generated source is ready for review. No check has run."
              : "Recording completion was not confirmed. Review this partial source before saving; no check has run.",
        });
      } catch {
        if (current(ticket))
          failure(
            "RECORDED_CHECKS_SOURCE_UNAVAILABLE · Check the recorder terminal for missing Playwright/Chromium or open its generated file in Files. Your current edits are retained.",
          );
      }
    },
    async save() {
      if (state.busy || !options.current()) return;
      const path = checkDestination(state.path),
        source = state.source;
      if (!path || !checkSource(source)) {
        failure(
          "RECORDED_CHECKS_SAVE_INVALID · Use a relative .spec.ts filename in an existing project folder and nonempty source under 128 KB.",
        );
        return;
      }
      const ticket = ++generation;
      publish({ busy: true, error: null });
      try {
        const result = await options.client.importFile({
          cwd: options.cwd,
          path,
          contentBase64: Buffer.from(source).toString("base64"),
          expectedRevision: null,
        });
        if (!current(ticket)) return;
        if (result.status !== "imported") throw new Error("save");
        const hash = Buffer.from(sha256(Buffer.from(source))).toString("hex");
        publish({
          phase: "saved",
          busy: false,
          saved: { path, hash },
          feedback:
            "Check saved. Run it explicitly when you are ready; results appear in Review result.",
        });
      } catch {
        if (current(ticket))
          failure(
            "RECORDED_CHECKS_SAVE_FAILED · The file may exist or access changed. Choose a new filename or inspect Files; reviewed source is retained.",
          );
      }
    },
    async run() {
      if (state.busy || !state.saved || !options.current()) return;
      const ticket = ++generation,
        saved = state.saved;
      publish({ busy: true, error: null });
      try {
        const result = await options.run(saved.path, saved.hash, () => current(ticket));
        if (current(ticket))
          publish({
            busy: false,
            feedback: result
              ? "Selected check started in the Tests terminal. Open Review result for reported results."
              : "The selected check did not start. Check the project test setup and connection.",
          });
      } catch {
        if (current(ticket))
          failure(
            "RECORDED_CHECKS_RUN_FAILED · Check the selected file and declared Playwright setup. No whole-suite fallback was requested.",
          );
      }
    },
    close() {
      if (state.phase === "recording" || state.phase === "starting") void stop();
      else {
        generation++;
        publish({
          busy: false,
          ...(state.busy
            ? {
                feedback: state.saved
                  ? "Run acknowledgement was interrupted. Check the Tests terminal before running again."
                  : "Save acknowledgement was interrupted. Check Files before choosing a new filename or retrying.",
              }
            : {}),
        });
      }
    },
    dispose() {
      generation++;
      retain();
      alive = false;
      listeners.clear();
      if (state.terminalId) void options.client.killTerminal(state.terminalId).catch(() => {});
    },
  };
}
export type RecordingModel = ReturnType<typeof openRecording>;
