import {
  NativeBuildDiagnosticsSchema,
  NATIVE_BUILD_DIAGNOSTICS_MAX_BYTES,
  type NativeBuildDiagnostics,
  type NativeBuildIssue,
} from "@getpaseo/protocol/native-preview-control";
import { createNativeBuildDiagnosticPathAdmission } from "./build-diagnostic-path.js";

export interface NativeBuildOutput {
  stream: "stdout" | "stderr";
  chunk: Uint8Array;
}
export interface NativeBuildDiagnosticsOptions {
  root: string;
  signal: AbortSignal;
  authorize(): boolean;
  admitSource?(candidate: string): Promise<string | null>;
  changed(snapshot: NativeBuildDiagnostics): void;
}

const MAX_LINE = 8192;
/** One launch may observe several commands, each already bounded to at most 4 MiB. */
export const NATIVE_BUILD_DIAGNOSTICS_MAX_INPUT_BYTES = 16 * 1024 * 1024;
const MAX_CANDIDATES = 128;
const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-?]*[ -/]*[@-~]`, "gu");
type Message = NativeBuildIssue["message"];
// Only these authored compiler templates leave the host. Captures and suffixes never do.
const messages: ReadonlyArray<readonly [RegExp, Message]> = [
  [/cannot find .+ in scope/iu, "Cannot find a declaration in scope."],
  [/unresolved reference|cannot find symbol|isn't defined for/iu, "Unresolved reference."],
  [
    /cannot convert|type mismatch|incompatible types|cannot be applied|can't be assigned to/iu,
    "Cannot convert a value to the expected type.",
  ],
  [
    /missing argument|no value passed for parameter|not enough arguments/iu,
    "A required argument is missing.",
  ],
  [
    /incorrect argument label|extraneous argument label/iu,
    "An argument label does not match the declaration.",
  ],
  [/expected .+|unexpected tokens|syntax error|expression expected/iu, "Syntax error in source."],
  [/has no member|unresolved member/iu, "This type has no matching member."],
  [
    /no such module|could not build module|module .+ not found/iu,
    "An imported module could not be found.",
  ],
  [/file not found|header .+ not found/iu, "A required header file could not be found."],
  [/ambiguous use|overload resolution ambiguity/iu, "The declaration is ambiguous."],
  [
    /invalid redeclaration|conflicting declarations|duplicate class/iu,
    "A declaration is duplicated.",
  ],
  [/does not conform to protocol/iu, "A type does not satisfy the required protocol."],
  [/nullable receiver|might not have been initialized|may be null/iu, "A value may be null here."],
  [/deprecated/iu, "A declaration or API is deprecated."],
  [
    /undefined symbols|undefined reference|symbol\(s\) not found/iu,
    "Linking failed because a symbol could not be resolved.",
  ],
  [
    /library .+ not found|framework .+ not found/iu,
    "A required library or framework could not be found.",
  ],
  [
    /could not resolve|unable to open base configuration/iu,
    "Build configuration could not be resolved.",
  ],
];
function safeMessage(text: string, level: NativeBuildIssue["severity"]): Message {
  return (
    messages.find(([pattern]) => pattern.test(text))?.[1] ??
    ({
      error: "The compiler reported an error.",
      warning: "The compiler reported a warning.",
      note: "The compiler reported a note.",
    }[level] as Message)
  );
}
function severity(value: string): NativeBuildIssue["severity"] {
  value = value.toLowerCase();
  if (value === "warning" || value === "w") return "warning";
  if (value === "note" || value === "i") return "note";
  return "error";
}
function coordinate(value: string | undefined): number | undefined {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 && number <= 1_000_000 ? number : undefined;
}
interface Candidate {
  severity: NativeBuildIssue["severity"];
  message: Message;
  path?: string;
  line?: number;
  column?: number;
}
function diagnostic(line: string): Candidate | undefined {
  const located =
    /^(?:([ewi]):\s+)?(.+?):(\d+)(?::(\d+))?(?::\s*|\s+)(?:(fatal error|error|warning|note):\s*)?(.*)$/iu.exec(
      line,
    );
  if (located && (located[1] || located[5])) {
    const level = severity(located[1] ?? located[5]!);
    return {
      severity: level,
      message: safeMessage(located[6]!, level),
      path: located[2],
      line: coordinate(located[3]),
      column: coordinate(located[4]),
    };
  }
  const kotlin = /^([ewi]):\s+(.+?):\s*\((\d+),\s*(\d+)\):?\s*(.*)$/u.exec(line);
  if (kotlin) {
    const level = severity(kotlin[1]!);
    return {
      severity: level,
      message: safeMessage(kotlin[5]!, level),
      path: kotlin[2],
      line: coordinate(kotlin[3]),
      column: coordinate(kotlin[4]),
    };
  }
  const plain =
    /^(?:(?:xcodebuild|clang|swift-frontend|ld):\s*)?(fatal error|error|warning|note):\s*(.*)$/u.exec(
      line,
    );
  if (plain) {
    const level = severity(plain[1]!);
    return { severity: level, message: safeMessage(plain[2]!, level) };
  }
  // Gradle prints these as plain problem lines. The platform number and path are never exposed.
  // A dependency that needs a newer compileSdk than the managed platform is the same refusal.
  if (
    /^>?\s*Failed to find target with hash string 'android-[^']{1,40}'/u.test(line) ||
    /^\s*\d+\.\s+Dependency '[^']{1,200}' requires libraries and applications that\s*$/u.test(line)
  )
    return { severity: "error", message: "A required Android SDK platform is not installed." };
  if (
    /^>?\s*Failed to install the following Android SDK packages as some licen[cs]es have not been accepted/u.test(
      line,
    )
  )
    return { severity: "error", message: "Android SDK licences have not been accepted." };
  if (
    /^(?:Undefined symbols? for architecture|ld: (?:symbol\(s\) not found|library .+ not found|framework .+ not found))/u.test(
      line,
    )
  )
    return { severity: "error", message: safeMessage(line, "error") };
  return undefined;
}

/** One launch owns this collector. Raw buffers and diagnostic candidates never leave it. */
export function createNativeBuildDiagnostics(options: NativeBuildDiagnosticsOptions) {
  const admit = options.admitSource ?? createNativeBuildDiagnosticPathAdmission(options);
  let state: NativeBuildDiagnostics = {
    stage: "preparing",
    completedUnits: 0,
    sequence: 0,
    truncated: false,
    issues: [],
  };
  let disposed = false;
  let finished = false;
  let bytes = 0;
  let errorCandidates = 0;
  let otherCandidates = 0;
  let pending = Promise.resolve();
  const seen = new Set<string>();
  const streams = {
    stdout: { decoder: new TextDecoder(), line: "", dropping: false },
    stderr: { decoder: new TextDecoder(), line: "", dropping: false },
  };
  const allowed = () => {
    try {
      return !disposed && !options.signal.aborted && options.authorize();
    } catch {
      return false;
    }
  };
  const snapshot = (): NativeBuildDiagnostics => structuredClone(state);
  const publish = (next: NativeBuildDiagnostics) => {
    if (!allowed()) return;
    state = { ...next, sequence: state.sequence + 1 };
    try {
      options.changed(snapshot());
    } catch {
      /* Observers cannot break a build. */
    }
  };
  const truncate = () => {
    if (!state.truncated) publish({ ...state, truncated: true });
  };
  const add = async (candidate: Candidate) => {
    if (!allowed()) return;
    let location: NativeBuildIssue["location"];
    if (candidate.path) {
      let admitted: string | null = null;
      try {
        admitted = await admit(candidate.path);
      } catch {
        /* Denied locations stay private. */
      }
      if (!allowed()) return;
      if (admitted)
        location = {
          path: admitted,
          ...(candidate.line ? { line: candidate.line } : {}),
          ...(candidate.column && candidate.line ? { column: candidate.column } : {}),
        };
    }
    const issue: NativeBuildIssue = {
      severity: candidate.severity,
      message: candidate.message,
      ...(location ? { location } : {}),
    };
    const key = JSON.stringify(issue);
    if (seen.has(key)) return;
    seen.add(key);
    const issues = [...state.issues];
    let replaced = false;
    if (issues.length >= 64 && issue.severity === "error") {
      const index = issues.findLastIndex((entry) => entry.severity !== "error");
      if (index >= 0) {
        issues.splice(index, 1);
        replaced = true;
      }
    }
    const next = { ...state, truncated: state.truncated || replaced, issues: [...issues, issue] };
    if (
      next.issues.length > 64 ||
      Buffer.byteLength(JSON.stringify(next)) + 32 > NATIVE_BUILD_DIAGNOSTICS_MAX_BYTES ||
      !NativeBuildDiagnosticsSchema.safeParse(next).success
    ) {
      truncate();
      return;
    }
    publish(next);
  };
  const consume = (raw: string) => {
    if (!allowed()) return;
    const line = raw.replace(/\r$/u, "").replace(ANSI_ESCAPE, "");
    const issue = diagnostic(line);
    if (issue) {
      const count = issue.severity === "error" ? ++errorCandidates : ++otherCandidates;
      if (count > MAX_CANDIDATES) {
        truncate();
        return;
      }
      pending = pending.then(() => add(issue));
      return;
    }
    const compiling =
      /^(?:SwiftCompile |CompileSwift |CompileC |CompileStoryboard |CompileAssetCatalog|> Task :[^\s]+:(?:compile|kapt|ksp))/u.test(
        line,
      );
    let stage: NativeBuildDiagnostics["stage"] | undefined;
    if (compiling) stage = "compiling";
    else if (line.startsWith("Ld ")) stage = "linking";
    else if (
      /^(?:CodeSign |CopySwiftLibs |ProcessInfoPlistFile |PackageApplication|> Task :[^\s]+:package)/u.test(
        line,
      )
    )
      stage = "packaging";
    if (stage)
      publish({
        ...state,
        stage,
        completedUnits: Math.min(1_000_000, state.completedUnits + (compiling ? 1 : 0)),
      });
  };
  const feed = (stream: keyof typeof streams, text: string) => {
    const current = streams[stream];
    for (const character of text) {
      if (character === "\n") {
        if (!current.dropping) consume(current.line);
        current.line = "";
        current.dropping = false;
      } else if (!current.dropping) {
        if (current.line.length >= MAX_LINE) {
          current.line = "";
          current.dropping = true;
          truncate();
        } else current.line += character;
      }
    }
  };
  const dispose = () => {
    disposed = true;
    options.signal.removeEventListener("abort", dispose);
    for (const stream of Object.values(streams)) stream.line = "";
    state = {
      stage: "preparing",
      completedUnits: 0,
      sequence: state.sequence,
      truncated: false,
      issues: [],
    };
    seen.clear();
  };
  options.signal.addEventListener("abort", dispose, { once: true });
  return {
    push(output: NativeBuildOutput) {
      if (!allowed() || finished) return;
      bytes += output.chunk.byteLength;
      if (bytes > NATIVE_BUILD_DIAGNOSTICS_MAX_INPUT_BYTES) {
        truncate();
        return;
      }
      feed(output.stream, streams[output.stream].decoder.decode(output.chunk, { stream: true }));
    },
    async finish(): Promise<void> {
      if (!finished && allowed()) {
        finished = true;
        for (const name of ["stdout", "stderr"] as const) {
          feed(name, streams[name].decoder.decode());
          const current = streams[name];
          if (!current.dropping && current.line) consume(current.line);
          current.line = "";
        }
      }
      await pending;
    },
    snapshot,
    dispose,
  };
}
