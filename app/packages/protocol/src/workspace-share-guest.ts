// Copied from bendavid/paseo-collab bc58ca1bdd, shared/guest-protocol.ts.
// MIT License, Copyright (c) 2026 Josh Bendavid.
// Modified for Amble: only the timeline item types so far, without the plugin's 0.1.0 withheld markers.
export type GuestToolStatus = "running" | "completed" | "failed" | "canceled";

/** Lines shown to guests: a diff, command output, file contents, or a tool's input or output. */
export interface GuestLines {
  lines: string[];
  truncated: boolean;
}

/**
 * Everything the timeline holds about a tool call. Paths are relative to the agent's directory;
 * very long fields are cut to fit relay messages and marked truncated.
 */
export type GuestToolDetail =
  | {
      kind: "shell";
      command: string;
      cwd?: string;
      exitCode?: number | null;
      /** The end of the output, where results and errors are. */
      output?: GuestLines;
    }
  | {
      kind: "read";
      path: string;
      offset?: number;
      limit?: number;
      content?: GuestLines;
    }
  | { kind: "edit"; path: string; diff: GuestLines }
  | { kind: "write"; path: string; diff: GuestLines }
  | {
      kind: "search";
      query: string;
      tool?: string;
      files?: string[];
      numFiles?: number;
      numMatches?: number;
      web?: { title: string; url: string }[];
      /** Matching lines; lines from secret-looking files are withheld individually. */
      content?: GuestLines;
    }
  | {
      kind: "fetch";
      url: string;
      /** What the agent asked about the page. */
      prompt?: string;
      status?: number;
      statusText?: string;
      bytes?: number;
      result?: GuestLines;
    }
  | { kind: "task"; agentType?: string; description?: string }
  | { kind: "text"; label?: string; text?: string }
  | { kind: "plan"; text: string }
  | {
      kind: "worktree";
      branch: string;
      commands: { command: string; status: string; exitCode: number | null }[];
    }
  /** Provider-specific and MCP tools. */
  | { kind: "other"; input?: GuestLines; output?: GuestLines };

export interface GuestTool {
  type: "tool";
  callId: string;
  name: string;
  status: GuestToolStatus;
  summary: string;
  detail: GuestToolDetail;
  /** A short, scrubbed failure message. */
  error?: string;
}

export type GuestAgentStatus = "idle" | "running" | "error" | "closed" | "initializing";

/** The guest's view of a timeline row. */
export type GuestItem =
  /** `sender` names the guest who sent it; the host's own prompts have none. */
  | { type: "user_message"; text: string; messageId?: string; sender?: string }
  | { type: "assistant_message"; text: string }
  | { type: "reasoning"; text: string }
  | GuestTool
  | { type: "todo"; items: { text: string; completed: boolean }[] }
  | { type: "notice"; level: "info" | "warning" | "error"; message: string };
