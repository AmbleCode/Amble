import {
  NativeRuntimeConsoleSchema,
  type NativeRuntimeConsole,
} from "@getpaseo/protocol/native-preview-control";
import type { NativeLaunchObservations } from "./workspace-host.js";
import { createNativeBuildDiagnosticPathAdmission } from "./build-diagnostic-path.js";
import { readBoundedExplorerFile } from "../../../server/file-explorer/service.js";

type RecordEntry = NativeRuntimeConsole["records"][number];
type Output = Parameters<NativeLaunchObservations["runtime"]>[0];
export interface NativeRuntimeConsoleOptions {
  root: string;
  signal: AbortSignal;
  authorize(): boolean;
  admitSource?(candidate: string): Promise<string | null>;
  changed(snapshot: NativeRuntimeConsole): void;
  now?(): number;
}
const MAX_LINE = 8192;
const MAX_PENDING = 128;
const MAX_CHUNK = 64 * 1024;
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-?]*[ -/]*[@-~]`, "gu");
const CODES: ReadonlyArray<readonly [RegExp, RecordEntry["code"]]> = [
  [/\bTypeError\b/u, "APP_TYPE_ERROR"],
  [/\bReferenceError\b/u, "APP_REFERENCE_ERROR"],
  [/\bRangeError\b/u, "APP_RANGE_ERROR"],
  [/assertion failed|AssertionError|Failed assertion/iu, "APP_ASSERTION_FAILED"],
  [
    /unhandled (?:exception|rejection)|FATAL EXCEPTION|Unhandled Exception/iu,
    "APP_UNHANDLED_EXCEPTION",
  ],
  [
    /Network request failed|SocketException|Connection refused|Failed host lookup/iu,
    "APP_NETWORK_FAILED",
  ],
  [/Error (?:building|rendering)|RenderFlex overflow|rendering exception/iu, "APP_RENDER_FAILED"],
];
function classify(text: string, level: RecordEntry["level"]) {
  const known = CODES.find(([pattern]) => pattern.test(text));
  if (known) return { code: known[1], level: "error" as const };
  if (level === "error") return { code: "APP_ERROR" as const, level };
  if (level === "warning") return { code: "APP_WARNING" as const, level };
  return { code: "APP_LOG" as const, level };
}
function frame(text: string) {
  const match =
    /((?:package:[A-Za-z0-9_]+\/|file:\/\/\/|[A-Za-z]:[\\/]|\/|(?:lib|src|ios|android)\/)[^\s()<>]+?):(\d+)(?::(\d+))?/u.exec(
      text,
    );
  if (!match) return undefined;
  const line = Number(match[2]),
    column = Number(match[3]);
  if (!Number.isSafeInteger(line) || line < 1 || line > 1_000_000) return undefined;
  return {
    path: match[1]!,
    line,
    ...(Number.isSafeInteger(column) && column > 0 && column <= 1_000_000 ? { column } : {}),
  };
}

/** Collects safe classifications only. No raw app output is retained or returned. */
export function createNativeRuntimeConsole(options: NativeRuntimeConsoleOptions) {
  let state: NativeRuntimeConsole = {
    sequence: 0,
    state: "starting",
    truncated: false,
    suppressedCount: 0,
    records: [],
  };
  let disposed = false;
  let queued = 0;
  let pending = Promise.resolve();
  let packageName: Promise<string | null> | undefined;
  const streams = new Map<
    string,
    {
      decoder: TextDecoder;
      line: string;
      dropping: boolean;
      source: Output["source"];
      stream: Output["stream"];
      level?: Output["level"];
    }
  >();
  const admit = options.admitSource ?? createNativeBuildDiagnosticPathAdmission(options);
  const allowed = () => {
    try {
      return !disposed && !options.signal.aborted && options.authorize();
    } catch {
      return false;
    }
  };
  const snapshot = () => structuredClone(state);
  const publish = () => {
    if (!allowed()) return;
    state.sequence++;
    try {
      options.changed(snapshot());
    } catch {
      /* Observation cannot affect the running app. */
    }
  };
  const omit = () => {
    state.truncated = true;
    state.suppressedCount = Math.min(Number.MAX_SAFE_INTEGER, state.suppressedCount + 1);
  };
  const sourcePath = async (candidate: string) => {
    if (!candidate.startsWith("package:")) return admit(candidate);
    packageName ??= Promise.resolve().then(async () => {
      try {
        if (!allowed()) return null;
        const bytes = await readBoundedExplorerFile(
          { root: options.root, relativePath: "pubspec.yaml" },
          64 * 1024,
        );
        if (!allowed()) return null;
        return (
          /^name:\s*([a-z][a-z0-9_]*)\s*$/mu.exec(new TextDecoder().decode(bytes))?.[1] ?? null
        );
      } catch {
        return null;
      }
    });
    const name = await packageName;
    if (!allowed() || !name || !candidate.startsWith(`package:${name}/`)) return null;
    return admit(`lib/${candidate.slice(`package:${name}/`.length)}`);
  };
  const add = async (
    safe: ReturnType<typeof classify>,
    source: Output["source"],
    location: ReturnType<typeof frame>,
  ) => {
    if (!allowed()) return;
    let admitted: RecordEntry["location"];
    if (location) {
      const relative = await sourcePath(location.path).catch(() => null);
      if (!allowed()) return;
      if (relative) admitted = { ...location, path: relative };
    }
    const last = state.records.at(-1);
    if (
      last &&
      last.source === source &&
      last.code === safe.code &&
      last.level === safe.level &&
      JSON.stringify(last.location) === JSON.stringify(admitted)
    ) {
      last.occurrences = Math.min(Number.MAX_SAFE_INTEGER, last.occurrences + 1);
      publish();
      return;
    }
    const record: RecordEntry = {
      ...safe,
      source,
      observedAt: (options.now ?? Date.now)(),
      sequence: state.sequence + 1,
      occurrences: 1,
      ...(admitted ? { location: admitted } : {}),
    };
    state.records.push(record);
    while (state.records.length > 128 || !NativeRuntimeConsoleSchema.safeParse(state).success) {
      state.records.shift();
      omit();
      if (!state.records.length) break;
    }
    publish();
  };
  const consume = (line: string, output: Output) => {
    if (!line.trim() || !allowed()) return;
    if (queued >= MAX_PENDING) {
      omit();
      return;
    }
    const text = line.replace(ANSI, "");
    const level = output.level ?? "info";
    const safe = classify(text, level);
    const location = frame(text);
    queued++;
    pending = pending
      .then(() => add(safe, output.source, location))
      .catch(() => {
        omit();
      })
      .finally(() => {
        queued--;
      });
  };
  const push: NativeLaunchObservations["runtime"] = (output) => {
    if (!allowed()) return;
    const key = `${output.source}:${output.stream}`;
    let stream = streams.get(key);
    if (!stream) {
      stream = {
        decoder: new TextDecoder(),
        line: "",
        dropping: false,
        source: output.source,
        stream: output.stream,
        level: output.level,
      };
      streams.set(key, stream);
    }
    stream.level = output.level;
    if (output.chunk.byteLength > MAX_CHUNK) {
      stream.line = "";
      stream.dropping = true;
      omit();
      publish();
    }
    const accepted = output.chunk.subarray(0, MAX_CHUNK);
    for (const character of stream.decoder.decode(accepted, { stream: true })) {
      if (character === "\n") {
        if (!stream.dropping) consume(stream.line.replace(/\r$/u, ""), output);
        stream.line = "";
        stream.dropping = false;
      } else if (!stream.dropping) {
        if (stream.line.length >= MAX_LINE) {
          stream.line = "";
          stream.dropping = true;
          omit();
        } else stream.line += character;
      }
    }
  };
  const runtimeState: NativeLaunchObservations["runtimeState"] = (event) => {
    if (!allowed()) return;
    const { code: _old, ...rest } = state;
    state = { ...rest, state: event.state, ...(event.code ? { code: event.code } : {}) };
    publish();
  };
  return {
    push,
    runtimeState,
    snapshot,
    async finish() {
      for (const stream of streams.values()) {
        stream.line += stream.decoder.decode();
        if (!stream.dropping && stream.line)
          consume(stream.line, {
            source: stream.source,
            stream: stream.stream,
            level: stream.level,
            chunk: new Uint8Array(),
          });
        stream.line = "";
      }
      await pending;
    },
    dispose() {
      disposed = true;
      streams.clear();
      state = {
        sequence: state.sequence,
        state: "ended",
        code: "NATIVE_CONSOLE_CLOSED",
        truncated: false,
        suppressedCount: 0,
        records: [],
      };
    },
  };
}
