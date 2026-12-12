// Stands in for the web task reads. The shared rules need the task's type and two plain rules
// about its status; the reads themselves are Amble's, through the seams.

/**
 * Where a task stands. First match wins, in this order: an approval or a question in its
 * conversation waits on the person; its turn is queued or running; the person marked it done; its
 * turn ran out of runs; its Bot replied.
 */
export type KnownTaskStatus =
  | "needs_input"
  | "working"
  | "resolved"
  | "failed"
  | "ready_for_review";

/** A status as the host answers it: a known one, or a newer one every screen reads as other. */
export type TaskStatus = string;

export type BotTask = {
  id: string;
  agentId: string;
  /** The task's own conversation, where the person reads it and replies. */
  channelId: string;
  /** That conversation's thread. Null once it is gone. */
  threadId: string | null;
  title: string;
  why: string | null;
  /** A check-in's item the person started, or work a Bot handed out of a conversation. */
  origin: "check_in" | "delegated";
  suggestionId: string | null;
  sourceApp: string | null;
  sourceLink: string | null;
  /** The conversation a delegated task was asked for in, where its result is said. */
  originChannelId: string | null;
  status: TaskStatus;
  /** Why its turn couldn't finish, in plain words, while `failed`. Null otherwise. */
  failure: string | null;
  failedAt: string | null;
  /** When the person stopped its run; its status is `failed` while this is set. */
  stoppedAt?: string | null;
  /** False when trying again can't change how it ends. Absent reads as true. */
  canTryAgain?: boolean;
  /** One line on what comes next, from the last thing said in its conversation. */
  next: string | null;
  /** When the work it is doing now began. Null unless working. */
  workingSince?: string | null;
  /** When its turn will next be tried, while it waits after a failure that passes. */
  tryingAgainAt?: string | null;
  /** When it last did something. */
  lastActivityAt?: string;
  resolvedAt: string | null;
  /** The agent doing the work, when the Bot handed it to one. Null for work the Bot does itself. */
  agent?: { id: string; name: string } | null;
  /** The latest thing the person told it directly in its conversation, unasked. */
  steer?: { text: string; at: string } | null;
  createdAt: string;
  updatedAt: string;
};

/** A task whose turn is running in the person's own window reads as working, unless it asks. */
export function liveStatus(status: TaskStatus, busy: boolean): TaskStatus {
  return busy && status !== "needs_input" ? "working" : status;
}

/** Whether the person stopped this task's run. */
export function stoppedByYou(
  task: { status?: TaskStatus; stoppedAt?: string | null } | undefined,
): boolean {
  return task?.status === "failed" && Boolean(task.stoppedAt);
}
