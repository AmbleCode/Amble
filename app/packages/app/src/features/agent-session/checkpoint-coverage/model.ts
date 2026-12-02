export type CheckpointRestoreMode = "conversation" | "files" | "both";

const effects: Record<CheckpointRestoreMode, string> = {
  conversation: "The conversation returns to this message. Current project files stay as they are.",
  files:
    "Amble restores the reviewed host-owned file checkpoints. The conversation stays as it is.",
  both: "The conversation returns to this message and Amble restores the reviewed host-owned file checkpoints.",
};

/** Native capabilities choose availability; descriptions promise no extra coverage. */
export function checkpointCoverage(mode: CheckpointRestoreMode) {
  return {
    conversation: mode !== "files",
    files: mode !== "conversation",
    effect: effects[mode],
    limit:
      mode === "conversation"
        ? "Actions already performed outside the conversation stay in effect."
        : "Newer or unrecognized edits refuse protected file restoration. Command changes, helper edits and external actions may remain. Only observed foreground Claude Write/Edit changes have protected coverage; retained or unknown checkpoints are unavailable.",
  };
}

/** Linear bounded work: exact replacement hunk, without quadratic LCS/word matching. */
export function buildRestoreDiff(
  current: string,
  target: string,
): { type: "context" | "remove" | "add"; content: string }[] {
  const before = current.split("\n"),
    after = target.split("\n");
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix])
    prefix++;
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - suffix - 1] === after[after.length - suffix - 1]
  )
    suffix++;
  return [
    ...before.slice(0, prefix).map((line) => ({ type: "context" as const, content: " " + line })),
    ...before
      .slice(prefix, before.length - suffix)
      .map((line) => ({ type: "remove" as const, content: "-" + line })),
    ...after
      .slice(prefix, after.length - suffix)
      .map((line) => ({ type: "add" as const, content: "+" + line })),
    ...before
      .slice(before.length - suffix)
      .map((line) => ({ type: "context" as const, content: " " + line })),
  ];
}
