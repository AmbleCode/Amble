import { RewindFilesystem, UNVERIFIABLE_FILE, fail } from "./filesystem.js";

/** Ephemeral evidence from foreground native Write/Edit hooks; never inferred from history. */
export class ClaudeRewindCoverage {
  private expected: string | null = null;
  private invalid = false;
  /** The file that ended coverage, when that is why. */
  private unverifiable: string | null = null;
  private pending: { id: string; file: string; expectedText: string; before: string } | null = null;
  private readonly revisions = new Map<string, string>();
  // Existing manual changes are exclusions, never inferred agent edits or restore targets.
  private readonly manualBaseline = new Map<string, string>();
  private readonly anchors: string[] = [];
  private readonly edits: { anchor: string; file: string; before: string }[] = [];
  constructor(private readonly files: RewindFilesystem) {}
  begin(messageId: string): void {
    if (!this.anchors.includes(messageId)) this.anchors.push(messageId);
    if (this.anchors.length > 32) this.invalidate();
  }

  async observe(value: unknown): Promise<void> {
    const hook = value as RewindHook;
    if (
      !["PreToolUse", "PostToolUse", "PostToolUseFailure"].includes(hook?.hook_event_name ?? "") ||
      this.invalid
    )
      return;
    try {
      if (
        hook.agent_id ||
        !["Write", "Edit", "Read", "Glob", "Grep"].includes(hook.tool_name ?? "")
      ) {
        this.invalid = true;
        return;
      }
      if (!["Write", "Edit"].includes(hook.tool_name!)) return;
      const input = hook.tool_input ?? {};
      if (typeof input.file_path !== "string" || !hook.tool_use_id) fail("REWIND_COVERAGE_UNKNOWN");
      const file = this.files.relative(input.file_path as string);
      if (hook.hook_event_name === "PreToolUse")
        await this.beforeEdit(hook.tool_use_id!, file, hook.tool_name!, input);
      else await this.afterEdit(hook, file);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith(UNVERIFIABLE_FILE))
        this.unverifiable = error.message;
      this.invalid = true;
      this.pending = null;
    }
  }
  private async beforeEdit(
    id: string,
    file: string,
    tool: string,
    input: Record<string, unknown>,
  ): Promise<void> {
    if (this.pending) fail("REWIND_DIRTY_USER_FILES");
    const snapshot = await this.files.snapshot();
    if (this.expected === null) {
      const dirty = (await this.files.command(["diff", "--name-only", "-z", "HEAD", "--"]))
        .split("\0")
        .filter(Boolean);
      for (const name of dirty) {
        const relative = this.files.relative(name);
        this.manualBaseline.set(relative, (await this.files.read(relative)).identity);
      }
    }
    if (this.manualBaseline.has(file)) fail("REWIND_DIRTY_USER_FILES");
    if (this.expected !== null && snapshot !== this.expected) fail("REWIND_DIVERGENT_EDITS");
    if (!(await this.files.command(["ls-files", "--error-unmatch", "--", file])))
      fail("REWIND_COVERAGE_UNKNOWN");
    const before = await this.files.read(file);
    const expectedText = expectedNativeEdit(tool, input, before.text);
    if (Buffer.byteLength(expectedText) > 128 * 1024) fail("REWIND_PREVIEW_LIMIT");
    if (!this.anchors.length || this.edits.length >= 64) fail("REWIND_COVERAGE_UNKNOWN");
    this.pending = { id, file, expectedText, before: before.text };
    this.expected = snapshot;
  }
  private async afterEdit(hook: RewindHook, file: string): Promise<void> {
    const pending = this.pending;
    if (
      !pending ||
      pending.id !== hook.tool_use_id ||
      pending.file !== file ||
      hook.hook_event_name === "PostToolUseFailure"
    )
      fail("REWIND_COVERAGE_UNKNOWN");
    const after = await this.files.read(file);
    if (after.text !== pending!.expectedText) fail("REWIND_DIVERGENT_EDITS");
    this.revisions.set(file, after.identity);
    await this.assertOwnedDirtyFiles();
    this.expected = await this.files.snapshot();
    this.edits.push({
      anchor: this.anchors[this.anchors.length - 1]!,
      file,
      before: pending!.before,
    });
    this.pending = null;
  }
  private async assertOwnedDirtyFiles(): Promise<void> {
    // Includes files restored to HEAD or replaced with the same bytes: revisions must match.
    for (const [file, identity] of this.manualBaseline)
      if ((await this.files.read(file)).identity !== identity) fail("REWIND_DIVERGENT_EDITS");
    const dirty = (await this.files.command(["diff", "--name-only", "-z", "HEAD", "--"]))
      .split("\0")
      .filter(Boolean);
    for (const file of dirty)
      if (
        (this.revisions.get(file) ?? this.manualBaseline.get(file)) !==
        (await this.files.read(file)).identity
      )
        fail("REWIND_DIVERGENT_EDITS");
  }
  async assert(paths: string[]): Promise<void> {
    if (this.unverifiable) fail(this.unverifiable);
    if (
      this.invalid ||
      this.pending ||
      this.expected === null ||
      paths.length === 0 ||
      paths.length > 64
    )
      fail("REWIND_COVERAGE_UNKNOWN");
    if ((await this.files.snapshot()) !== this.expected) fail("REWIND_DIVERGENT_EDITS");
    for (const name of paths) {
      const file = this.files.relative(name);
      if (this.manualBaseline.has(file)) fail("REWIND_COVERAGE_UNKNOWN");
      if (this.revisions.get(file) !== (await this.files.read(file)).identity)
        fail("REWIND_COVERAGE_UNKNOWN");
    }
  }
  invalidate(): void {
    this.invalid = true;
  }
  async restored(messageId: string, targets: { path: string; target: string }[]): Promise<void> {
    try {
      const index = this.anchors.indexOf(messageId);
      if (index < 0) fail("REWIND_COVERAGE_UNKNOWN");
      for (const target of targets) {
        const current = await this.files.read(target.path);
        if (current.text !== target.target) fail("REWIND_WRITE_RESULT_UNKNOWN");
        this.revisions.set(target.path, current.identity);
      }
      // Subsequent native edits must continue from the actual restored revision.
      const retained = this.edits.filter((edit) => this.anchors.indexOf(edit.anchor) < index);
      this.edits.splice(0, this.edits.length, ...retained);
      this.anchors.splice(index + 1);
      await this.assertOwnedDirtyFiles();
      this.expected = await this.files.snapshot();
    } catch {
      this.invalidate();
      fail("REWIND_WRITE_RESULT_UNKNOWN");
    }
  }
  async targets(messageId: string, paths: string[]) {
    await this.assert(paths);
    const index = this.anchors.indexOf(messageId);
    if (index < 0) fail("REWIND_COVERAGE_UNKNOWN");
    const targets = new Map<string, string>();
    for (const edit of this.edits) {
      if (this.anchors.indexOf(edit.anchor) >= index && !targets.has(edit.file))
        targets.set(edit.file, edit.before);
    }
    const normalized = paths.map((p) => this.files.relative(p)).sort();
    if (JSON.stringify(normalized) !== JSON.stringify([...targets.keys()].sort()))
      fail("REWIND_COVERAGE_UNKNOWN");
    const result = [];
    let bytes = 0;
    for (const file of normalized) {
      const current = await this.files.read(file);
      const target = targets.get(file)!;
      bytes += Buffer.byteLength(current.text) + Buffer.byteLength(target);
      if (bytes > 256 * 1024) fail("REWIND_PREVIEW_LIMIT");
      result.push({ path: file, current: current.text, target, revision: current.revision });
    }
    return result;
  }
}

interface RewindHook {
  hook_event_name?: string;
  tool_name?: string;
  tool_use_id?: string;
  agent_id?: string;
  tool_input?: Record<string, unknown>;
}
function expectedNativeEdit(tool: string, input: Record<string, unknown>, before: string): string {
  if (tool === "Write" && typeof input.content === "string") return input.content;
  if (
    typeof input.old_string !== "string" ||
    !input.old_string ||
    typeof input.new_string !== "string"
  )
    return fail("REWIND_COVERAGE_UNKNOWN");
  const pieces = before.split(input.old_string);
  if (pieces.length < 2 || (input.replace_all !== true && pieces.length !== 2))
    return fail("REWIND_COVERAGE_UNKNOWN");
  return input.replace_all === true
    ? pieces.join(input.new_string)
    : before.replace(input.old_string, input.new_string);
}
