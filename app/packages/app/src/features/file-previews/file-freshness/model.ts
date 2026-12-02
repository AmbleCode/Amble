import type { WorkspaceFileComposerAttachment } from "@/attachments/types";
import { decodeCapturedSource } from "./decode-source";

export const MAX_CAPTURE_BYTES = 256 * 1024;
export interface FreshnessReadResult {
  bytes: Uint8Array;
  kind: string;
}
export interface FreshnessScope {
  serverId: string;
  workspaceId: string;
  cwd: string;
  conversationId: string;
  draftOwner: object;
}
export type FreshnessState =
  | { status: "reference" | "unchecked" | "checking" | "current" }
  | { status: "changed"; content: string; reviewing: boolean }
  | {
      status: "unavailable";
      code:
        | "FILE_FRESHNESS_READ_DENIED_OR_UNAVAILABLE"
        | "FILE_FRESHNESS_UNSUPPORTED_SOURCE"
        | "FILE_FRESHNESS_SCOPE_CHANGED";
    };

interface Input {
  scope: FreshnessScope;
  attachment: WorkspaceFileComposerAttachment;
  getCurrent: () => {
    scope: FreshnessScope;
    attachments: readonly WorkspaceFileComposerAttachment[];
    enabled: boolean;
  };
  read: (cwd: string, path: string, maxBytes: number) => Promise<FreshnessReadResult>;
  replace: (
    expected: WorkspaceFileComposerAttachment,
    next: WorkspaceFileComposerAttachment,
  ) => void;
  now?: () => number;
}

export function replaceCapturedAttachment<T>(
  current: T[],
  expected: T,
  next: T,
  matches: (value: T) => boolean = (value) => value === expected,
): T[] {
  const index = current.findIndex(matches);
  if (index < 0) return current;
  const result = [...current];
  result[index] = next;
  return result;
}

export function isSafeWorkspaceSourcePath(path: string): boolean {
  return (
    path.length > 0 &&
    !path.includes("\0") &&
    !/^[\\/]|^[a-z]:/i.test(path) &&
    !path.split(/[\\/]/).includes("..")
  );
}

/** Only explicit commands read or replace source. A late result cannot replace a newer draft. */
export function createFileFreshnessModel(input: Input) {
  const initialState: FreshnessState = {
    status: input.attachment.capture ? "unchecked" : "reference",
  };
  let state: FreshnessState = initialState;
  let alive = true;
  let generation = 0;
  const listeners = new Set<() => void>();
  const publish = (next: FreshnessState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  const isCurrent = () => {
    const current = input.getCurrent();
    return (
      alive &&
      current.enabled &&
      current.scope === input.scope &&
      current.attachments.includes(input.attachment)
    );
  };
  const sourceMatches = () => {
    const capture = input.attachment.capture;
    return (
      !capture ||
      (capture.serverId === input.scope.serverId &&
        capture.workspaceId === input.scope.workspaceId &&
        capture.cwd === input.scope.cwd)
    );
  };
  const acceptsResult = (request: number) => {
    if (request !== generation || !alive) return false;
    if (isCurrent()) return true;
    publish(initialState);
    return false;
  };
  const replace = (content: string) => {
    if (!isCurrent()) return;
    input.replace(input.attachment, {
      ...input.attachment,
      capture: {
        serverId: input.scope.serverId,
        workspaceId: input.scope.workspaceId,
        cwd: input.scope.cwd,
        content,
        capturedAt: (input.now ?? Date.now)(),
      },
    });
  };
  const check = async (refresh = false) => {
    if (!isCurrent() || state.status === "checking") return;
    if (!sourceMatches()) {
      publish({ status: "unavailable", code: "FILE_FRESHNESS_SCOPE_CHANGED" });
      return;
    }
    if (
      !input.scope.workspaceId ||
      !input.scope.cwd ||
      !isSafeWorkspaceSourcePath(input.attachment.path)
    ) {
      publish({ status: "unavailable", code: "FILE_FRESHNESS_UNSUPPORTED_SOURCE" });
      return;
    }
    const request = ++generation;
    publish({ status: "checking" });
    try {
      const file = await input.read(input.scope.cwd, input.attachment.path, MAX_CAPTURE_BYTES);
      if (!acceptsResult(request)) return;
      if (file.kind !== "text" || file.bytes.byteLength > MAX_CAPTURE_BYTES) {
        publish({ status: "unavailable", code: "FILE_FRESHNESS_UNSUPPORTED_SOURCE" });
        return;
      }
      // Fatal decoding preserves bytes rather than silently replacing invalid UTF-8.
      let content: string;
      try {
        content = decodeCapturedSource(file.bytes);
      } catch {
        publish({ status: "unavailable", code: "FILE_FRESHNESS_UNSUPPORTED_SOURCE" });
        return;
      }
      if (!input.attachment.capture || refresh) {
        replace(content);
        publish({ status: "current" });
        return;
      }
      publish(
        content === input.attachment.capture.content
          ? { status: "current" }
          : { status: "changed", content, reviewing: false },
      );
    } catch {
      if (acceptsResult(request))
        publish({ status: "unavailable", code: "FILE_FRESHNESS_READ_DENIED_OR_UNAVAILABLE" });
    }
  };
  return {
    activate: () => {
      alive = true;
    },
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    check: () => check(),
    review: () => {
      if (isCurrent() && state.status === "changed")
        publish({ ...state, reviewing: !state.reviewing });
    },
    refresh: () => (state.status === "changed" ? check(true) : Promise.resolve()),
    close: () => {
      alive = false;
      generation++;
      listeners.clear();
    },
  };
}
